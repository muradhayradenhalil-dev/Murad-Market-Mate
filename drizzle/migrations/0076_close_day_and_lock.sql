ALTER TABLE public.day_closings ADD COLUMN totals jsonb;
ALTER TABLE public.shop_profile ADD COLUMN closing_reminder_hour smallint CHECK (closing_reminder_hour BETWEEN 12 AND 23);

ALTER TABLE public.record_history DROP CONSTRAINT record_history_action_check;
ALTER TABLE public.record_history ADD CONSTRAINT record_history_action_check CHECK (action IN ('created','edited','deleted','reopened'));
ALTER TABLE public.record_history DROP CONSTRAINT record_history_record_type_check;
ALTER TABLE public.record_history ADD CONSTRAINT record_history_record_type_check CHECK (record_type IN ('sale','sale_item','payment','customer','product','account','staff','permissions','settings','expense','supplier','supplier_entry','stock','account_move','equb_entry','loan','loan_repayment','transfer','closing'));

-- Totals of a range of days. Entries paid from a non-cash account never touch the drawer.
CREATE FUNCTION public.day_cash_totals(p_owner uuid, p_from date, p_to date) RETURNS jsonb LANGUAGE sql STABLE SECURITY DEFINER SET search_path TO 'public' AS $$
WITH box AS (SELECT id FROM money_accounts WHERE user_id = p_owner AND kind = 'cash'),
s AS (SELECT s.payment_method m, sum(coalesce(i.line_total_birr, round(coalesce(i.quantity_precise, i.quantity) * i.unit_price, 2))) a FROM sales s JOIN sale_items i ON i.sale_id = s.id WHERE s.user_id = p_owner AND s.sale_date BETWEEN p_from AND p_to GROUP BY 1),
p AS (SELECT method m, sum(amount) a, sum(amount) FILTER (WHERE method = 'cash' AND (account_id IS NULL OR account_id IN (SELECT id FROM box))) drawer FROM debt_payments WHERE user_id = p_owner AND paid_on BETWEEN p_from AND p_to GROUP BY 1),
t AS (SELECT direction d, sum(amount) a FROM account_transactions WHERE user_id = p_owner AND txn_date BETWEEN p_from AND p_to AND account_id IN (SELECT id FROM box)
  AND coalesce(sale_id, expense_id, equb_entry_id, debt_payment_id, supplier_entry_id, loan_id, loan_repayment_id) IS NULL GROUP BY 1),
l AS (SELECT jsonb_build_object(
  'sales', coalesce((SELECT a FROM s WHERE m = 'cash'), 0),
  'payments', coalesce((SELECT sum(drawer) FROM p), 0),
  'loanRepayments', coalesce((SELECT sum(amount) FROM loan_repayments WHERE user_id = p_owner AND paid_on BETWEEN p_from AND p_to AND method = 'cash' AND (account_id IS NULL OR account_id IN (SELECT id FROM box))), 0),
  'equbPayout', coalesce((SELECT sum(amount) FROM equb_entries WHERE user_id = p_owner AND entry_date BETWEEN p_from AND p_to AND kind = 'payout' AND supplier_id IS NULL AND (account_id IS NULL OR account_id IN (SELECT id FROM box))), 0),
  'other', coalesce((SELECT a FROM t WHERE d = 'in'), 0)) i,
 jsonb_build_object(
  'expenses', coalesce((SELECT sum(amount) FROM expenses WHERE user_id = p_owner AND expense_date BETWEEN p_from AND p_to AND method = 'cash' AND (account_id IS NULL OR account_id IN (SELECT id FROM box))), 0),
  'suppliers', coalesce((SELECT sum(amount) FROM supplier_entries WHERE user_id = p_owner AND entry_date BETWEEN p_from AND p_to AND kind = 'payment' AND equb_entry_id IS NULL AND coalesce(method, 'cash') = 'cash' AND (account_id IS NULL OR account_id IN (SELECT id FROM box))), 0),
  'equbContribution', coalesce((SELECT sum(amount) FROM equb_entries WHERE user_id = p_owner AND entry_date BETWEEN p_from AND p_to AND kind = 'contribution' AND (account_id IS NULL OR account_id IN (SELECT id FROM box))), 0),
  'loans', coalesce((SELECT sum(amount) FROM personal_loans WHERE user_id = p_owner AND lent_on BETWEEN p_from AND p_to AND (account_id IS NULL OR account_id IN (SELECT id FROM box))), 0),
  'other', coalesce((SELECT a FROM t WHERE d = 'out'), 0)) o)
