CREATE TABLE public.connect_whatsapp_state (singleton boolean PRIMARY KEY DEFAULT true CHECK(singleton), enabled boolean NOT NULL DEFAULT false, last_seen_at timestamptz, connection_status text NOT NULL DEFAULT 'offline');
INSERT INTO public.connect_whatsapp_state(singleton) VALUES(true);
CREATE TABLE public.connect_whatsapp_outbox (id uuid PRIMARY KEY DEFAULT gen_random_uuid(), phone text NOT NULL CHECK(phone ~ '^\+[1-9][0-9]{7,14}$'), body text NOT NULL CHECK(length(body) BETWEEN 1 AND 4096), status text NOT NULL DEFAULT 'queued' CHECK(status IN ('queued','sending','sent','delivered','read','failed','unknown','expired')), remote_id text UNIQUE, claim_token uuid, claimed_at timestamptz, error text, created_at timestamptz NOT NULL DEFAULT now(), expires_at timestamptz NOT NULL DEFAULT now()+interval '1 hour', status_times jsonb NOT NULL DEFAULT '{}');
CREATE INDEX connect_outbox_pending ON public.connect_whatsapp_outbox(created_at) WHERE status='queued';
CREATE TABLE public.connect_whatsapp_inbox (id uuid PRIMARY KEY DEFAULT gen_random_uuid(), event_key text NOT NULL UNIQUE, payload jsonb NOT NULL, phone text, status text NOT NULL DEFAULT 'pending' CHECK(status IN ('pending','processing','done','needs_review','ignored')), error text, received_at timestamptz NOT NULL DEFAULT now(), started_at timestamptz, processed_at timestamptz);
CREATE INDEX connect_inbox_pending ON public.connect_whatsapp_inbox(received_at) WHERE status IN ('pending','processing');
GRANT SELECT ON public.connect_whatsapp_state,public.connect_whatsapp_outbox,public.connect_whatsapp_inbox TO authenticated;
GRANT ALL ON public.connect_whatsapp_state,public.connect_whatsapp_outbox,public.connect_whatsapp_inbox TO service_role;
ALTER TABLE public.connect_whatsapp_state ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.connect_whatsapp_outbox ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.connect_whatsapp_inbox ENABLE ROW LEVEL SECURITY;
CREATE POLICY connect_state_admin ON public.connect_whatsapp_state FOR SELECT TO authenticated USING(public.has_role(auth.uid(),'admin'));
CREATE POLICY connect_outbox_admin ON public.connect_whatsapp_outbox FOR SELECT TO authenticated USING(public.has_role(auth.uid(),'admin'));
CREATE POLICY connect_inbox_admin ON public.connect_whatsapp_inbox FOR SELECT TO authenticated USING(public.has_role(auth.uid(),'admin'));
CREATE FUNCTION public.claim_connect_whatsapp_send() RETURNS SETOF public.connect_whatsapp_outbox LANGUAGE plpgsql SECURITY DEFINER SET search_path=public AS $$
BEGIN
 IF NOT EXISTS(SELECT 1 FROM public.connect_whatsapp_state WHERE enabled AND connection_status='connected' AND last_seen_at>now()-interval '45 seconds') OR NOT EXISTS(SELECT 1 FROM public.business_settings WHERE notification_settings->>'test_mode'='false') THEN RETURN; END IF;
 UPDATE public.connect_whatsapp_outbox SET status='unknown',error='lease_expired_review_required' WHERE status='sending' AND claimed_at<now()-interval '2 minutes';
 UPDATE public.connect_whatsapp_outbox SET status='expired',error='queue_expired' WHERE status='queued' AND expires_at<now();
 RETURN QUERY UPDATE public.connect_whatsapp_outbox o SET status='sending',claim_token=gen_random_uuid(),claimed_at=now() WHERE o.id=(SELECT q.id FROM public.connect_whatsapp_outbox q WHERE q.status='queued' AND q.expires_at>now() ORDER BY q.created_at FOR UPDATE SKIP LOCKED LIMIT 1) RETURNING o.*;
END $$;
CREATE FUNCTION public.claim_connect_whatsapp_inbound() RETURNS SETOF public.connect_whatsapp_inbox LANGUAGE plpgsql SECURITY DEFINER SET search_path=public AS $$
BEGIN
 PERFORM pg_advisory_xact_lock(hashtext('connect_whatsapp_inbound'));
 IF NOT EXISTS(SELECT 1 FROM public.connect_whatsapp_state WHERE enabled) OR NOT EXISTS(SELECT 1 FROM public.business_settings WHERE notification_settings->>'test_mode'='false') THEN RETURN; END IF;
 UPDATE public.connect_whatsapp_inbox SET status='needs_review',error='processing_interrupted_review_required' WHERE status='processing' AND started_at<now()-interval '2 minutes';
 IF EXISTS(SELECT 1 FROM public.connect_whatsapp_inbox WHERE status='processing') THEN RETURN; END IF;
 RETURN QUERY UPDATE public.connect_whatsapp_inbox i SET status='processing',started_at=now() WHERE i.id=(SELECT q.id FROM public.connect_whatsapp_inbox q WHERE status='pending' ORDER BY received_at FOR UPDATE SKIP LOCKED LIMIT 1) RETURNING i.*;
END $$;
CREATE FUNCTION public.finish_connect_whatsapp_send(_id uuid,_claim uuid,_status text,_remote text DEFAULT NULL,_error text DEFAULT NULL,_at timestamptz DEFAULT now()) RETURNS boolean LANGUAGE plpgsql SECURITY DEFINER SET search_path=public AS $$
DECLARE old public.connect_whatsapp_outbox; ranks jsonb:='{"queued":0,"sending":1,"unknown":1,"sent":2,"delivered":3,"read":4,"failed":5,"expired":5}';
BEGIN
 IF _status NOT IN ('sent','delivered','read','failed','unknown') THEN RAISE EXCEPTION 'invalid_status'; END IF;
 SELECT * INTO old FROM public.connect_whatsapp_outbox WHERE id=_id AND claim_token=_claim FOR UPDATE;
 IF NOT FOUND THEN RETURN false; END IF;
 IF _remote IS NOT NULL AND old.remote_id IS NOT NULL AND _remote<>old.remote_id THEN RAISE EXCEPTION 'remote_id_mismatch'; END IF;
 UPDATE public.connect_whatsapp_outbox SET remote_id=coalesce(remote_id,_remote),status=CASE WHEN (ranks->>_status)::int>(ranks->>old.status)::int THEN _status ELSE old.status END,error=coalesce(_error,error),status_times=CASE WHEN status_times ? _status THEN status_times ELSE status_times||jsonb_build_object(_status,_at) END WHERE id=_id;
 UPDATE public.whatsapp_messages SET delivery_status=o.status,error_code=o.error FROM public.connect_whatsapp_outbox o WHERE o.id=_id AND provider_message_id='connect:'||o.id::text AND delivery_status<>o.status;
 RETURN true;
END $$;
REVOKE ALL ON FUNCTION public.claim_connect_whatsapp_send(),public.claim_connect_whatsapp_inbound(),public.finish_connect_whatsapp_send(uuid,uuid,text,text,text,timestamptz) FROM PUBLIC,anon,authenticated;
GRANT EXECUTE ON FUNCTION public.claim_connect_whatsapp_send(),public.claim_connect_whatsapp_inbound(),public.finish_connect_whatsapp_send(uuid,uuid,text,text,text,timestamptz) TO service_role;