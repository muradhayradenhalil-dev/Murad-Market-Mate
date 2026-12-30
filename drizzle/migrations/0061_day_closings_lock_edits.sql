-- New tables inherit broad default privileges here, so a saved closing could still be edited. Keep only what the app needs.
REVOKE ALL ON public.day_closings FROM PUBLIC, anon, authenticated;
GRANT SELECT, INSERT ON public.day_closings TO authenticated;
GRANT UPDATE (reopened_at) ON public.day_closings TO authenticated;