SELECT jsonb_build_object(
  'sales', (SELECT jsonb_object_agg(k, coalesce((SELECT a FROM s WHERE m = k), 0)) FROM unnest(ARRAY['cash','telebirr','bank','credit']) k),
  'payments', (SELECT jsonb_object_agg(k, coalesce((SELECT a FROM p WHERE m = k), 0)) FROM unnest(ARRAY['cash','telebirr','bank']) k),
  'in', l.i, 'out', l.o,
  'cash_in', round((SELECT sum(value::numeric) FROM jsonb_each_text(l.i)), 2),
  'cash_out', round((SELECT sum(value::numeric) FROM jsonb_each_text(l.o)), 2)) FROM l $$;
REVOKE ALL ON FUNCTION public.day_cash_totals(uuid, date, date) FROM PUBLIC, anon, authenticated;

-- What the closing page shows. An employee gets the day's totals only, for today and yesterday.
CREATE FUNCTION public.day_closing_state(p_day date) RETURNS jsonb LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path TO 'public' AS $$
DECLARE v_owner uuid := shop_owner_id(); v_role text := shop_role(); v_today date := (now() AT TIME ZONE 'Africa/Addis_Ababa')::date; prev day_closings; gap jsonb; v_opening numeric;
BEGIN
  IF auth.uid() IS NULL OR v_role NOT IN ('owner','manager','cashier') THEN RAISE EXCEPTION 'Closing access required' USING ERRCODE = '42501'; END IF;
  IF p_day IS NULL OR p_day > v_today THEN RAISE EXCEPTION 'A future day cannot be closed' USING ERRCODE = '22023'; END IF;
  IF v_role = 'cashier' AND p_day < v_today - 1 THEN RAISE EXCEPTION 'Closing access required' USING ERRCODE = '42501'; END IF;
  SELECT * INTO prev FROM day_closings WHERE user_id = v_owner AND reopened_at IS NULL AND closing_date < p_day ORDER BY closing_date DESC LIMIT 1;
  IF prev.id IS NOT NULL THEN
    v_opening := prev.left_cash;
    IF prev.closing_date < p_day - 1 THEN
      gap := day_cash_totals(v_owner, prev.closing_date + 1, p_day - 1);
      v_opening := greatest(0, v_opening + (gap->>'cash_in')::numeric - (gap->>'cash_out')::numeric);
    END IF;
  END IF;
  RETURN day_cash_totals(v_owner, p_day, p_day) || jsonb_build_object('opening', v_opening, 'previous', prev.closing_date, 'gap', coalesce(prev.closing_date < p_day - 1, false));
END $$;
REVOKE ALL ON FUNCTION public.day_closing_state(date) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.day_closing_state(date) TO authenticated;

