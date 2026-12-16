CREATE OR REPLACE FUNCTION public.update_credit_debt_item(
  p_item_id uuid,
  p_item_name text,
  p_unit_price numeric
)
RETURNS void
LANGUAGE plpgsql
SET search_path TO 'public'
AS $$
DECLARE
  v_sale_id uuid;
  v_customer_id uuid;
  v_quantity numeric;
  v_limit numeric;
  v_other_debt numeric;
  v_paid numeric;
  v_price numeric;
BEGIN
  IF auth.uid() IS NULL THEN
    RAISE EXCEPTION 'Not signed in';
  END IF;
  IF NOT public.shop_can('sales') OR NOT public.shop_can('credit') THEN
    RAISE EXCEPTION 'Not allowed';
  END IF;
  IF p_item_name IS NULL OR btrim(p_item_name) = '' THEN
    RAISE EXCEPTION 'Item name is required';
  END IF;
  IF p_unit_price IS NULL OR p_unit_price < 0 THEN
    RAISE EXCEPTION 'Unit price must be zero or more';
  END IF;

  v_price := round(p_unit_price, 2);

  SELECT s.id, s.customer_id, si.quantity
    INTO v_sale_id, v_customer_id, v_quantity
  FROM public.sale_items si
  JOIN public.sales s ON s.id = si.sale_id
  WHERE si.id = p_item_id
    AND s.payment_method = 'credit'
    AND s.user_id = public.shop_owner_id()
    AND si.user_id = public.shop_owner_id();

  IF NOT FOUND THEN
    RAISE EXCEPTION 'Credit debt item not found';
  END IF;

  SELECT c.credit_limit INTO v_limit
  FROM public.customers c
  WHERE c.id = v_customer_id
    AND c.user_id = public.shop_owner_id()
  FOR UPDATE;

  IF NOT FOUND THEN
    RAISE EXCEPTION 'Customer not found';
  END IF;

  IF COALESCE(v_limit, 0) > 0 THEN
    SELECT COALESCE(SUM(si.quantity * si.unit_price), 0)
      INTO v_other_debt
    FROM public.sales s
    JOIN public.sale_items si ON si.sale_id = s.id
    WHERE s.customer_id = v_customer_id
      AND s.payment_method = 'credit'
      AND si.id <> p_item_id;

    SELECT COALESCE(SUM(dp.amount), 0) INTO v_paid
    FROM public.debt_payments dp
    WHERE dp.customer_id = v_customer_id;

    IF v_other_debt + (v_quantity * v_price) - v_paid > v_limit THEN
      RAISE EXCEPTION 'Credit limit exceeded: % Br remaining',
        round(GREATEST(v_limit - (v_other_debt - v_paid), 0), 2);
    END IF;
  END IF;

  UPDATE public.sale_items
  SET item_name = btrim(p_item_name), unit_price = v_price
  WHERE id = p_item_id AND sale_id = v_sale_id;
END;
$$;

REVOKE EXECUTE ON FUNCTION public.update_credit_debt_item(uuid, text, numeric) FROM public, anon;
GRANT EXECUTE ON FUNCTION public.update_credit_debt_item(uuid, text, numeric) TO authenticated, service_role;