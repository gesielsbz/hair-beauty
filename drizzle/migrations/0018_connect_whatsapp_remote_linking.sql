ALTER TABLE public.connect_whatsapp_state
  ADD COLUMN link_request jsonb,
  ADD COLUMN connection_snapshot jsonb,
  ADD CONSTRAINT connect_whatsapp_state_link_request_object CHECK (link_request IS NULL OR jsonb_typeof(link_request) = 'object'),
  ADD CONSTRAINT connect_whatsapp_state_snapshot_object CHECK (connection_snapshot IS NULL OR jsonb_typeof(connection_snapshot) = 'object');

CREATE FUNCTION public.claim_connect_whatsapp_link()
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE request jsonb;
BEGIN
  SELECT s.link_request INTO request
  FROM public.connect_whatsapp_state s
  WHERE s.singleton
  FOR UPDATE;
  IF request IS NULL THEN RETURN NULL; END IF;
  UPDATE public.connect_whatsapp_state SET link_request = NULL WHERE singleton;
  RETURN request;
END;
$$;

REVOKE ALL ON FUNCTION public.claim_connect_whatsapp_link() FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.claim_connect_whatsapp_link() TO service_role;