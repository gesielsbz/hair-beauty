CREATE TABLE public.professional_portfolio (
 id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
 professional_id uuid NOT NULL REFERENCES public.professionals(id) ON DELETE CASCADE,
 storage_path text NOT NULL UNIQUE CHECK (storage_path LIKE professional_id::text || '/%' AND storage_path !~ '\.\.' AND storage_path ~ '\.(jpg|jpeg|png|webp)$'),
 caption text NOT NULL DEFAULT '' CHECK (char_length(caption) <= 160),
 created_at timestamptz NOT NULL DEFAULT now()
);
GRANT SELECT, INSERT, UPDATE, DELETE ON public.professional_portfolio TO authenticated;
GRANT SELECT ON public.professional_portfolio TO anon;
GRANT ALL ON public.professional_portfolio TO service_role;
ALTER TABLE public.professional_portfolio ENABLE ROW LEVEL SECURITY;
CREATE POLICY portfolio_public_read ON public.professional_portfolio FOR SELECT TO anon, authenticated USING (EXISTS (SELECT 1 FROM public.professionals p WHERE p.id=professional_id AND p.active AND p.online_booking));
-- The public read path uses a definer helper because professionals has no anonymous SELECT grant.
CREATE FUNCTION public.portfolio_is_public(_professional uuid) RETURNS boolean LANGUAGE sql STABLE SECURITY DEFINER SET search_path=public AS $$ SELECT EXISTS(SELECT 1 FROM public.professionals WHERE id=_professional AND active AND online_booking) $$;
REVOKE ALL ON FUNCTION public.portfolio_is_public(uuid) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.portfolio_is_public(uuid) TO anon, authenticated, service_role;
ALTER POLICY portfolio_public_read ON public.professional_portfolio USING (public.portfolio_is_public(professional_id));
CREATE POLICY portfolio_owner_read ON public.professional_portfolio FOR SELECT TO authenticated USING (public.has_role(auth.uid(),'admin') OR professional_id=public.current_professional_id());
CREATE POLICY portfolio_owner_insert ON public.professional_portfolio FOR INSERT TO authenticated WITH CHECK (public.has_role(auth.uid(),'admin') OR professional_id=public.current_professional_id());
CREATE POLICY portfolio_owner_update ON public.professional_portfolio FOR UPDATE TO authenticated USING (public.has_role(auth.uid(),'admin') OR professional_id=public.current_professional_id()) WITH CHECK (public.has_role(auth.uid(),'admin') OR professional_id=public.current_professional_id());
CREATE POLICY portfolio_owner_delete ON public.professional_portfolio FOR DELETE TO authenticated USING (public.has_role(auth.uid(),'admin') OR professional_id=public.current_professional_id());
CREATE POLICY portfolio_file_read ON storage.objects FOR SELECT TO anon, authenticated USING (bucket_id='professional-portfolio' AND EXISTS(SELECT 1 FROM public.professional_portfolio i WHERE i.storage_path=name));
CREATE POLICY portfolio_file_owner_read ON storage.objects FOR SELECT TO authenticated USING (bucket_id='professional-portfolio' AND (public.has_role(auth.uid(),'admin') OR (storage.foldername(name))[1]=public.current_professional_id()::text));
CREATE POLICY portfolio_file_insert ON storage.objects FOR INSERT TO authenticated WITH CHECK (bucket_id='professional-portfolio' AND name ~ '^[0-9a-f-]{36}/[0-9a-f-]{36}\.(jpg|jpeg|png|webp)$' AND (public.has_role(auth.uid(),'admin') OR (storage.foldername(name))[1]=public.current_professional_id()::text));
CREATE POLICY portfolio_file_delete ON storage.objects FOR DELETE TO authenticated USING (bucket_id='professional-portfolio' AND (public.has_role(auth.uid(),'admin') OR (storage.foldername(name))[1]=public.current_professional_id()::text));
CREATE INDEX professional_portfolio_pro_idx ON public.professional_portfolio(professional_id, created_at);
CREATE OR REPLACE FUNCTION public.public_professional_page(_slug text) RETURNS jsonb LANGUAGE sql STABLE SECURITY DEFINER SET search_path=public AS $$
 SELECT jsonb_build_object(
 'professional', jsonb_build_object('slug',p.slug,'name',p.full_name,'photo_url',p.photo_url,'cover_url',p.cover_url,'bio',p.bio),
 'business',(SELECT jsonb_build_object('name',b.business_name,'logo_url',b.logo_url,'address',b.address,'timezone',b.timezone,'max_days_ahead',coalesce((b.booking_rules->>'max_days_ahead')::int,60)) FROM business_settings b LIMIT 1),
 'services',coalesce((SELECT jsonb_agg(jsonb_build_object('id',s.id,'name',s.name,'description',s.description,'duration_minutes',s.duration_minutes,'price_cents',s.price_cents) ORDER BY s.name) FROM professional_services ps JOIN services s ON s.id=ps.service_id WHERE ps.professional_id=p.id AND s.active),'[]'::jsonb),
 'portfolio',coalesce((SELECT jsonb_agg(jsonb_build_object('id',i.id,'storage_path',i.storage_path,'caption',i.caption) ORDER BY i.created_at,i.id) FROM professional_portfolio i WHERE i.professional_id=p.id),'[]'::jsonb))
 FROM professionals p WHERE p.slug=_slug AND p.active AND p.online_booking
$$;