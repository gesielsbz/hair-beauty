ALTER TABLE public.professionals DROP CONSTRAINT professionals_cover_https;
ALTER TABLE public.professionals ADD CONSTRAINT professionals_cover_https CHECK (cover_url IS NULL OR cover_url ~ '^(https://|/api/public/media/)');
ALTER TABLE public.professionals ADD CONSTRAINT professionals_photo_url_check CHECK (photo_url IS NULL OR photo_url ~ '^(https://|/api/public/media/)');