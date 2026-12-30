DO $$
DECLARE d text; b text;
BEGIN
  d := pg_get_functiondef('public.save_entry(text,uuid,jsonb,timestamptz,boolean)'::regprocedure); b := d;
  d := replace(d, '(p_data->>''account_id'')::uuid', 'nullif(p_data->>''account_id'', '''')::uuid');
  d := replace(d, '(p_data->>''customer_id'')::uuid', 'nullif(p_data->>''customer_id'', '''')::uuid');
  IF d = b THEN RAISE EXCEPTION 'nothing replaced'; END IF;
  EXECUTE d;
END $$;
ALTER POLICY "App owner reads credit notes" ON public.credit_readings USING (user_id = (SELECT auth.uid()) AND (SELECT public.is_platform_admin()));
ALTER POLICY "App owner adds credit notes" ON public.credit_readings WITH CHECK (user_id = (SELECT auth.uid()) AND (SELECT public.is_platform_admin()));