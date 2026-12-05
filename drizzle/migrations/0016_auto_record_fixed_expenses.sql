CREATE OR REPLACE FUNCTION public.auto_record_fixed_expenses(p_today date DEFAULT (now() AT TIME ZONE 'Africa/Addis_Ababa')::date)
RETURNS integer LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE f record; nxt date; n integer := 0;
BEGIN
  FOR f IN SELECT * FROM fixed_expenses FOR UPDATE LOOP
    nxt := CASE WHEN f.last_recorded_on IS NULL THEN p_today
      WHEN f.frequency = 'daily' THEN f.last_recorded_on + 1
      WHEN f.frequency = 'weekly' THEN f.last_recorded_on + 7
      ELSE (f.last_recorded_on + interval '1 month')::date END;
    WHILE nxt <= p_today LOOP
      INSERT INTO expenses (user_id, expense_date, category, description, amount, method, account_id, fixed_expense_id)
      VALUES (f.user_id, nxt, f.category, f.name, f.amount, f.method, f.account_id, f.id);
      UPDATE fixed_expenses SET last_recorded_on = nxt WHERE id = f.id;
      n := n + 1;
      nxt := CASE WHEN f.frequency = 'daily' THEN nxt + 1 WHEN f.frequency = 'weekly' THEN nxt + 7 ELSE (nxt + interval '1 month')::date END;
    END LOOP;
  END LOOP;
  RETURN n;
END $$;
REVOKE EXECUTE ON FUNCTION public.auto_record_fixed_expenses(date) FROM public, anon, authenticated;
SELECT cron.schedule('auto-record-fixed-expenses', '5 21 * * *', $$SELECT public.auto_record_fixed_expenses()$$);