CREATE TABLE public.access_bootstrap (singleton boolean PRIMARY KEY DEFAULT true CHECK(singleton), claimed_by uuid NOT NULL, claimed_at timestamptz NOT NULL DEFAULT now());
GRANT ALL ON public.access_bootstrap TO service_role;
ALTER TABLE public.access_bootstrap ENABLE ROW LEVEL SECURITY;

CREATE OR REPLACE FUNCTION public.has_role(_user_id uuid, _role public.app_role) RETURNS boolean LANGUAGE sql STABLE SECURITY DEFINER SET search_path=public AS $$
 SELECT EXISTS(SELECT 1 FROM public.user_roles r JOIN public.profiles p ON p.id=r.user_id WHERE r.user_id=_user_id AND r.role=_role AND p.active)
$$;
CREATE OR REPLACE FUNCTION public.current_professional_id() RETURNS uuid LANGUAGE sql STABLE SECURITY DEFINER SET search_path=public AS $$
 SELECT p.professional_id FROM public.profiles p JOIN public.professionals r ON r.id=p.professional_id AND r.profile_id=p.id AND r.active WHERE p.id=auth.uid() AND p.active AND public.has_role(p.id,'professional')
$$;
CREATE OR REPLACE FUNCTION public.is_staff(_user_id uuid) RETURNS boolean LANGUAGE sql STABLE SECURITY DEFINER SET search_path=public AS $$
 SELECT public.has_role(_user_id,'admin') OR EXISTS(SELECT 1 FROM public.profiles p JOIN public.professionals r ON r.id=p.professional_id AND r.profile_id=p.id AND r.active WHERE p.id=_user_id AND p.active AND public.has_role(_user_id,'professional'))
$$;
CREATE OR REPLACE FUNCTION public.slot_allowed_for_caller(_professional uuid) RETURNS boolean LANGUAGE sql STABLE SECURITY DEFINER SET search_path=public AS $$
 SELECT coalesce(auth.role()='service_role' OR public.has_role(auth.uid(),'admin') OR _professional=public.current_professional_id(),false)
$$;
CREATE OR REPLACE FUNCTION public.initial_access_available() RETURNS boolean LANGUAGE sql STABLE SECURITY DEFINER SET search_path=public AS $$
 SELECT NOT EXISTS(SELECT 1 FROM public.access_bootstrap) AND NOT EXISTS(SELECT 1 FROM public.profiles)
$$;
REVOKE ALL ON FUNCTION public.initial_access_available() FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.initial_access_available() TO anon,authenticated,service_role;
CREATE OR REPLACE FUNCTION public.handle_new_user() RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path=public AS $$
DECLARE claimed uuid; initial boolean;
BEGIN
 PERFORM pg_advisory_xact_lock(8674202601);
 initial := NOT EXISTS(SELECT 1 FROM public.profiles) AND NOT EXISTS(SELECT 1 FROM public.access_bootstrap);
 IF NOT initial AND coalesce(new.raw_app_meta_data->>'staff_provisioned','false') <> 'true' THEN
  RAISE EXCEPTION 'Cadastro inicial encerrado. Solicite acesso ao administrador.' USING ERRCODE='42501';
 END IF;
 INSERT INTO public.access_bootstrap(singleton,claimed_by) VALUES(true,new.id) ON CONFLICT(singleton) DO NOTHING;
 INSERT INTO public.profiles(id,full_name) VALUES(new.id,coalesce(new.raw_user_meta_data->>'full_name',split_part(new.email,'@',1)));
 IF initial THEN INSERT INTO public.user_roles(user_id,role) VALUES(new.id,'admin'); END IF;
 RETURN new;
END $$;
REVOKE ALL ON FUNCTION public.handle_new_user() FROM PUBLIC,anon,authenticated;

ALTER POLICY "own roles or admin" ON public.user_roles USING ((user_id=auth.uid() AND public.is_staff(auth.uid())) OR public.has_role(auth.uid(),'admin'));
ALTER POLICY "own profile or admin read" ON public.profiles USING ((id=auth.uid() AND public.is_staff(auth.uid())) OR public.has_role(auth.uid(),'admin'));
ALTER POLICY "admin or own customers" ON public.customers USING (public.has_role(auth.uid(),'admin'));
ALTER POLICY "staff read" ON public.professionals USING (public.has_role(auth.uid(),'admin') OR id=public.current_professional_id());
ALTER POLICY "staff read" ON public.professional_services USING (public.has_role(auth.uid(),'admin') OR professional_id=public.current_professional_id());
ALTER POLICY "staff read" ON public.working_hours USING (public.has_role(auth.uid(),'admin') OR professional_id=public.current_professional_id());

CREATE OR REPLACE FUNCTION public.appointment_contacts(_ids uuid[]) RETURNS TABLE(id uuid,full_name text,phone_e164 text) LANGUAGE sql STABLE SECURITY DEFINER SET search_path=public AS $$
 SELECT DISTINCT c.id,c.full_name,CASE WHEN public.has_role(auth.uid(),'admin') THEN c.phone_e164 ELSE '••••' || right(c.phone_e164,4) END
 FROM public.customers c JOIN public.appointments a ON a.customer_id=c.id
 WHERE a.id=ANY(_ids) AND (public.has_role(auth.uid(),'admin') OR a.professional_id=public.current_professional_id())
