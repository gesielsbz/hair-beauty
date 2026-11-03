ALTER TABLE public.professionals ADD COLUMN IF NOT EXISTS slug text, ADD COLUMN IF NOT EXISTS bio text, ADD COLUMN IF NOT EXISTS cover_url text, ADD COLUMN IF NOT EXISTS online_booking boolean NOT NULL DEFAULT true;

CREATE OR REPLACE FUNCTION public.slugify(_t text) RETURNS text LANGUAGE sql IMMUTABLE SET search_path = public AS $$
  SELECT trim(both '-' from regexp_replace(lower(translate(coalesce(_t,''), 'áàâãäéèêëíìîïóòôõöúùûüçñÁÀÂÃÄÉÈÊËÍÌÎÏÓÒÔÕÖÚÙÛÜÇÑ', 'aaaaaeeeeiiiiooooouuuucnaaaaaeeeeiiiiooooouuuucn')), '[^a-z0-9]+', '-', 'g'))
$$;

CREATE OR REPLACE FUNCTION public.professionals_set_slug() RETURNS trigger LANGUAGE plpgsql SET search_path = public AS $$
DECLARE base text; cand text; n int := 1;
BEGIN
  IF NEW.slug IS NOT NULL AND NEW.slug <> '' THEN NEW.slug := public.slugify(NEW.slug); END IF;
  IF NEW.slug IS NULL OR NEW.slug = '' THEN
    base := coalesce(nullif(public.slugify(NEW.full_name), ''), 'profissional'); cand := base;
    WHILE EXISTS (SELECT 1 FROM professionals WHERE slug = cand AND id <> NEW.id) LOOP n := n + 1; cand := base || '-' || n; END LOOP;
    NEW.slug := cand;
  END IF;
  RETURN NEW;
END $$;
DROP TRIGGER IF EXISTS professionals_set_slug ON public.professionals;
CREATE TRIGGER professionals_set_slug BEFORE INSERT OR UPDATE OF slug, full_name ON public.professionals
FOR EACH ROW WHEN (NEW.slug IS NULL OR NEW.slug = '' OR NEW.slug IS DISTINCT FROM public.slugify(NEW.slug)) EXECUTE FUNCTION public.professionals_set_slug();

UPDATE public.professionals SET slug = NULL WHERE slug IS NULL;
CREATE UNIQUE INDEX IF NOT EXISTS professionals_slug_key ON public.professionals(slug);
ALTER TABLE public.professionals ADD CONSTRAINT professionals_bio_len CHECK (bio IS NULL OR char_length(bio) <= 600);
ALTER TABLE public.professionals ADD CONSTRAINT professionals_cover_https CHECK (cover_url IS NULL OR cover_url ~ '^https://');

-- Public page data: only non-sensitive fields of active professionals with online booking on.
CREATE OR REPLACE FUNCTION public.public_professional_page(_slug text) RETURNS jsonb
LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public AS $$
  SELECT jsonb_build_object(
    'professional', jsonb_build_object('slug', p.slug, 'name', p.full_name, 'photo_url', p.photo_url, 'cover_url', p.cover_url, 'bio', p.bio),
    'business', (SELECT jsonb_build_object('name', b.business_name, 'logo_url', b.logo_url, 'address', b.address, 'timezone', b.timezone,
                 'max_days_ahead', coalesce((b.booking_rules->>'max_days_ahead')::int, 60)) FROM business_settings b LIMIT 1),
    'services', coalesce((SELECT jsonb_agg(jsonb_build_object('id', s.id, 'name', s.name, 'description', s.description, 'duration_minutes', s.duration_minutes, 'price_cents', s.price_cents) ORDER BY s.name)
                 FROM professional_services ps JOIN services s ON s.id = ps.service_id WHERE ps.professional_id = p.id AND s.active), '[]'::jsonb))
  FROM professionals p WHERE p.slug = _slug AND p.active AND p.online_booking
$$;

CREATE OR REPLACE FUNCTION public.public_professional_list() RETURNS jsonb
LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public AS $$
  SELECT coalesce(jsonb_agg(jsonb_build_object('slug', slug, 'name', full_name, 'photo_url', photo_url, 'bio', bio) ORDER BY full_name), '[]'::jsonb)
  FROM professionals WHERE active AND online_booking
$$;

