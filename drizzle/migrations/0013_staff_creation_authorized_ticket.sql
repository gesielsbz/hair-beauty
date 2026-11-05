CREATE TABLE public.staff_provisioning_requests (
 token uuid PRIMARY KEY DEFAULT gen_random_uuid(),
 email text NOT NULL UNIQUE,
 requested_by uuid NOT NULL REFERENCES public.profiles(id) ON DELETE CASCADE,
 expires_at timestamptz NOT NULL DEFAULT (now() + interval '5 minutes')
);
GRANT ALL ON public.staff_provisioning_requests TO service_role;
ALTER TABLE public.staff_provisioning_requests ENABLE ROW LEVEL SECURITY;

CREATE OR REPLACE FUNCTION public.begin_staff_provisioning(_email text) RETURNS uuid
LANGUAGE plpgsql SECURITY DEFINER SET search_path=public AS $$
DECLARE ticket uuid;
BEGIN
 IF NOT public.has_role(auth.uid(),'admin') THEN RAISE EXCEPTION 'Acesso restrito ao administrador.' USING ERRCODE='42501'; END IF;
 DELETE FROM public.staff_provisioning_requests WHERE expires_at <= now();
 INSERT INTO public.staff_provisioning_requests(email,requested_by) VALUES(lower(trim(_email)),auth.uid()) RETURNING token INTO ticket;
 RETURN ticket;
END $$;
REVOKE ALL ON FUNCTION public.begin_staff_provisioning(text) FROM PUBLIC,anon,service_role;
GRANT EXECUTE ON FUNCTION public.begin_staff_provisioning(text) TO authenticated;

CREATE OR REPLACE FUNCTION public.cancel_staff_provisioning(_token uuid) RETURNS void
LANGUAGE plpgsql SECURITY DEFINER SET search_path=public AS $$
BEGIN
 IF NOT public.has_role(auth.uid(),'admin') THEN RAISE EXCEPTION 'Acesso restrito ao administrador.' USING ERRCODE='42501'; END IF;
 DELETE FROM public.staff_provisioning_requests WHERE token=_token AND requested_by=auth.uid();
END $$;
REVOKE ALL ON FUNCTION public.cancel_staff_provisioning(uuid) FROM PUBLIC,anon,service_role;
GRANT EXECUTE ON FUNCTION public.cancel_staff_provisioning(uuid) TO authenticated;

CREATE OR REPLACE FUNCTION public.handle_new_user() RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path=public AS $$
DECLARE initial boolean; authorized boolean := false;
BEGIN
 PERFORM pg_advisory_xact_lock(8674202601);
 -- Auth can persist app_metadata after INSERT; require a one-use, admin-issued ticket instead.
 DELETE FROM public.staff_provisioning_requests
 WHERE token::text = new.raw_user_meta_data->>'staff_provisioning_token'
 AND email=lower(trim(new.email)) AND expires_at>now()
 AND public.has_role(requested_by,'admin')
 RETURNING true INTO authorized;
 authorized := coalesce(authorized,false);
 initial := NOT authorized AND NOT EXISTS(SELECT 1 FROM public.profiles) AND NOT EXISTS(SELECT 1 FROM public.access_bootstrap);
 IF NOT initial AND NOT authorized THEN
  RAISE EXCEPTION 'Cadastro inicial encerrado. Solicite acesso ao administrador.' USING ERRCODE='42501';
 END IF;
 IF initial THEN INSERT INTO public.access_bootstrap(singleton,claimed_by) VALUES(true,new.id); END IF;
 INSERT INTO public.profiles(id,full_name) VALUES(new.id,coalesce(new.raw_user_meta_data->>'full_name',split_part(new.email,'@',1)));
 IF initial THEN INSERT INTO public.user_roles(user_id,role) VALUES(new.id,'admin'); END IF;
 RETURN new;
END $$;
REVOKE ALL ON FUNCTION public.handle_new_user() FROM PUBLIC,anon,authenticated;