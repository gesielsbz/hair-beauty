ALTER TABLE public.connect_whatsapp_outbox ADD COLUMN notification_job_id uuid REFERENCES public.notification_jobs(id) ON DELETE SET NULL;
CREATE UNIQUE INDEX connect_outbox_notification_job ON public.connect_whatsapp_outbox(notification_job_id);
ALTER POLICY connect_state_admin ON public.connect_whatsapp_state USING((select public.has_role((select auth.uid()),'admin')));
ALTER POLICY connect_outbox_admin ON public.connect_whatsapp_outbox USING((select public.has_role((select auth.uid()),'admin')));
ALTER POLICY connect_inbox_admin ON public.connect_whatsapp_inbox USING((select public.has_role((select auth.uid()),'admin')));
CREATE FUNCTION public.sync_connect_whatsapp_status() RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path=public AS $$
BEGIN
 UPDATE public.whatsapp_messages SET delivery_status=NEW.status,error_code=NEW.error WHERE provider_message_id='connect:'||NEW.id::text;
 IF NEW.notification_job_id IS NOT NULL THEN
  UPDATE public.notification_jobs SET status=CASE WHEN NEW.status IN ('sent','delivered','read') THEN 'sent' WHEN NEW.status IN ('failed','unknown','expired') THEN 'failed' ELSE status END, sent_at=CASE WHEN NEW.status IN ('sent','delivered','read') THEN coalesce(sent_at,now()) ELSE sent_at END,last_error=CASE WHEN NEW.status IN ('failed','unknown','expired') THEN NEW.error ELSE last_error END WHERE id=NEW.notification_job_id;
 END IF;
 RETURN NEW;
END $$;
REVOKE ALL ON FUNCTION public.sync_connect_whatsapp_status() FROM PUBLIC,anon,authenticated;
CREATE TRIGGER connect_status_sync AFTER UPDATE ON public.connect_whatsapp_outbox FOR EACH ROW EXECUTE FUNCTION public.sync_connect_whatsapp_status();