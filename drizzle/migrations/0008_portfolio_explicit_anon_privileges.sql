REVOKE INSERT, UPDATE, DELETE, TRUNCATE, REFERENCES, TRIGGER ON public.professional_portfolio FROM anon;
REVOKE TRUNCATE, REFERENCES, TRIGGER ON public.professional_portfolio FROM authenticated;