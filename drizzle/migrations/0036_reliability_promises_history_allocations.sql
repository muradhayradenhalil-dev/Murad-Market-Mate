ALTER TABLE public.customers ADD COLUMN reliability_override text CHECK (reliability_override IS NULL OR reliability_override IN ('reliable', 'regular', 'slow'));

ALTER TABLE public.debt_payments ADD COLUMN recorded_by uuid, ADD COLUMN recorded_by_name text;
CREATE TRIGGER debt_payments_stamp_recorder BEFORE INSERT ON public.debt_payments FOR EACH ROW EXECUTE FUNCTION public.stamp_sale_recorder();

-- Payment promises
CREATE TABLE public.payment_promises (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id uuid NOT NULL DEFAULT public.shop_owner_id(),
  customer_id uuid NOT NULL REFERENCES public.customers(id) ON DELETE CASCADE,
  amount numeric NOT NULL CHECK (amount > 0),
  promised_on date NOT NULL,
  made_on date NOT NULL DEFAULT ((now() AT TIME ZONE 'Africa/Addis_Ababa')::date),
  note text,
  recorded_by uuid,
  recorded_by_name text,
  created_at timestamptz NOT NULL DEFAULT now(),
  CHECK (promised_on >= made_on)
);
CREATE INDEX payment_promises_customer_idx ON public.payment_promises (customer_id);
CREATE INDEX payment_promises_owner_date_idx ON public.payment_promises (user_id, promised_on);
GRANT SELECT, INSERT, UPDATE, DELETE ON public.payment_promises TO authenticated;
GRANT ALL ON public.payment_promises TO service_role;
ALTER TABLE public.payment_promises ENABLE ROW LEVEL SECURITY;
CREATE POLICY "Shop credit access" ON public.payment_promises FOR ALL TO authenticated
  USING (user_id = (SELECT public.shop_owner_id()) AND (SELECT public.shop_can('credit')))
  WITH CHECK (user_id = (SELECT public.shop_owner_id()) AND (SELECT public.shop_can('credit'))
    AND EXISTS (SELECT 1 FROM public.customers c WHERE c.id = payment_promises.customer_id AND c.user_id = (SELECT public.shop_owner_id())));
CREATE TRIGGER payment_promises_stamp_recorder BEFORE INSERT ON public.payment_promises FOR EACH ROW EXECUTE FUNCTION public.stamp_sale_recorder();

-- Which items a payment was applied to
CREATE TABLE public.payment_allocations (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id uuid NOT NULL DEFAULT public.shop_owner_id(),
  payment_id uuid NOT NULL REFERENCES public.debt_payments(id) ON DELETE CASCADE,
  sale_item_id uuid NOT NULL REFERENCES public.sale_items(id) ON DELETE CASCADE,
  amount numeric NOT NULL CHECK (amount > 0),
  created_at timestamptz NOT NULL DEFAULT now(),
  UNIQUE (payment_id, sale_item_id)
);
CREATE INDEX payment_allocations_item_idx ON public.payment_allocations (sale_item_id);
CREATE INDEX payment_allocations_owner_idx ON public.payment_allocations (user_id, id);
GRANT SELECT, INSERT, UPDATE, DELETE ON public.payment_allocations TO authenticated;
GRANT ALL ON public.payment_allocations TO service_role;
ALTER TABLE public.payment_allocations ENABLE ROW LEVEL SECURITY;
CREATE POLICY "Shop credit access" ON public.payment_allocations FOR ALL TO authenticated
  USING (user_id = (SELECT public.shop_owner_id()) AND (SELECT public.shop_can('credit')))
  WITH CHECK (user_id = (SELECT public.shop_owner_id()) AND (SELECT public.shop_can('credit'))
    AND EXISTS (SELECT 1 FROM public.debt_payments p WHERE p.id = payment_allocations.payment_id AND p.user_id = (SELECT public.shop_owner_id()))
    AND EXISTS (SELECT 1 FROM public.sale_items i WHERE i.id = payment_allocations.sale_item_id AND i.user_id = (SELECT public.shop_owner_id())));

