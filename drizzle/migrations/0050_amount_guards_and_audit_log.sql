ALTER TABLE public.stock_movements ADD CONSTRAINT stock_movements_in_positive CHECK (kind <> 'in' OR quantity > 0);
ALTER TABLE public.customers ADD CONSTRAINT customers_credit_limit_nonnegative CHECK (credit_limit IS NULL OR credit_limit >= 0);
ALTER TABLE public.equb_entries ADD CONSTRAINT equb_entries_amount_positive CHECK (amount > 0);
ALTER TABLE public.equb_groups ADD CONSTRAINT equb_groups_positive CHECK (contribution > 0 AND members >= 1);

ALTER TABLE public.record_history DROP CONSTRAINT IF EXISTS record_history_action_check;
ALTER TABLE public.record_history ADD CONSTRAINT record_history_action_check CHECK (action = ANY (ARRAY['created'::text, 'edited'::text, 'deleted'::text]));
CREATE INDEX IF NOT EXISTS record_history_shop_time_idx ON public.record_history USING btree (user_id, changed_at DESC, id);

-- For 'created' entries old_row holds the record as it was first saved (purchase cost left out).
CREATE OR REPLACE FUNCTION public.log_record_created()
 RETURNS trigger
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
DECLARE v_uid uuid := auth.uid(); v_name text; v_row jsonb; v_type text;
BEGIN
  IF TG_TABLE_NAME = 'sales' THEN
    -- Runs at the end of the transaction, when the sale's items exist; a sale removed meanwhile leaves nothing to log.
    SELECT to_jsonb(s) || jsonb_build_object('items', COALESCE(
      (SELECT jsonb_agg(to_jsonb(i) - 'unit_cost' ORDER BY i.created_at, i.id) FROM public.sale_items i WHERE i.sale_id = s.id), '[]'::jsonb))
      INTO v_row FROM public.sales s WHERE s.id = NEW.id;
    IF v_row IS NULL THEN RETURN NULL; END IF;
    v_type := 'sale';
  ELSE
    v_row := to_jsonb(NEW);
    v_type := 'payment';
  END IF;
  IF v_uid IS NOT NULL AND v_uid <> NEW.user_id THEN
    SELECT COALESCE(NULLIF(m.display_name, ''), m.email) INTO v_name FROM public.shop_members m WHERE m.member_id = v_uid LIMIT 1;
  END IF;
  INSERT INTO public.record_history (user_id, customer_id, record_type, record_id, action, old_row, changed_by, changed_by_name)
  VALUES (NEW.user_id, NEW.customer_id, v_type, NEW.id, 'created', v_row, v_uid, v_name);
  RETURN NULL;
END $function$;
REVOKE ALL ON FUNCTION public.log_record_created() FROM PUBLIC, anon, authenticated;

CREATE CONSTRAINT TRIGGER sales_history_insert AFTER INSERT ON public.sales DEFERRABLE INITIALLY DEFERRED FOR EACH ROW EXECUTE FUNCTION public.log_record_created();
CREATE TRIGGER debt_payments_history_insert AFTER INSERT ON public.debt_payments FOR EACH ROW EXECUTE FUNCTION public.log_record_created();

INSERT INTO public.record_history (user_id, customer_id, record_type, record_id, action, old_row, changed_by, changed_by_name, changed_at)
SELECT s.user_id, s.customer_id, 'sale', s.id, 'created',
  to_jsonb(s) || jsonb_build_object('items', COALESCE((SELECT jsonb_agg(to_jsonb(i) - 'unit_cost' ORDER BY i.created_at, i.id) FROM public.sale_items i WHERE i.sale_id = s.id), '[]'::jsonb)),
  s.recorded_by, s.recorded_by_name, s.created_at
FROM public.sales s;
INSERT INTO public.record_history (user_id, customer_id, record_type, record_id, action, old_row, changed_by, changed_by_name, changed_at)
SELECT p.user_id, p.customer_id, 'payment', p.id, 'created', to_jsonb(p), p.recorded_by, p.recorded_by_name, p.created_at
FROM public.debt_payments p;