CREATE FUNCTION public.close_day(p_day date, p_opening numeric, p_counted numeric, p_taken numeric, p_note text, p_cash_in numeric, p_cash_out numeric) RETURNS uuid LANGUAGE plpgsql SECURITY DEFINER SET search_path TO 'public' AS $$
DECLARE s jsonb; v_id uuid; v_owner uuid := shop_owner_id();
BEGIN
  IF auth.uid() IS NULL OR shop_role() NOT IN ('owner','manager','cashier') THEN RAISE EXCEPTION 'Closing access required' USING ERRCODE = '42501'; END IF;
  -- Waits for entries being saved right now, and holds new ones until the day is locked.
  PERFORM pg_advisory_xact_lock(hashtextextended('day_closing' || v_owner::text || p_day::text, 0));
  s := day_closing_state(p_day);
  IF p_opening IS NULL OR p_counted IS NULL THEN RAISE EXCEPTION 'Enter the cash you counted'; END IF;
  IF (s->>'cash_in')::numeric IS DISTINCT FROM round(p_cash_in, 2) OR (s->>'cash_out')::numeric IS DISTINCT FROM round(p_cash_out, 2)
     OR (shop_role() = 'cashier' AND (s->>'opening') IS NOT NULL AND (s->>'opening')::numeric <> round(p_opening, 2)) THEN
    RAISE EXCEPTION 'closing_changed';
  END IF;
  INSERT INTO day_closings(user_id, closing_date, opening_cash, cash_in, cash_out, counted_cash, taken_out, note, totals)
  VALUES (v_owner, p_day, round(p_opening, 2), (s->>'cash_in')::numeric, (s->>'cash_out')::numeric, round(p_counted, 2), round(coalesce(p_taken, 0), 2), nullif(btrim(p_note), ''), s) RETURNING id INTO v_id;
  RETURN v_id;
END $$;
REVOKE ALL ON FUNCTION public.close_day(date, numeric, numeric, numeric, text, numeric, numeric) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.close_day(date, numeric, numeric, numeric, text, numeric, numeric) TO authenticated;

REVOKE INSERT ON public.day_closings FROM authenticated;
DROP POLICY "Shop closing insert" ON public.day_closings;
DROP POLICY "Shop closing read" ON public.day_closings;
CREATE POLICY "Shop closing read" ON public.day_closings FOR SELECT TO authenticated USING (user_id = (SELECT shop_owner_id()) AND ((SELECT shop_role()) IN ('owner','manager')
  OR ((SELECT shop_role()) = 'cashier' AND (closed_by = (SELECT auth.uid()) OR closing_date >= (now() AT TIME ZONE 'Africa/Addis_Ababa')::date - 1))));

CREATE FUNCTION public.log_day_closing() RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path TO 'public' AS $$
DECLARE v_name text; v_changes jsonb := '{}'; f text; n jsonb := to_jsonb(NEW);
BEGIN
  IF TG_OP = 'UPDATE' AND (OLD.reopened_at IS NOT NULL OR NEW.reopened_at IS NULL) THEN RETURN NEW; END IF;
  IF auth.uid() <> NEW.user_id THEN SELECT coalesce(nullif(display_name, ''), email) INTO v_name FROM shop_members WHERE member_id = auth.uid() LIMIT 1; END IF;
  FOREACH f IN ARRAY ARRAY['closing_date','opening_cash','expected_cash','counted_cash','difference','note'] LOOP
    IF coalesce(n->f, 'null') <> 'null' THEN v_changes := v_changes || jsonb_build_object(f, jsonb_build_array(NULL, n->f)); END IF;
  END LOOP;
  INSERT INTO record_history(user_id, record_type, record_id, action, old_row, changed_by, changed_by_name)
  VALUES (NEW.user_id, 'closing', NEW.id, CASE TG_OP WHEN 'INSERT' THEN 'created' ELSE 'reopened' END, jsonb_build_object('label', '', 'changes', v_changes), auth.uid(), v_name);
  RETURN NEW;
END $$;
REVOKE ALL ON FUNCTION public.log_day_closing() FROM PUBLIC, anon, authenticated;
CREATE TRIGGER day_closings_log AFTER INSERT OR UPDATE ON public.day_closings FOR EACH ROW EXECUTE FUNCTION public.log_day_closing();

