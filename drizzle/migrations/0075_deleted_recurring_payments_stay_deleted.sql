ALTER TABLE public.recurring_payment_events DROP CONSTRAINT recurring_payment_events_status_check;
ALTER TABLE public.recurring_payment_events ADD CONSTRAINT recurring_payment_events_status_check CHECK (status IN ('recorded','blocked','failed','finished','deleted'));
CREATE OR REPLACE FUNCTION public.delete_recurring_event(p_event_id uuid) RETURNS void LANGUAGE plpgsql SECURITY DEFINER SET search_path TO 'public' AS $$
DECLARE e recurring_payment_events;
BEGIN
  IF auth.uid() IS NULL OR public.shop_role() <> 'owner' THEN RAISE EXCEPTION 'Owner only'; END IF;
  SELECT * INTO e FROM recurring_payment_events WHERE id = p_event_id AND user_id = auth.uid() FOR UPDATE;
  IF NOT FOUND THEN RAISE EXCEPTION 'Payment not found'; END IF;
  DELETE FROM expenses WHERE id = e.expense_id AND user_id = auth.uid();
  DELETE FROM equb_entries WHERE id = e.equb_entry_id AND user_id = auth.uid();
  -- A recorded date leaves a marker behind, so a restarted schedule skips it.
  IF e.status = 'recorded' THEN UPDATE recurring_payment_events SET status = 'deleted' WHERE id = e.id;
  ELSE DELETE FROM recurring_payment_events WHERE id = e.id; END IF;
END $$;
DO $$
DECLARE d text; b text;
BEGIN
  d := pg_get_functiondef('public.process_recurring_payments(date,text,uuid)'::regprocedure);
  b := d; d := replace(d, 'WHERE rule_id=r.id AND due_on=r.next_on AND status=''recorded'')', 'WHERE rule_id=r.id AND due_on=r.next_on AND status IN (''recorded'',''deleted''))');
  IF d = b THEN RAISE EXCEPTION 'skip check not found'; END IF;
  EXECUTE d;
END $$;