-- Change history
CREATE TABLE public.record_history (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id uuid NOT NULL,
  customer_id uuid,
  record_type text NOT NULL CHECK (record_type IN ('sale', 'sale_item', 'payment')),
  record_id uuid NOT NULL,
  action text NOT NULL CHECK (action IN ('edited', 'deleted')),
  old_row jsonb NOT NULL,
  changed_by uuid,
  changed_by_name text,
  changed_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX record_history_customer_idx ON public.record_history (user_id, customer_id, changed_at DESC);
GRANT SELECT ON public.record_history TO authenticated;
GRANT ALL ON public.record_history TO service_role;
ALTER TABLE public.record_history ENABLE ROW LEVEL SECURITY;
CREATE POLICY "Shop credit staff read history" ON public.record_history FOR SELECT TO authenticated
  USING (user_id = (SELECT public.shop_owner_id()) AND (SELECT public.shop_can('credit')));

CREATE FUNCTION public.log_record_change() RETURNS trigger
LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE
  v_uid uuid := auth.uid();
  v_owner uuid;
  v_name text;
  v_customer uuid;
  v_old jsonb := to_jsonb(OLD);
  v_new jsonb;
  v_type text;
BEGIN
  IF TG_OP = 'UPDATE' THEN v_new := to_jsonb(NEW); END IF;
  IF TG_TABLE_NAME = 'sale_items' THEN
    v_type := 'sale_item';
    v_old := v_old - 'unit_cost';
    v_new := v_new - 'unit_cost';
    SELECT s.customer_id INTO v_customer FROM public.sales s WHERE s.id = (v_old->>'sale_id')::uuid;
    -- An item removed together with its sale is kept inside that sale's history entry.
    IF NOT FOUND THEN RETURN OLD; END IF;
  ELSE
    v_type := CASE TG_TABLE_NAME WHEN 'sales' THEN 'sale' ELSE 'payment' END;
    v_customer := (v_old->>'customer_id')::uuid;
  END IF;
  IF TG_OP = 'UPDATE' AND v_new = v_old THEN RETURN NEW; END IF;
  IF TG_OP = 'DELETE' AND TG_TABLE_NAME = 'sales' THEN
    v_old := v_old || jsonb_build_object('items', COALESCE(
      (SELECT jsonb_agg(to_jsonb(i) - 'unit_cost' ORDER BY i.created_at, i.id) FROM public.sale_items i WHERE i.sale_id = (v_old->>'id')::uuid), '[]'::jsonb));
  END IF;
  v_owner := (v_old->>'user_id')::uuid;
  IF v_uid IS NOT NULL AND v_uid <> v_owner THEN
    SELECT COALESCE(NULLIF(m.display_name, ''), m.email) INTO v_name FROM public.shop_members m WHERE m.member_id = v_uid LIMIT 1;
  END IF;
  INSERT INTO public.record_history (user_id, customer_id, record_type, record_id, action, old_row, changed_by, changed_by_name)
  VALUES (v_owner, v_customer, v_type, (v_old->>'id')::uuid, CASE TG_OP WHEN 'DELETE' THEN 'deleted' ELSE 'edited' END, v_old, v_uid, v_name);
  IF TG_OP = 'DELETE' THEN RETURN OLD; END IF;
  RETURN NEW;
END $$;
REVOKE EXECUTE ON FUNCTION public.log_record_change() FROM PUBLIC, anon, authenticated;

CREATE TRIGGER sales_history_delete BEFORE DELETE ON public.sales FOR EACH ROW EXECUTE FUNCTION public.log_record_change();
CREATE TRIGGER sales_history_update AFTER UPDATE ON public.sales FOR EACH ROW EXECUTE FUNCTION public.log_record_change();
CREATE TRIGGER sale_items_history_delete BEFORE DELETE ON public.sale_items FOR EACH ROW EXECUTE FUNCTION public.log_record_change();
CREATE TRIGGER sale_items_history_update AFTER UPDATE ON public.sale_items FOR EACH ROW EXECUTE FUNCTION public.log_record_change();
CREATE TRIGGER debt_payments_history_delete BEFORE DELETE ON public.debt_payments FOR EACH ROW EXECUTE FUNCTION public.log_record_change();
CREATE TRIGGER debt_payments_history_update AFTER UPDATE ON public.debt_payments FOR EACH ROW EXECUTE FUNCTION public.log_record_change();

-- A payment and the items it is applied to are saved together.
CREATE FUNCTION public.record_debt_payment(p_customer_id uuid, p_amount numeric, p_method text, p_paid_on date, p_note text, p_account_id uuid, p_allocations jsonb DEFAULT '[]'::jsonb)
RETURNS uuid LANGUAGE plpgsql SET search_path = public AS $$
DECLARE
  v_id uuid;
  v_a jsonb;
  v_item uuid;
  v_amt numeric;
  v_total numeric;
  v_used numeric;
  v_sum numeric := 0;
BEGIN
  IF p_amount IS NULL OR p_amount <= 0 THEN RAISE EXCEPTION 'Enter an amount greater than zero'; END IF;
  PERFORM 1 FROM public.customers c WHERE c.id = p_customer_id FOR UPDATE;
  IF NOT FOUND THEN RAISE EXCEPTION 'Customer not found'; END IF;
  INSERT INTO public.debt_payments (customer_id, amount, method, paid_on, note, account_id)
  VALUES (p_customer_id, p_amount, p_method, p_paid_on, NULLIF(btrim(COALESCE(p_note, '')), ''), p_account_id)
  RETURNING id INTO v_id;
  FOR v_a IN SELECT * FROM jsonb_array_elements(COALESCE(p_allocations, '[]'::jsonb)) LOOP
    v_item := (v_a->>'item_id')::uuid;
    v_amt := round((v_a->>'amount')::numeric, 2);
    IF v_amt IS NULL OR v_amt <= 0 THEN RAISE EXCEPTION 'Each chosen item needs an amount greater than zero'; END IF;
    SELECT COALESCE(i.line_total_birr, round(COALESCE(i.quantity_precise, i.quantity) * i.unit_price, 2)) INTO v_total
    FROM public.sale_items i JOIN public.sales s ON s.id = i.sale_id
    WHERE i.id = v_item AND s.customer_id = p_customer_id AND s.payment_method = 'credit';
    IF NOT FOUND THEN RAISE EXCEPTION 'A chosen item does not belong to this customer''s credit'; END IF;
    SELECT COALESCE(sum(a.amount), 0) INTO v_used FROM public.payment_allocations a WHERE a.sale_item_id = v_item;
    IF v_used + v_amt > v_total + 0.005 THEN RAISE EXCEPTION 'A chosen item is already paid'; END IF;
    INSERT INTO public.payment_allocations (payment_id, sale_item_id, amount) VALUES (v_id, v_item, v_amt);
    v_sum := v_sum + v_amt;
  END LOOP;
  IF v_sum > p_amount + 0.005 THEN RAISE EXCEPTION 'The chosen items add up to more than the payment'; END IF;
  RETURN v_id;
END $$;
REVOKE EXECUTE ON FUNCTION public.record_debt_payment(uuid, numeric, text, date, text, uuid, jsonb) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.record_debt_payment(uuid, numeric, text, date, text, uuid, jsonb) TO authenticated, service_role;