ALTER TABLE public.equb_entries ADD COLUMN supplier_id uuid REFERENCES public.suppliers(id) ON DELETE SET NULL;
ALTER TABLE public.supplier_entries ADD COLUMN equb_entry_id uuid REFERENCES public.equb_entries(id) ON DELETE CASCADE;

CREATE OR REPLACE FUNCTION public.sync_equb_supplier() RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
BEGIN
  DELETE FROM supplier_entries WHERE equb_entry_id = NEW.id;
  IF NEW.kind = 'payout' AND NEW.supplier_id IS NOT NULL THEN
    IF NOT EXISTS (SELECT 1 FROM suppliers s WHERE s.id = NEW.supplier_id AND s.user_id = NEW.user_id) THEN
      RAISE EXCEPTION 'Supplier not found';
    END IF;
    INSERT INTO supplier_entries (user_id, supplier_id, kind, amount, method, entry_date, note, equb_entry_id)
    VALUES (NEW.user_id, NEW.supplier_id, 'payment', NEW.amount, 'cash', NEW.entry_date, 'Equb payout', NEW.id);
  END IF;
  RETURN NEW;
END $$;
CREATE TRIGGER equb_entries_supplier AFTER INSERT OR UPDATE ON public.equb_entries FOR EACH ROW EXECUTE FUNCTION public.sync_equb_supplier();

CREATE TABLE public.automation_runs (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id uuid NOT NULL,
  run_on date NOT NULL,
  expenses_recorded integer NOT NULL DEFAULT 0,
  equb_recorded integer NOT NULL DEFAULT 0,
  created_at timestamptz NOT NULL DEFAULT now()
);
GRANT SELECT ON public.automation_runs TO authenticated;
GRANT ALL ON public.automation_runs TO service_role;
ALTER TABLE public.automation_runs ENABLE ROW LEVEL SECURITY;
CREATE POLICY "shop reads automation runs" ON public.automation_runs FOR SELECT TO authenticated
  USING (user_id = public.shop_owner_id() AND public.shop_can('money'));

CREATE OR REPLACE FUNCTION public.auto_record_equb(p_today date DEFAULT (now() AT TIME ZONE 'Africa/Addis_Ababa')::date)
RETURNS TABLE(owner uuid, n integer) LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE g record; last_d date; acc uuid; cnt int; nxt date;
BEGIN
  CREATE TEMP TABLE IF NOT EXISTS _eq(owner uuid, n int) ON COMMIT DROP;
  FOR g IN SELECT * FROM equb_groups FOR UPDATE LOOP
    SELECT e.entry_date, e.account_id INTO last_d, acc FROM equb_entries e WHERE e.group_id = g.id AND e.kind = 'contribution' ORDER BY e.entry_date DESC, e.created_at DESC LIMIT 1;
    SELECT count(*) INTO cnt FROM equb_entries e WHERE e.group_id = g.id AND e.kind = 'contribution';
    nxt := CASE WHEN last_d IS NULL THEN g.start_date
      WHEN g.frequency = 'daily' THEN last_d + 1 WHEN g.frequency = 'weekly' THEN last_d + 7
      ELSE (last_d + interval '1 month')::date END;
    WHILE nxt <= p_today AND cnt < g.members LOOP
      INSERT INTO equb_entries (user_id, group_id, kind, amount, entry_date, note, account_id)
      VALUES (g.user_id, g.id, 'contribution', g.contribution, nxt, 'Auto', acc);
      INSERT INTO _eq VALUES (g.user_id, 1);
      cnt := cnt + 1;
      nxt := CASE WHEN g.frequency = 'daily' THEN nxt + 1 WHEN g.frequency = 'weekly' THEN nxt + 7 ELSE (nxt + interval '1 month')::date END;
    END LOOP;
  END LOOP;
  RETURN QUERY SELECT _eq.owner, sum(_eq.n)::int FROM _eq GROUP BY 1;
END $$;

CREATE OR REPLACE FUNCTION public.run_daily_automation(p_today date DEFAULT (now() AT TIME ZONE 'Africa/Addis_Ababa')::date)
RETURNS void LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE before_exp timestamptz := clock_timestamp();
BEGIN
  PERFORM public.auto_record_fixed_expenses(p_today);
  CREATE TEMP TABLE _eqres ON COMMIT DROP AS SELECT * FROM public.auto_record_equb(p_today);
  INSERT INTO automation_runs (user_id, run_on, expenses_recorded, equb_recorded)
  SELECT o.uid, p_today,
    (SELECT count(*) FROM expenses e WHERE e.user_id = o.uid AND e.fixed_expense_id IS NOT NULL AND e.created_at >= before_exp),
    COALESCE((SELECT r.n FROM _eqres r WHERE r.owner = o.uid), 0)
  FROM (SELECT user_id uid FROM fixed_expenses UNION SELECT user_id FROM equb_groups) o;
END $$;
REVOKE EXECUTE ON FUNCTION public.auto_record_equb(date), public.run_daily_automation(date) FROM public, anon, authenticated;
SELECT cron.unschedule('auto-record-fixed-expenses');
SELECT cron.schedule('daily-automation', '5 21 * * *', $$SELECT public.run_daily_automation()$$);