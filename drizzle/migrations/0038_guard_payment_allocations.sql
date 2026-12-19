CREATE FUNCTION public.guard_payment_allocation() RETURNS trigger
LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE
  v_pay_amount numeric;
  v_customer uuid;
  v_owner uuid;
  v_item_total numeric;
  v_sum numeric;
BEGIN
  SELECT p.amount, p.customer_id, p.user_id INTO v_pay_amount, v_customer, v_owner
  FROM public.debt_payments p WHERE p.id = NEW.payment_id FOR UPDATE;
  IF NOT FOUND THEN RAISE EXCEPTION 'Payment not found'; END IF;
  IF NEW.user_id IS DISTINCT FROM v_owner THEN RAISE EXCEPTION 'Payment belongs to another shop'; END IF;

  SELECT COALESCE(i.line_total_birr, round(COALESCE(i.quantity_precise, i.quantity) * i.unit_price, 2)) INTO v_item_total
  FROM public.sale_items i JOIN public.sales s ON s.id = i.sale_id
  WHERE i.id = NEW.sale_item_id AND s.customer_id = v_customer AND s.payment_method = 'credit' AND s.user_id = v_owner
  FOR UPDATE OF i;
  IF NOT FOUND THEN RAISE EXCEPTION 'A chosen item does not belong to this customer''s credit'; END IF;

  SELECT COALESCE(sum(a.amount), 0) INTO v_sum FROM public.payment_allocations a WHERE a.sale_item_id = NEW.sale_item_id AND a.id <> NEW.id;
  IF v_sum + NEW.amount > v_item_total + 0.005 THEN RAISE EXCEPTION 'A chosen item is already paid'; END IF;

  SELECT COALESCE(sum(a.amount), 0) INTO v_sum FROM public.payment_allocations a WHERE a.payment_id = NEW.payment_id AND a.id <> NEW.id;
  IF v_sum + NEW.amount > v_pay_amount + 0.005 THEN RAISE EXCEPTION 'The chosen items add up to more than the payment'; END IF;
  RETURN NEW;
END $$;
REVOKE EXECUTE ON FUNCTION public.guard_payment_allocation() FROM PUBLIC, anon, authenticated;
CREATE TRIGGER payment_allocations_guard BEFORE INSERT OR UPDATE ON public.payment_allocations
FOR EACH ROW EXECUTE FUNCTION public.guard_payment_allocation();