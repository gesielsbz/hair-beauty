
create or replace function public.book_appointment(_customer uuid, _professional uuid, _service uuid, _start timestamptz, _source public.appointment_source default 'admin', _customer_notes text default null, _internal_notes text default null, _status public.appointment_status default 'confirmed')
returns jsonb language plpgsql volatile security definer set search_path=public as $$
declare reason text; s record; new_id uuid; endt timestamptz;
begin
  if not public.slot_allowed_for_caller(_professional) then return jsonb_build_object('ok',false,'reason','sem_permissao'); end if;
  if _status not in ('pending','confirmed') then return jsonb_build_object('ok',false,'reason','status_invalido'); end if;
  perform pg_advisory_xact_lock(hashtext(_professional::text));
  reason := public.check_slot(_professional,_service,_start,null);
  if reason is not null then return jsonb_build_object('ok',false,'reason',reason); end if;
  select * into s from services where id=_service;
  endt := _start + make_interval(mins=>s.duration_minutes);
  begin
    insert into appointments(customer_id, professional_id, service_id, start_at, end_at, occupied, status, source, customer_notes, internal_notes, created_by)
    values (_customer,_professional,_service,_start,endt, tstzrange(_start - make_interval(mins=>s.buffer_before_minutes), endt + make_interval(mins=>s.buffer_after_minutes),'[)'), _status, _source, _customer_notes, _internal_notes, auth.uid())
    returning id into new_id;
  exception when exclusion_violation then return jsonb_build_object('ok',false,'reason','conflito'); end;
  insert into audit_logs(actor_user_id, action, entity_type, entity_id, metadata) values (auth.uid(),'appointment.create','appointment',new_id, jsonb_build_object('source',_source));
  insert into notification_jobs(appointment_id, notification_type, scheduled_at, idempotency_key)
  select new_id, t, _start - h, new_id||':'||t
  from (values ('reminder_24h', interval '24 hours'), ('reminder_2h', interval '2 hours')) v(t,h)
  where _start - h > now()
  on conflict do nothing;
  return jsonb_build_object('ok',true,'id',new_id);
end $$;

create or replace function public.reschedule_appointment(_id uuid, _start timestamptz)
returns jsonb language plpgsql volatile security definer set search_path=public as $$
declare a record; s record; reason text; endt timestamptz;
begin
  select * into a from appointments where id=_id for update;
  if a is null then return jsonb_build_object('ok',false,'reason','nao_encontrado'); end if;
  if not public.slot_allowed_for_caller(a.professional_id) then return jsonb_build_object('ok',false,'reason','sem_permissao'); end if;
  if a.status not in ('pending','confirmed') then return jsonb_build_object('ok',false,'reason','status_invalido'); end if;
  if a.start_at = _start then return jsonb_build_object('ok',true,'id',_id,'unchanged',true); end if;
  perform pg_advisory_xact_lock(hashtext(a.professional_id::text));
  reason := public.check_slot(a.professional_id,a.service_id,_start,_id);
  if reason is not null then return jsonb_build_object('ok',false,'reason',reason); end if;
  select * into s from services where id=a.service_id;
  endt := _start + make_interval(mins=>s.duration_minutes);
  begin
    update appointments set start_at=_start, end_at=endt, occupied=tstzrange(_start - make_interval(mins=>s.buffer_before_minutes), endt + make_interval(mins=>s.buffer_after_minutes),'[)') where id=_id;
  exception when exclusion_violation then return jsonb_build_object('ok',false,'reason','conflito'); end;
  delete from notification_jobs where appointment_id=_id and status='pending' and notification_type like 'reminder%';
  insert into notification_jobs(appointment_id, notification_type, scheduled_at, idempotency_key)
  select _id, t, _start - h, _id||':'||t||':'||extract(epoch from _start)::bigint
  from (values ('reminder_24h', interval '24 hours'), ('reminder_2h', interval '2 hours')) v(t,h)
  where _start - h > now()
  on conflict do nothing;
  insert into audit_logs(actor_user_id, action, entity_type, entity_id, metadata) values (auth.uid(),'appointment.reschedule','appointment',_id, jsonb_build_object('from',a.start_at,'to',_start));
  return jsonb_build_object('ok',true,'id',_id);
end $$;
