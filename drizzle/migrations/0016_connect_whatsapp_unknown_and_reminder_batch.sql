CREATE OR REPLACE FUNCTION public.finish_connect_whatsapp_send(_id uuid,_claim uuid,_status text,_remote text DEFAULT NULL,_error text DEFAULT NULL,_at timestamptz DEFAULT now()) RETURNS boolean LANGUAGE plpgsql SECURITY DEFINER SET search_path=public AS $$
DECLARE old public.connect_whatsapp_outbox; ranks jsonb:='{"queued":0,"sending":1,"unknown":1,"sent":2,"delivered":3,"read":4,"failed":5,"expired":5}';
BEGIN
 IF _status NOT IN ('sent','delivered','read','failed','unknown') THEN RAISE EXCEPTION 'invalid_status'; END IF;
 SELECT * INTO old FROM public.connect_whatsapp_outbox WHERE id=_id AND claim_token=_claim FOR UPDATE;
 IF NOT FOUND THEN RETURN false; END IF;
 IF _remote IS NOT NULL AND old.remote_id IS NOT NULL AND _remote<>old.remote_id THEN RAISE EXCEPTION 'remote_id_mismatch'; END IF;
 UPDATE public.connect_whatsapp_outbox SET remote_id=coalesce(remote_id,_remote),status=CASE WHEN _status='unknown' AND old.status='sending' THEN 'unknown' WHEN (ranks->>_status)::int>(ranks->>old.status)::int THEN _status ELSE old.status END,error=coalesce(_error,error),status_times=CASE WHEN status_times ? _status THEN status_times ELSE status_times||jsonb_build_object(_status,_at) END WHERE id=_id;
 RETURN true;
END $$;
REVOKE ALL ON FUNCTION public.finish_connect_whatsapp_send(uuid,uuid,text,text,text,timestamptz) FROM PUBLIC,anon,authenticated;
GRANT EXECUTE ON FUNCTION public.finish_connect_whatsapp_send(uuid,uuid,text,text,text,timestamptz) TO service_role;
CREATE FUNCTION public.connect_pending_reminder_ids() RETURNS SETOF uuid LANGUAGE sql STABLE SECURITY DEFINER SET search_path=public AS $$ SELECT j.id FROM public.notification_jobs j WHERE j.status='pending' AND j.scheduled_at<=now() AND j.attempts<5 AND NOT EXISTS(SELECT 1 FROM public.connect_whatsapp_outbox o WHERE o.notification_job_id=j.id) ORDER BY j.scheduled_at,j.id LIMIT 10 $$;
REVOKE ALL ON FUNCTION public.connect_pending_reminder_ids() FROM PUBLIC,anon,authenticated;
GRANT EXECUTE ON FUNCTION public.connect_pending_reminder_ids() TO service_role;