-- Nothing dated on a closed day may be added, changed or deleted until the owner reopens it.
CREATE FUNCTION public.guard_closed_day() RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path TO 'public' AS $$
DECLARE o jsonb; n jsonb; r jsonb; d date; v_owner uuid; skip text[] := ARRAY['proof_path','item_name_am','due_on','phone'];
BEGIN
  IF TG_OP <> 'INSERT' THEN o := to_jsonb(OLD); END IF;
  IF TG_OP <> 'DELETE' THEN n := to_jsonb(NEW); END IF;
  -- Background jobs, and mirrored rows whose own source record is checked here itself, pass.
  IF auth.uid() IS NULL OR current_setting('app.day_lock', true) = 'off' OR (TG_OP <> 'DELETE' AND pg_trigger_depth() > 1)
     OR (TG_OP = 'UPDATE' AND o - skip = n - skip)
     OR (TG_TABLE_NAME = 'account_transactions' AND TG_OP = 'DELETE' AND coalesce(o->>'sale_id', o->>'expense_id', o->>'equb_entry_id', o->>'debt_payment_id', o->>'supplier_entry_id', o->>'transfer_id', o->>'loan_id', o->>'loan_repayment_id') IS NOT NULL) THEN
    IF TG_OP = 'DELETE' THEN RETURN OLD; END IF;
    RETURN NEW;
  END IF;
  v_owner := shop_owner_id();
  FOREACH r IN ARRAY ARRAY[o, n] LOOP
    CONTINUE WHEN r IS NULL;
    IF TG_TABLE_NAME = 'sale_items' THEN SELECT s.sale_date INTO d FROM sales s WHERE s.id = (r->>'sale_id')::uuid; ELSE d := (r->>TG_ARGV[0])::date; END IF;
    CONTINUE WHEN d IS NULL;
    PERFORM pg_advisory_xact_lock_shared(hashtextextended('day_closing' || v_owner::text || d::text, 0));
    IF EXISTS (SELECT 1 FROM day_closings c WHERE c.user_id = v_owner AND c.closing_date = d AND c.reopened_at IS NULL) THEN
      RAISE EXCEPTION 'This day is closed. The owner can reopen it.';
    END IF;
  END LOOP;
  IF TG_OP = 'DELETE' THEN RETURN OLD; END IF;
  RETURN NEW;
END $$;
REVOKE ALL ON FUNCTION public.guard_closed_day() FROM PUBLIC, anon, authenticated;
DO $$ DECLARE x text[]; BEGIN
  FOREACH x SLICE 1 IN ARRAY ARRAY[['sales','sale_date'],['sale_items',''],['debt_payments','paid_on'],['expenses','expense_date'],['supplier_entries','entry_date'],['equb_entries','entry_date'],['personal_loans','lent_on'],['loan_repayments','paid_on'],['account_transactions','txn_date'],['account_transfers','transfer_date']] LOOP
    EXECUTE format('CREATE TRIGGER closed_day_lock BEFORE INSERT OR UPDATE OR DELETE ON public.%I FOR EACH ROW EXECUTE FUNCTION public.guard_closed_day(%L)', x[1], x[2]);
  END LOOP;
END $$;

-- Payments the owner allowed to run by themselves may fall on a closed day; removing sample data must not be stopped by it.
DO $$ DECLARE d text; b text; BEGIN
  d := pg_get_functiondef('public.process_recurring_payments(date,text,uuid)'::regprocedure); b := d;
  d := replace(d, 'PERFORM pg_advisory_xact_lock(610812);', 'PERFORM pg_advisory_xact_lock(610812); PERFORM set_config(''app.day_lock'', ''off'', true);');
  IF d = b THEN RAISE EXCEPTION 'recurring'; END IF; EXECUTE d;
  d := pg_get_functiondef('public.remove_demo_data()'::regprocedure); b := d;
  d := replace(d, '''demo_data'', 0));', '''demo_data'', 0)); PERFORM set_config(''app.day_lock'', ''off'', true);');
  IF d = b THEN RAISE EXCEPTION 'demo'; END IF; EXECUTE d;
END $$;