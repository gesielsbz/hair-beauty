ALTER FUNCTION public.lock_agenda_from_row() SECURITY DEFINER;
REVOKE ALL ON FUNCTION public.lock_agenda_from_row() FROM PUBLIC, anon, authenticated;