$$;
REVOKE ALL ON FUNCTION public.appointment_contacts(uuid[]) FROM PUBLIC,anon;
GRANT EXECUTE ON FUNCTION public.appointment_contacts(uuid[]) TO authenticated;
CREATE OR REPLACE FUNCTION public.search_booking_customers(_query text) RETURNS TABLE(id uuid,full_name text,phone_e164 text) LANGUAGE sql STABLE SECURITY DEFINER SET search_path=public AS $$
 SELECT c.id,c.full_name,CASE WHEN public.has_role(auth.uid(),'admin') THEN c.phone_e164 ELSE '••••' || right(c.phone_e164,4) END FROM public.customers c
 WHERE c.active AND length(trim(_query))>=2 AND (public.has_role(auth.uid(),'admin') OR EXISTS(SELECT 1 FROM public.appointments a WHERE a.customer_id=c.id AND a.professional_id=public.current_professional_id()))
 AND (c.full_name ILIKE '%'||left(_query,120)||'%' OR (public.has_role(auth.uid(),'admin') AND c.phone_e164 LIKE '%'||regexp_replace(_query,'[^0-9]','','g')||'%' AND length(regexp_replace(_query,'[^0-9]','','g'))>=3))
 ORDER BY c.full_name LIMIT 8
$$;
REVOKE ALL ON FUNCTION public.search_booking_customers(text) FROM PUBLIC,anon;
GRANT EXECUTE ON FUNCTION public.search_booking_customers(text) TO authenticated;

CREATE OR REPLACE FUNCTION public.manage_staff_access(_id uuid,_active boolean,_role public.app_role,_professional uuid,_full_name text DEFAULT NULL,_creating boolean DEFAULT false) RETURNS boolean LANGUAGE plpgsql SECURITY DEFINER SET search_path=public AS $$
DECLARE owner_id uuid; old_pro uuid;
BEGIN
 PERFORM pg_advisory_xact_lock(8674202602);
 IF NOT public.has_role(auth.uid(),'admin') THEN RAISE EXCEPTION 'Acesso restrito ao administrador.' USING ERRCODE='42501'; END IF;
 IF _id=auth.uid() AND (NOT _active OR _role<>'admin') THEN RAISE EXCEPTION 'Você não pode remover seu próprio acesso de administrador.'; END IF;
 SELECT professional_id INTO old_pro FROM public.profiles WHERE id=_id FOR UPDATE;
 IF NOT FOUND THEN RAISE EXCEPTION 'Conta não encontrada.'; END IF;
 IF _professional IS NOT NULL THEN
  SELECT profile_id INTO owner_id FROM public.professionals WHERE id=_professional FOR UPDATE;
  IF NOT FOUND THEN RAISE EXCEPTION 'Profissional não encontrado.'; END IF;
  IF owner_id IS NOT NULL AND owner_id<>_id OR EXISTS(SELECT 1 FROM public.profiles WHERE professional_id=_professional AND id<>_id) THEN RAISE EXCEPTION 'Profissional já vinculado a outra conta.'; END IF;
 END IF;
 UPDATE public.professionals SET profile_id=NULL WHERE profile_id=_id AND id IS DISTINCT FROM _professional;
 UPDATE public.profiles SET active=_active, professional_id=_professional, full_name=coalesce(_full_name,full_name) WHERE id=_id;
 IF _professional IS NOT NULL THEN UPDATE public.professionals SET profile_id=_id WHERE id=_professional; END IF;
 DELETE FROM public.user_roles WHERE user_id=_id;
 INSERT INTO public.user_roles(user_id,role) VALUES(_id,_role);
 INSERT INTO public.audit_logs(actor_user_id,action,entity_type,entity_id,metadata) VALUES(auth.uid(),CASE WHEN _creating THEN 'user.create' ELSE 'user.update' END,'profile',_id,jsonb_build_object('role',_role,'active',_active));
 RETURN true;
END $$;
REVOKE ALL ON FUNCTION public.manage_staff_access(uuid,boolean,public.app_role,uuid,text,boolean) FROM PUBLIC,anon,service_role;
GRANT EXECUTE ON FUNCTION public.manage_staff_access(uuid,boolean,public.app_role,uuid,text,boolean) TO authenticated;
REVOKE UPDATE ON public.profiles FROM authenticated;
REVOKE UPDATE(profile_id) ON public.professionals FROM authenticated;
REVOKE UPDATE ON public.professionals FROM authenticated;
GRANT UPDATE(full_name,phone,photo_url,active) ON public.professionals TO authenticated;
REVOKE EXECUTE ON FUNCTION public.has_role(uuid,public.app_role),public.is_staff(uuid),public.current_professional_id(),public.slot_allowed_for_caller(uuid) FROM PUBLIC,anon;
GRANT EXECUTE ON FUNCTION public.has_role(uuid,public.app_role),public.is_staff(uuid),public.current_professional_id(),public.slot_allowed_for_caller(uuid) TO authenticated,service_role;
REVOKE EXECUTE ON FUNCTION public.check_slot(uuid,uuid,timestamptz,uuid) FROM authenticated;