-- Free start times for one day, using the same rules as booking (check_slot).
CREATE OR REPLACE FUNCTION public.public_available_slots(_slug text, _service uuid, _date date) RETURNS text[]
LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path = public AS $$
DECLARE p record; wh record; tz text; step int; dur int; t time; out text[] := '{}';
BEGIN
  SELECT id INTO p FROM professionals WHERE slug = _slug AND active AND online_booking;
  IF p IS NULL THEN RETURN out; END IF;
  SELECT timezone, greatest(5, coalesce((booking_rules->>'slot_step_minutes')::int, 15)) INTO tz, step FROM business_settings LIMIT 1;
  SELECT duration_minutes INTO dur FROM services WHERE id = _service;
  SELECT * INTO wh FROM working_hours WHERE professional_id = p.id AND weekday = extract(dow FROM _date)::int AND active;
  IF wh IS NULL OR dur IS NULL THEN RETURN out; END IF;
  t := wh.start_time;
  WHILE t + make_interval(mins => dur) <= wh.end_time AND t + make_interval(mins => dur) > t LOOP
    IF public.check_slot(p.id, _service, (_date + t) AT TIME ZONE tz, NULL) IS NULL THEN out := out || to_char(t, 'HH24:MI'); END IF;
    t := t + make_interval(mins => step);
    EXIT WHEN t < wh.start_time;
  END LOOP;
  RETURN out;
END $$;

-- Customer self-booking. Creates a pending appointment; an existing customer's data is never revealed or overwritten.
CREATE OR REPLACE FUNCTION public.public_book(_slug text, _service uuid, _start timestamptz, _name text, _phone text, _notes text DEFAULT NULL) RETURNS jsonb
LANGUAGE plpgsql VOLATILE SECURITY DEFINER SET search_path = public AS $$
DECLARE p record; cid uuid; reason text; new_id uuid; nm text := btrim(coalesce(_name, ''));
BEGIN
  IF char_length(nm) < 2 OR char_length(nm) > 120 THEN RETURN jsonb_build_object('ok', false, 'reason', 'nome_invalido'); END IF;
  IF _phone IS NULL OR _phone !~ '^\+[1-9][0-9]{9,14}$' THEN RETURN jsonb_build_object('ok', false, 'reason', 'telefone_invalido'); END IF;
  IF _notes IS NOT NULL AND char_length(_notes) > 500 THEN RETURN jsonb_build_object('ok', false, 'reason', 'observacao_longa'); END IF;
  SELECT id INTO p FROM professionals WHERE slug = _slug AND active AND online_booking;
  IF p IS NULL THEN RETURN jsonb_build_object('ok', false, 'reason', 'profissional_inativo'); END IF;
  PERFORM public.lock_professional_agenda(p.id);
  SELECT id INTO cid FROM customers WHERE phone_e164 = _phone LIMIT 1;
  IF cid IS NOT NULL AND (SELECT count(*) FROM appointments WHERE customer_id = cid AND status IN ('pending','confirmed') AND start_at > now()) >= 3 THEN
    RETURN jsonb_build_object('ok', false, 'reason', 'limite_cliente');
  END IF;
  reason := public.check_slot(p.id, _service, _start, NULL);
  IF reason IS NOT NULL THEN RETURN jsonb_build_object('ok', false, 'reason', reason); END IF;
  IF cid IS NULL THEN
    INSERT INTO customers(full_name, phone_e164) VALUES (nm, _phone) RETURNING id INTO cid;
  END IF;
  BEGIN
    INSERT INTO appointments(customer_id, professional_id, service_id, start_at, end_at, occupied, status, source, customer_notes)
    VALUES (cid, p.id, _service, _start, _start, tstzrange(_start, _start, '[]'), 'pending', 'online', nullif(btrim(_notes), ''))
    RETURNING id INTO new_id;
  EXCEPTION WHEN exclusion_violation THEN RETURN jsonb_build_object('ok', false, 'reason', 'conflito'); END;
  INSERT INTO audit_logs(actor_user_id, action, entity_type, entity_id, metadata) VALUES (NULL, 'appointment.create', 'appointment', new_id, jsonb_build_object('source', 'online'));
  INSERT INTO notification_jobs(appointment_id, notification_type, scheduled_at, idempotency_key)
  SELECT new_id, t, _start - h, new_id || ':' || t FROM (VALUES ('reminder_24h', interval '24 hours'), ('reminder_2h', interval '2 hours')) v(t, h)
  WHERE _start - h > now() ON CONFLICT DO NOTHING;
  RETURN jsonb_build_object('ok', true, 'start_at', _start);
END $$;

REVOKE ALL ON FUNCTION public.public_professional_page(text), public.public_professional_list(), public.public_available_slots(text, uuid, date), public.public_book(text, uuid, timestamptz, text, text, text) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.public_professional_page(text), public.public_professional_list(), public.public_available_slots(text, uuid, date), public.public_book(text, uuid, timestamptz, text, text, text) TO anon, authenticated, service_role;
REVOKE ALL ON FUNCTION public.professionals_set_slug() FROM PUBLIC, anon, authenticated;