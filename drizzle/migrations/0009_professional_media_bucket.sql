CREATE TABLE public.professional_media (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  professional_id UUID NOT NULL REFERENCES public.professionals(id) ON DELETE CASCADE,
  kind TEXT NOT NULL CHECK (kind IN ('avatar','cover')),
  storage_path TEXT NOT NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  UNIQUE (professional_id, kind)
);
GRANT SELECT, INSERT, UPDATE, DELETE ON public.professional_media TO authenticated;
GRANT ALL ON public.professional_media TO service_role;
ALTER TABLE public.professional_media ENABLE ROW LEVEL SECURITY;
CREATE POLICY professional_media_staff_read ON public.professional_media FOR SELECT TO authenticated USING (public.is_staff(auth.uid()));
CREATE POLICY professional_media_admin_write ON public.professional_media FOR ALL TO authenticated USING (public.has_role(auth.uid(),'admin')) WITH CHECK (public.has_role(auth.uid(),'admin'));

CREATE POLICY media_file_read ON storage.objects FOR SELECT TO authenticated USING (bucket_id='professional-media' AND EXISTS(SELECT 1 FROM public.professional_media m WHERE m.storage_path=name));
CREATE POLICY media_file_insert ON storage.objects FOR INSERT TO authenticated WITH CHECK (bucket_id='professional-media' AND name ~ '^[0-9a-f-]{36}/[0-9a-f-]{36}\.(jpg|jpeg|png|webp)$' AND public.has_role(auth.uid(),'admin'));
CREATE POLICY media_file_delete ON storage.objects FOR DELETE TO authenticated USING (bucket_id='professional-media' AND public.has_role(auth.uid(),'admin'));

CREATE OR REPLACE FUNCTION public.public_media_file(_id uuid)
RETURNS TABLE (storage_path text)
LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public AS $$
  SELECT m.storage_path FROM public.professional_media m
  JOIN public.professionals p ON p.id = m.professional_id
  WHERE m.id = _id AND p.active AND p.online_booking
$$;
REVOKE ALL ON FUNCTION public.public_media_file(uuid) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.public_media_file(uuid) TO anon, authenticated, service_role;