CREATE TABLE public.payment_sms (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id uuid NOT NULL DEFAULT public.shop_owner_id(),
  method text NOT NULL CHECK (method IN ('telebirr','bank')),
  amount numeric(14,2) NOT NULL CHECK (amount > 0 AND amount < 100000000000),
  reference text NOT NULL CHECK (reference ~ '^[A-Z0-9]{6,40}$'),
  sender text CHECK (sender IS NULL OR length(sender) <= 120),
  received_on date NOT NULL,
  sale_id uuid REFERENCES public.sales(id) ON DELETE CASCADE,
  debt_payment_id uuid REFERENCES public.debt_payments(id) ON DELETE CASCADE,
  created_by uuid,
  created_at timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT payment_sms_one_record CHECK (num_nonnulls(sale_id, debt_payment_id) = 1),
  CONSTRAINT payment_sms_reference_once UNIQUE (user_id, reference),
  CONSTRAINT payment_sms_sale_once UNIQUE (sale_id),
  CONSTRAINT payment_sms_payment_once UNIQUE (debt_payment_id)
);
CREATE INDEX payment_sms_recent ON public.payment_sms (user_id, created_at DESC);
REVOKE ALL ON public.payment_sms FROM PUBLIC, anon, authenticated;
GRANT SELECT, INSERT, DELETE ON public.payment_sms TO authenticated;
GRANT ALL ON public.payment_sms TO service_role;
ALTER TABLE public.payment_sms ENABLE ROW LEVEL SECURITY;
CREATE POLICY "Shop sms read" ON public.payment_sms FOR SELECT TO authenticated
  USING (user_id = public.shop_owner_id() AND (SELECT public.shop_can('money')) AND (SELECT public.shop_can('credit')));
CREATE POLICY "Shop sms insert" ON public.payment_sms FOR INSERT TO authenticated
  WITH CHECK (user_id = public.shop_owner_id() AND (SELECT public.shop_can('money')) AND (SELECT public.shop_can('credit')) AND (SELECT public.shop_can_write()));
CREATE POLICY "Shop sms delete" ON public.payment_sms FOR DELETE TO authenticated
  USING (user_id = public.shop_owner_id() AND (SELECT public.shop_can('money')) AND (SELECT public.shop_can('credit')) AND (SELECT public.shop_can_delete()));

CREATE FUNCTION public.guard_payment_sms() RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path TO 'public' AS $$
DECLARE v_amount numeric; v_method text;
BEGIN
  NEW.created_by := auth.uid();
  NEW.created_at := now();
  IF NEW.sale_id IS NOT NULL THEN
    SELECT s.payment_method, (SELECT sum(coalesce(i.line_total_birr, round(coalesce(i.quantity_precise, i.quantity) * i.unit_price, 2))) FROM sale_items i WHERE i.sale_id = s.id)
      INTO v_method, v_amount FROM sales s WHERE s.id = NEW.sale_id AND s.user_id = NEW.user_id;
  ELSE
    SELECT p.method, p.amount INTO v_method, v_amount FROM debt_payments p WHERE p.id = NEW.debt_payment_id AND p.user_id = NEW.user_id;
  END IF;
  IF v_method IS NULL THEN RAISE EXCEPTION 'Sale or payment not found'; END IF;
  IF v_method <> NEW.method OR round(v_amount, 2) <> NEW.amount THEN RAISE EXCEPTION 'The amount or payment type of this record does not match the SMS'; END IF;
  RETURN NEW;
END $$;
REVOKE ALL ON FUNCTION public.guard_payment_sms() FROM PUBLIC, anon, authenticated;
CREATE TRIGGER payment_sms_guard BEFORE INSERT ON public.payment_sms FOR EACH ROW EXECUTE FUNCTION public.guard_payment_sms();