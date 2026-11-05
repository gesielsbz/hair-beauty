DROP POLICY IF EXISTS portfolio_file_read ON storage.objects;
DROP POLICY IF EXISTS media_file_read ON storage.objects;
CREATE POLICY media_file_read ON storage.objects FOR SELECT TO authenticated
USING (bucket_id = 'professional-media' AND (public.has_role(auth.uid(),'admin') OR (storage.foldername(name))[1] = (public.current_professional_id())::text));