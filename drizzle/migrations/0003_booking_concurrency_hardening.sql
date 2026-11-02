-- 1) Appointments are changed only through book/reschedule/set_status functions.
REVOKE INSERT, UPDATE, DELETE ON public.appointments FROM anon, authenticated;
DROP POLICY IF EXISTS "admin update appointments" ON public.appointments;

-- Shared per-professional lock key used by every writer of a professional's agenda.
CREATE OR REPLACE FUNCTION public.lock_professional_agenda(_professional uuid)
RETURNS void LANGUAGE sql VOLATILE SET search_path = public AS $$
  SELECT pg_advisory_xact_lock(hashtextextended('agenda:'||_professional::text, 0));
$$;

-- 2) occupied/end_at are always derived from start_at + service, so the exclusion constraint can never be evaded.
CREATE OR REPLACE FUNCTION public.appointments_derive_occupied()
RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE s record;
BEGIN
  IF TG_OP = 'UPDATE' AND OLD.status IN ('cancelled','completed','no_show') AND NEW.status IN ('pending','confirmed') THEN
    RAISE EXCEPTION 'final appointment cannot be reactivated' USING ERRCODE = 'check_violation';
  END IF;
  IF TG_OP = 'INSERT' OR NEW.start_at IS DISTINCT FROM OLD.start_at OR NEW.service_id IS DISTINCT FROM OLD.service_id
     OR NEW.professional_id IS DISTINCT FROM OLD.professional_id OR NEW.occupied IS DISTINCT FROM OLD.occupied OR NEW.end_at IS DISTINCT FROM OLD.end_at THEN
    SELECT duration_minutes, buffer_before_minutes, buffer_after_minutes INTO s FROM services WHERE id = NEW.service_id;
    IF s IS NULL THEN RAISE EXCEPTION 'service not found' USING ERRCODE = 'foreign_key_violation'; END IF;
    NEW.end_at := NEW.start_at + make_interval(mins => s.duration_minutes);
    NEW.occupied := tstzrange(NEW.start_at - make_interval(mins => s.buffer_before_minutes), NEW.end_at + make_interval(mins => s.buffer_after_minutes), '[)');
  END IF;
  RETURN NEW;
END $$;
DROP TRIGGER IF EXISTS appointments_derive_occupied ON public.appointments;
CREATE TRIGGER appointments_derive_occupied BEFORE INSERT OR UPDATE ON public.appointments
FOR EACH ROW EXECUTE FUNCTION public.appointments_derive_occupied();

-- 3) Blocks and working hours take the same lock, so a booking cannot pass check_slot while a block is being created.
CREATE OR REPLACE FUNCTION public.lock_agenda_from_row()
RETURNS trigger LANGUAGE plpgsql SET search_path = public AS $$
BEGIN
  PERFORM public.lock_professional_agenda(COALESCE(NEW.professional_id, OLD.professional_id));
  RETURN COALESCE(NEW, OLD);
END $$;
DROP TRIGGER IF EXISTS lock_agenda_blocks ON public.availability_blocks;
CREATE TRIGGER lock_agenda_blocks BEFORE INSERT OR UPDATE OR DELETE ON public.availability_blocks
FOR EACH ROW EXECUTE FUNCTION public.lock_agenda_from_row();
DROP TRIGGER IF EXISTS lock_agenda_hours ON public.working_hours;
CREATE TRIGGER lock_agenda_hours BEFORE INSERT OR UPDATE OR DELETE ON public.working_hours
FOR EACH ROW EXECUTE FUNCTION public.lock_agenda_from_row();

-- 4) Booking functions use the shared lock.
CREATE OR REPLACE FUNCTION public.book_appointment(_customer uuid, _professional uuid, _service uuid, _start timestamp with time zone, _source appointment_source DEFAULT 'admin'::appointment_source, _customer_notes text DEFAULT NULL::text, _internal_notes text DEFAULT NULL::text, _status appointment_status DEFAULT 'confirmed'::appointment_status)
 RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path TO 'public'
AS $function$
declare reason text; new_id uuid;
begin
  if not public.slot_allowed_for_caller(_professional) then return jsonb_build_object('ok',false,'reason','sem_permissao'); end if;
  if _status not in ('pending','confirmed') then return jsonb_build_object('ok',false,'reason','status_invalido'); end if;
  perform public.lock_professional_agenda(_professional);
  reason := public.check_slot(_professional,_service,_start,null);
  if reason is not null then return jsonb_build_object('ok',false,'reason',reason); end if;
  begin
    insert into appointments(customer_id, professional_id, service_id, start_at, end_at, occupied, status, source, customer_notes, internal_notes, created_by)
    values (_customer,_professional,_service,_start,_start,tstzrange(_start,_start,'[]'), _status, _source, _customer_notes, _internal_notes, auth.uid())
    returning id into new_id;
  exception when exclusion_violation then return jsonb_build_object('ok',false,'reason','conflito'); end;
  insert into audit_logs(actor_user_id, action, entity_type, entity_id, metadata) values (auth.uid(),'appointment.create','appointment',new_id, jsonb_build_object('source',_source));
  insert into notification_jobs(appointment_id, notification_type, scheduled_at, idempotency_key)
  select new_id, t, _start - h, new_id||':'||t
  from (values ('reminder_24h', interval '24 hours'), ('reminder_2h', interval '2 hours')) v(t,h)
  where _start - h > now()
  on conflict do nothing;
  return jsonb_build_object('ok',true,'id',new_id);
end $function$;

CREATE OR REPLACE FUNCTION public.reschedule_appointment(_id uuid, _start timestamp with time zone)
 RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path TO 'public'
AS $function$
declare a record; reason text;
begin
  select professional_id into a from appointments where id=_id;
  if a is null then return jsonb_build_object('ok',false,'reason','nao_encontrado'); end if;
  -- lock agenda before row lock: same order as book_appointment, avoiding deadlocks
  perform public.lock_professional_agenda(a.professional_id);
  select * into a from appointments where id=_id for update;
  if not public.slot_allowed_for_caller(a.professional_id) then return jsonb_build_object('ok',false,'reason','sem_permissao'); end if;
  if a.status not in ('pending','confirmed') then return jsonb_build_object('ok',false,'reason','status_invalido'); end if;
  if a.start_at = _start then return jsonb_build_object('ok',true,'id',_id,'unchanged',true); end if;
  reason := public.check_slot(a.professional_id,a.service_id,_start,_id);
  if reason is not null then return jsonb_build_object('ok',false,'reason',reason); end if;
  begin
    update appointments set start_at=_start where id=_id;
  exception when exclusion_violation then return jsonb_build_object('ok',false,'reason','conflito'); end;
  delete from notification_jobs where appointment_id=_id and status='pending' and notification_type like 'reminder%';
  insert into notification_jobs(appointment_id, notification_type, scheduled_at, idempotency_key)
  select _id, t, _start - h, _id||':'||t||':'||extract(epoch from _start)::bigint
  from (values ('reminder_24h', interval '24 hours'), ('reminder_2h', interval '2 hours')) v(t,h)
  where _start - h > now()
  on conflict do nothing;
  insert into audit_logs(actor_user_id, action, entity_type, entity_id, metadata) values (auth.uid(),'appointment.reschedule','appointment',_id, jsonb_build_object('from',a.start_at,'to',_start));
  return jsonb_build_object('ok',true,'id',_id);
end $function$;

REVOKE ALL ON FUNCTION public.lock_professional_agenda(uuid) FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION public.appointments_derive_occupied() FROM PUBLIC, anon, authenticated;