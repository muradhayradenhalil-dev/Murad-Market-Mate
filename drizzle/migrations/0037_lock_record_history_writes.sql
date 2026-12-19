REVOKE ALL ON public.record_history FROM anon, authenticated;
GRANT SELECT ON public.record_history TO authenticated;