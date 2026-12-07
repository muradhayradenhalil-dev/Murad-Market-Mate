CREATE OR REPLACE FUNCTION public.run_daily_automation(p_today date DEFAULT (now() AT TIME ZONE 'Africa/Addis_Ababa')::date)
RETURNS void LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
BEGIN
  PERFORM public.auto_record_fixed_expenses(p_today);
  CREATE TEMP TABLE _eqres ON COMMIT DROP AS SELECT * FROM public.auto_record_equb(p_today);
  INSERT INTO automation_runs (user_id, run_on, expenses_recorded, equb_recorded)
  SELECT o.uid, p_today,
    (SELECT count(*) FROM expenses e WHERE e.user_id = o.uid AND e.fixed_expense_id IS NOT NULL AND e.created_at = now()),
    COALESCE((SELECT r.n FROM _eqres r WHERE r.owner = o.uid), 0)
  FROM (SELECT user_id uid FROM fixed_expenses UNION SELECT user_id FROM equb_groups) o;
END $$;
REVOKE EXECUTE ON FUNCTION public.run_daily_automation(date) FROM public, anon, authenticated;