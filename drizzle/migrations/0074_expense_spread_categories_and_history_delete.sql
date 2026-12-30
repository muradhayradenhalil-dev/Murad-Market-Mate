ALTER TABLE public.expenses ADD COLUMN spread_days integer NOT NULL DEFAULT 1 CHECK (spread_days BETWEEN 1 AND 3660);
CREATE INDEX expenses_spread_idx ON public.expenses (user_id, expense_date) WHERE spread_days > 1;
ALTER TABLE public.shop_profile
  ADD COLUMN expense_categories text[] NOT NULL DEFAULT '{}' CHECK (cardinality(expense_categories) <= 30),
  ADD COLUMN daily_net_profit boolean NOT NULL DEFAULT false;
ALTER TABLE public.recurring_payment_events
  ADD COLUMN expense_id uuid REFERENCES public.expenses(id) ON DELETE SET NULL,
  ADD COLUMN equb_entry_id uuid REFERENCES public.equb_entries(id) ON DELETE SET NULL;
CREATE INDEX recurring_payment_events_expense_id_idx ON public.recurring_payment_events (expense_id);
CREATE INDEX recurring_payment_events_equb_entry_id_idx ON public.recurring_payment_events (equb_entry_id);

UPDATE public.recurring_payment_events e SET expense_id = (
  SELECT x.id FROM public.expenses x WHERE x.user_id = e.user_id AND x.expense_date = e.due_on AND x.amount = e.amount AND x.description = e.rule_name AND x.category = r.category ORDER BY x.created_at LIMIT 1)
FROM public.recurring_rules r WHERE r.id = e.rule_id AND r.kind = 'expense' AND e.status = 'recorded';
UPDATE public.recurring_payment_events e SET equb_entry_id = (
  SELECT x.id FROM public.equb_entries x WHERE x.user_id = e.user_id AND x.group_id = r.equb_group_id AND x.kind = 'contribution' AND x.entry_date = e.due_on AND x.amount = e.amount ORDER BY x.created_at LIMIT 1)
FROM public.recurring_rules r WHERE r.id = e.rule_id AND r.kind = 'equb' AND e.status = 'recorded';

DO $$
DECLARE d text; b text;
BEGIN
  d := pg_get_functiondef('public.process_recurring_payments(date,text,uuid)'::regprocedure);
  b := d; d := replace(d, 'next_date date;', 'next_date date; v_expense uuid; v_equb uuid;'); IF d = b THEN RAISE EXCEPTION 'step 1'; END IF;
  b := d; d := replace(d, 'status_name := ''recorded''; funded := false;', 'status_name := ''recorded''; funded := false; v_expense := NULL; v_equb := NULL;'); IF d = b THEN RAISE EXCEPTION 'step 2'; END IF;
  b := d; d := replace(d, 'method,account_id,fixed_expense_id) VALUES(r.user_id,r.next_on,r.category,r.name,r.amount,method_name,chosen,r.fixed_expense_id);',
    'method,account_id,fixed_expense_id,spread_days) VALUES(r.user_id,r.next_on,r.category,r.name,r.amount,method_name,chosen,r.fixed_expense_id,LEAST(3660,GREATEST(1,public.recurring_date(r.start_on,r.frequency,r.every_n,r.occurrence+1)-r.next_on))) RETURNING id INTO v_expense;'); IF d = b THEN RAISE EXCEPTION 'step 3'; END IF;
  b := d; d := replace(d, '''contribution'',r.amount,r.next_on,r.name,chosen);', '''contribution'',r.amount,r.next_on,r.name,chosen) RETURNING id INTO v_equb;'); IF d = b THEN RAISE EXCEPTION 'step 4'; END IF;
  b := d; d := replace(d, 'due_on,amount,status,account_id,method) VALUES(r.user_id,r.id,r.name,r.next_on,r.amount,''recorded'',chosen,method_name);', 'due_on,amount,status,account_id,method,expense_id,equb_entry_id) VALUES(r.user_id,r.id,r.name,r.next_on,r.amount,''recorded'',chosen,method_name,v_expense,v_equb);'); IF d = b THEN RAISE EXCEPTION 'step 5'; END IF;
  EXECUTE d;
  d := pg_get_functiondef('public.validate_recurring_rule()'::regprocedure);
  b := d; d := replace(d, 'Only owner can authorize', 'Only the owner can allow automatic recording'); IF d = b THEN RAISE EXCEPTION 'step 6'; END IF;
  EXECUTE d;
END $$;

CREATE OR REPLACE FUNCTION public.delete_recurring_event(p_event_id uuid) RETURNS void LANGUAGE plpgsql SECURITY DEFINER SET search_path TO 'public' AS $$
DECLARE e recurring_payment_events;
BEGIN
  IF auth.uid() IS NULL OR public.shop_role() <> 'owner' THEN RAISE EXCEPTION 'Owner only'; END IF;
  SELECT * INTO e FROM recurring_payment_events WHERE id = p_event_id AND user_id = auth.uid() FOR UPDATE;
  IF NOT FOUND THEN RAISE EXCEPTION 'Payment not found'; END IF;
  DELETE FROM expenses WHERE id = e.expense_id AND user_id = auth.uid();
  DELETE FROM equb_entries WHERE id = e.equb_entry_id AND user_id = auth.uid();
  DELETE FROM recurring_payment_events WHERE id = e.id;
END $$;
REVOKE EXECUTE ON FUNCTION public.delete_recurring_event(uuid) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.delete_recurring_event(uuid) TO authenticated;