CREATE FUNCTION public.reconcile_connect_whatsapp_message(_id uuid) RETURNS boolean LANGUAGE plpgsql SECURITY DEFINER SET search_path=public AS $$
BEGIN
 UPDATE public.connect_whatsapp_outbox SET status=status WHERE id=_id;
 RETURN FOUND;
END $$;
REVOKE ALL ON FUNCTION public.reconcile_connect_whatsapp_message(uuid) FROM PUBLIC,anon,authenticated;
GRANT EXECUTE ON FUNCTION public.reconcile_connect_whatsapp_message(uuid) TO service_role;