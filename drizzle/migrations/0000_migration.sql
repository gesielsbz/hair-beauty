
create extension if not exists btree_gist;

create type public.app_role as enum ('admin','professional');
create type public.appointment_status as enum ('pending','confirmed','cancelled','completed','no_show');
create type public.appointment_source as enum ('admin','whatsapp');

create or replace function public.touch_updated_at() returns trigger language plpgsql set search_path=public as $$
begin new.updated_at = now(); return new; end $$;

-- professionals
create table public.professionals (
  id uuid primary key default gen_random_uuid(),
  profile_id uuid,
  full_name text not null check (char_length(full_name) between 2 and 120),
  phone text,
  photo_url text,
  active boolean not null default true,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create table public.profiles (
  id uuid primary key references auth.users(id) on delete cascade,
  full_name text not null default '',
  professional_id uuid references public.professionals(id) on delete set null,
  active boolean not null default true,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
alter table public.professionals add constraint professionals_profile_fk foreign key (profile_id) references public.profiles(id) on delete set null;

create table public.user_roles (
  id uuid primary key default gen_random_uuid(),
  user_id uuid references auth.users(id) on delete cascade not null,
  role public.app_role not null,
  unique (user_id, role)
);

create or replace function public.has_role(_user_id uuid, _role public.app_role) returns boolean
language sql stable security definer set search_path=public as $$
  select exists(select 1 from public.user_roles where user_id=_user_id and role=_role)
$$;
create or replace function public.is_staff(_user_id uuid) returns boolean
language sql stable security definer set search_path=public as $$
  select exists(select 1 from public.profiles p where p.id=_user_id and p.active)
     and exists(select 1 from public.user_roles where user_id=_user_id)
$$;
create or replace function public.current_professional_id() returns uuid
language sql stable security definer set search_path=public as $$
  select professional_id from public.profiles where id = auth.uid() and active
$$;

-- first user becomes admin; later users are created by admin
create or replace function public.handle_new_user() returns trigger language plpgsql security definer set search_path=public as $$
declare n int;
begin
  insert into public.profiles(id, full_name) values (new.id, coalesce(new.raw_user_meta_data->>'full_name', split_part(new.email,'@',1)));
  select count(*) into n from public.user_roles where role='admin';
  if n = 0 then insert into public.user_roles(user_id, role) values (new.id,'admin'); end if;
  return new;
end $$;
create trigger on_auth_user_created after insert on auth.users for each row execute function public.handle_new_user();

create table public.business_settings (
  id uuid primary key default gen_random_uuid(),
  singleton boolean not null default true unique check (singleton),
  business_name text not null default 'Meu Salão',
  logo_url text,
  address text,
  phone text,
  whatsapp text,
  timezone text not null default 'America/Sao_Paulo',
  opening_rules jsonb not null default '{"0":null,"1":{"open":"09:00","close":"19:00"},"2":{"open":"09:00","close":"19:00"},"3":{"open":"09:00","close":"19:00"},"4":{"open":"09:00","close":"19:00"},"5":{"open":"09:00","close":"19:00"},"6":{"open":"09:00","close":"14:00"}}',
  booking_rules jsonb not null default '{"min_advance_minutes":60,"max_days_ahead":60,"min_cancel_hours":2,"slot_step_minutes":15,"tolerance_minutes":10}',
  notification_settings jsonb not null default '{"reminders_hours":[24,2],"confirmation_message":"Seu horário está confirmado!","reminder_message":"Lembrete do seu horário.","test_mode":true}',
  holidays date[] not null default '{}',
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create table public.customers (
  id uuid primary key default gen_random_uuid(),
  full_name text not null check (char_length(full_name) between 2 and 120),
  phone_e164 text not null unique check (phone_e164 ~ '^\+[1-9][0-9]{7,14}$'),
  email text check (email is null or email ~* '^[^@\s]+@[^@\s]+\.[^@\s]+$'),
  notes text check (notes is null or char_length(notes) <= 500),
  marketing_consent boolean not null default false,
  consent_at timestamptz,
  active boolean not null default true,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create table public.services (
  id uuid primary key default gen_random_uuid(),
  name text not null check (char_length(name) between 2 and 80),
  description text,
  duration_minutes int not null check (duration_minutes between 5 and 600),
  price_cents int not null default 0 check (price_cents >= 0),
  buffer_before_minutes int not null default 0 check (buffer_before_minutes between 0 and 120),
  buffer_after_minutes int not null default 0 check (buffer_after_minutes between 0 and 120),
  active boolean not null default true,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create table public.professional_services (
  professional_id uuid not null references public.professionals(id) on delete cascade,
  service_id uuid not null references public.services(id) on delete cascade,
  primary key (professional_id, service_id)
);

create table public.working_hours (
  id uuid primary key default gen_random_uuid(),
  professional_id uuid not null references public.professionals(id) on delete cascade,
  weekday smallint not null check (weekday between 0 and 6),
  start_time time not null,
  end_time time not null,
  break_start time,
  break_end time,
  active boolean not null default true,
  check (end_time > start_time),
  check ((break_start is null and break_end is null) or (break_start >= start_time and break_end <= end_time and break_end > break_start)),
  unique (professional_id, weekday)
);

create table public.availability_blocks (
  id uuid primary key default gen_random_uuid(),
  professional_id uuid not null references public.professionals(id) on delete cascade,
  start_at timestamptz not null,
  end_at timestamptz not null check (end_at > start_at),
  reason text,
  created_by uuid,
  created_at timestamptz not null default now()
);
create index on public.availability_blocks(professional_id, start_at);

create table public.appointments (
  id uuid primary key default gen_random_uuid(),
  customer_id uuid not null references public.customers(id) on delete restrict,
  professional_id uuid not null references public.professionals(id) on delete restrict,
  service_id uuid not null references public.services(id) on delete restrict,
  start_at timestamptz not null,
  end_at timestamptz not null check (end_at > start_at),
  occupied tstzrange not null,
  status public.appointment_status not null default 'confirmed',
  source public.appointment_source not null default 'admin',
  customer_notes text check (customer_notes is null or char_length(customer_notes) <= 500),
  internal_notes text check (internal_notes is null or char_length(internal_notes) <= 500),
  created_by uuid,
  cancellation_reason text,
  cancelled_at timestamptz,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  constraint appointments_no_overlap exclude using gist (professional_id with =, occupied with &&) where (status in ('pending','confirmed'))
);
create index on public.appointments(start_at);
create index on public.appointments(professional_id, start_at);
create index on public.appointments(customer_id);
create index on public.appointments(status);

create table public.whatsapp_conversations (
  id uuid primary key default gen_random_uuid(),
  customer_id uuid references public.customers(id) on delete set null,
  phone_e164 text not null unique,
  state text not null default 'menu',
  context jsonb not null default '{}',
  last_message_at timestamptz,
  last_inbound_at timestamptz,
  expires_at timestamptz,
  is_test boolean not null default false,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create table public.whatsapp_messages (
  id uuid primary key default gen_random_uuid(),
  conversation_id uuid references public.whatsapp_conversations(id) on delete cascade,
  provider_message_id text unique,
  direction text not null check (direction in ('inbound','outbound')),
  message_type text not null default 'text',
  content_summary text check (content_summary is null or char_length(content_summary) <= 1000),
  delivery_status text not null default 'accepted',
  error_code text,
  is_test boolean not null default false,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create index on public.whatsapp_messages(conversation_id, created_at);

create table public.whatsapp_webhook_events (
  id uuid primary key default gen_random_uuid(),
  delivery_id text not null unique,
  event text not null,
  payload jsonb not null,
  received_at timestamptz not null default now(),
  processed_at timestamptz,
  processing_error text,
  attempts int not null default 0
);
create index on public.whatsapp_webhook_events(processed_at) where processed_at is null;

create table public.notification_jobs (
  id uuid primary key default gen_random_uuid(),
  appointment_id uuid not null references public.appointments(id) on delete cascade,
  notification_type text not null check (notification_type in ('confirmation','reminder_24h','reminder_2h','cancellation','reschedule')),
  scheduled_at timestamptz not null,
  status text not null default 'pending' check (status in ('pending','sent','failed','skipped')),
  attempts int not null default 0,
  last_error text,
  idempotency_key text not null unique,
  sent_at timestamptz,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create index on public.notification_jobs(status, scheduled_at);

create table public.audit_logs (
  id uuid primary key default gen_random_uuid(),
  actor_user_id uuid,
  action text not null,
  entity_type text not null,
  entity_id uuid,
  metadata jsonb not null default '{}',
  created_at timestamptz not null default now()
);

-- timestamps triggers
do $$ declare t text; begin
  foreach t in array array['professionals','profiles','business_settings','customers','services','appointments','whatsapp_conversations','whatsapp_messages','notification_jobs'] loop
    execute format('create trigger touch_%1$s before update on public.%1$s for each row execute function public.touch_updated_at()', t);
  end loop; end $$;

-- grants
grant select, insert, update, delete on public.professionals, public.profiles, public.business_settings, public.customers, public.services, public.professional_services, public.working_hours, public.availability_blocks, public.appointments, public.whatsapp_conversations, public.whatsapp_messages, public.notification_jobs to authenticated;
grant select on public.user_roles, public.audit_logs, public.whatsapp_webhook_events to authenticated;
grant all on all tables in schema public to service_role;

-- RLS
alter table public.professionals enable row level security;
alter table public.profiles enable row level security;
alter table public.user_roles enable row level security;
alter table public.business_settings enable row level security;
alter table public.customers enable row level security;
alter table public.services enable row level security;
alter table public.professional_services enable row level security;
alter table public.working_hours enable row level security;
alter table public.availability_blocks enable row level security;
alter table public.appointments enable row level security;
alter table public.whatsapp_conversations enable row level security;
alter table public.whatsapp_messages enable row level security;
alter table public.whatsapp_webhook_events enable row level security;
alter table public.notification_jobs enable row level security;
alter table public.audit_logs enable row level security;

create policy "own roles or admin" on public.user_roles for select to authenticated using (user_id = auth.uid() or public.has_role(auth.uid(),'admin'));
create policy "own profile or admin read" on public.profiles for select to authenticated using (id = auth.uid() or public.has_role(auth.uid(),'admin'));
create policy "admin manage profiles" on public.profiles for update to authenticated using (public.has_role(auth.uid(),'admin')) with check (public.has_role(auth.uid(),'admin'));

-- staff can read catalog
create policy "staff read" on public.professionals for select to authenticated using (public.is_staff(auth.uid()));
create policy "admin write" on public.professionals for all to authenticated using (public.has_role(auth.uid(),'admin')) with check (public.has_role(auth.uid(),'admin'));
create policy "staff read" on public.services for select to authenticated using (public.is_staff(auth.uid()));
create policy "admin write" on public.services for all to authenticated using (public.has_role(auth.uid(),'admin')) with check (public.has_role(auth.uid(),'admin'));
create policy "staff read" on public.professional_services for select to authenticated using (public.is_staff(auth.uid()));
create policy "admin write" on public.professional_services for all to authenticated using (public.has_role(auth.uid(),'admin')) with check (public.has_role(auth.uid(),'admin'));
create policy "staff read" on public.working_hours for select to authenticated using (public.is_staff(auth.uid()));
create policy "admin write" on public.working_hours for all to authenticated using (public.has_role(auth.uid(),'admin')) with check (public.has_role(auth.uid(),'admin'));
create policy "staff read" on public.business_settings for select to authenticated using (public.is_staff(auth.uid()));
create policy "admin write" on public.business_settings for update to authenticated using (public.has_role(auth.uid(),'admin')) with check (public.has_role(auth.uid(),'admin'));

create policy "admin or own blocks read" on public.availability_blocks for select to authenticated using (public.has_role(auth.uid(),'admin') or professional_id = public.current_professional_id());
create policy "admin or own blocks write" on public.availability_blocks for all to authenticated using (public.has_role(auth.uid(),'admin') or professional_id = public.current_professional_id()) with check (public.has_role(auth.uid(),'admin') or professional_id = public.current_professional_id());

create policy "admin or own appointments" on public.appointments for select to authenticated using (public.has_role(auth.uid(),'admin') or professional_id = public.current_professional_id());
create policy "admin update appointments" on public.appointments for update to authenticated using (public.has_role(auth.uid(),'admin') or professional_id = public.current_professional_id()) with check (public.has_role(auth.uid(),'admin') or professional_id = public.current_professional_id());
-- inserts only via book_appointment()

create policy "admin or own customers" on public.customers for select to authenticated using (
  public.has_role(auth.uid(),'admin') or exists(select 1 from public.appointments a where a.customer_id = customers.id and a.professional_id = public.current_professional_id()));
create policy "admin write customers" on public.customers for all to authenticated using (public.has_role(auth.uid(),'admin')) with check (public.has_role(auth.uid(),'admin'));

create policy "admin" on public.whatsapp_conversations for all to authenticated using (public.has_role(auth.uid(),'admin')) with check (public.has_role(auth.uid(),'admin'));
create policy "admin" on public.whatsapp_messages for all to authenticated using (public.has_role(auth.uid(),'admin')) with check (public.has_role(auth.uid(),'admin'));
create policy "admin" on public.whatsapp_webhook_events for select to authenticated using (public.has_role(auth.uid(),'admin'));
create policy "admin" on public.notification_jobs for all to authenticated using (public.has_role(auth.uid(),'admin')) with check (public.has_role(auth.uid(),'admin'));
create policy "admin" on public.audit_logs for select to authenticated using (public.has_role(auth.uid(),'admin'));

-- availability check (returns null if ok, else reason code)
create or replace function public.check_slot(_professional uuid, _service uuid, _start timestamptz, _ignore uuid default null)
returns text language plpgsql stable security definer set search_path=public as $$
declare s record; p record; bs record; wh record; tz text; local_start timestamp; local_end timestamp; occ tstzrange; wd int; rules jsonb; oh jsonb; endt timestamptz;
begin
  select * into bs from business_settings limit 1;
  tz := coalesce(bs.timezone,'America/Sao_Paulo');
  select * into s from services where id=_service;
  if s is null or not s.active then return 'servico_inativo'; end if;
  select * into p from professionals where id=_professional;
  if p is null or not p.active then return 'profissional_inativo'; end if;
  if not exists(select 1 from professional_services where professional_id=_professional and service_id=_service) then return 'profissional_nao_habilitado'; end if;
  endt := _start + make_interval(mins => s.duration_minutes);
  rules := bs.booking_rules;
  if _start < now() + make_interval(mins => coalesce((rules->>'min_advance_minutes')::int,0)) then return 'antecedencia_minima'; end if;
  if _start > now() + make_interval(days => coalesce((rules->>'max_days_ahead')::int,60)) then return 'limite_dias_futuros'; end if;
  local_start := _start at time zone tz;
  local_end := endt at time zone tz;
  if local_end::date <> local_start::date then return 'fora_do_expediente'; end if;
  if local_start::date = any(bs.holidays) then return 'feriado'; end if;
  wd := extract(dow from local_start)::int;
  oh := bs.opening_rules->(wd::text);
  if oh is null or jsonb_typeof(oh)='null' then return 'estabelecimento_fechado'; end if;
  if local_start::time < (oh->>'open')::time or local_end::time > (oh->>'close')::time then return 'estabelecimento_fechado'; end if;
  select * into wh from working_hours where professional_id=_professional and weekday=wd and active;
  if wh is null then return 'folga'; end if;
  if local_start::time < wh.start_time or local_end::time > wh.end_time then return 'fora_do_expediente'; end if;
  if wh.break_start is not null and local_start::time < wh.break_end and local_end::time > wh.break_start then return 'intervalo'; end if;
  if exists(select 1 from availability_blocks b where b.professional_id=_professional and b.start_at < endt and b.end_at > _start) then return 'bloqueio'; end if;
  occ := tstzrange(_start - make_interval(mins=>s.buffer_before_minutes), endt + make_interval(mins=>s.buffer_after_minutes), '[)');
  if exists(select 1 from appointments a where a.professional_id=_professional and a.status in ('pending','confirmed') and a.occupied && occ and (_ignore is null or a.id<>_ignore)) then return 'conflito'; end if;
  return null;
end $$;

create or replace function public.slot_allowed_for_caller(_professional uuid) returns boolean language sql stable security definer set search_path=public as $$
  select auth.role() = 'service_role' or public.has_role(auth.uid(),'admin') or _professional = public.current_professional_id()
$$;

-- atomic booking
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
  insert into notification_jobs(appointment_id, notification_type, scheduled_at, idempotency_key) values
    (new_id,'reminder_24h', _start - interval '24 hours', new_id||':reminder_24h'),
    (new_id,'reminder_2h', _start - interval '2 hours', new_id||':reminder_2h')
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
  insert into notification_jobs(appointment_id, notification_type, scheduled_at, idempotency_key) values
    (_id,'reminder_24h', _start - interval '24 hours', _id||':reminder_24h:'||extract(epoch from _start)::bigint),
    (_id,'reminder_2h', _start - interval '2 hours', _id||':reminder_2h:'||extract(epoch from _start)::bigint)
  on conflict do nothing;
  insert into audit_logs(actor_user_id, action, entity_type, entity_id, metadata) values (auth.uid(),'appointment.reschedule','appointment',_id, jsonb_build_object('from',a.start_at,'to',_start));
  return jsonb_build_object('ok',true,'id',_id);
end $$;

create or replace function public.set_appointment_status(_id uuid, _status public.appointment_status, _reason text default null)
returns jsonb language plpgsql volatile security definer set search_path=public as $$
declare a record;
begin
  select * into a from appointments where id=_id for update;
  if a is null then return jsonb_build_object('ok',false,'reason','nao_encontrado'); end if;
  if not public.slot_allowed_for_caller(a.professional_id) then return jsonb_build_object('ok',false,'reason','sem_permissao'); end if;
  if a.status = _status then return jsonb_build_object('ok',true,'id',_id,'unchanged',true); end if;
  if a.status in ('cancelled','completed','no_show') then return jsonb_build_object('ok',false,'reason','status_final'); end if;
  update appointments set status=_status,
    cancellation_reason = case when _status='cancelled' then left(_reason,300) else cancellation_reason end,
    cancelled_at = case when _status='cancelled' then now() else cancelled_at end
  where id=_id;
  if _status in ('cancelled','completed','no_show') then
    update notification_jobs set status='skipped' where appointment_id=_id and status='pending';
  end if;
  insert into audit_logs(actor_user_id, action, entity_type, entity_id, metadata) values (auth.uid(),'appointment.'||_status,'appointment',_id,'{}');
  return jsonb_build_object('ok',true,'id',_id);
end $$;

revoke execute on function public.book_appointment, public.reschedule_appointment, public.set_appointment_status, public.check_slot from public, anon;
grant execute on function public.book_appointment, public.reschedule_appointment, public.set_appointment_status, public.check_slot to authenticated, service_role;

-- seed
insert into public.business_settings(business_name) values ('Meu Salão');
insert into public.services(name, duration_minutes, price_cents, description) values
 ('Penteados',30,0,'Valor a definir pelo proprietário'),
 ('Cursos',120,0,'Valor a definir pelo proprietário'),
 ('Corte feminino',30,0,'Valor a definir pelo proprietário'),
 ('Escova',45,0,'Valor a definir pelo proprietário'),
 ('Maquiagem',60,0,'Valor a definir pelo proprietário'),
 ('Manicure',45,0,'Valor a definir pelo proprietário');
