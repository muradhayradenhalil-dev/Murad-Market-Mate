CREATE OR REPLACE FUNCTION public.create_sale(p_sale_date date, p_payment_method text, p_customer_id uuid, p_note text, p_items jsonb)
 RETURNS uuid
 LANGUAGE plpgsql
 SET search_path TO 'public'
AS $function$
DECLARE
  v_sale_id uuid; v_item jsonb; v_pid uuid; v_qty numeric;
  v_limit numeric; v_total numeric; v_balance numeric;
BEGIN
  IF p_items IS NULL OR jsonb_array_length(p_items) = 0 THEN
    RAISE EXCEPTION 'A sale needs at least one item';
  END IF;
  IF p_payment_method = 'credit' THEN
    IF p_customer_id IS NULL THEN RAISE EXCEPTION 'A credit sale needs a customer'; END IF;
    SELECT credit_limit INTO v_limit FROM customers WHERE id = p_customer_id FOR UPDATE;
    IF NOT FOUND THEN RAISE EXCEPTION 'Customer not found'; END IF;
    IF COALESCE(v_limit, 0) > 0 THEN
      SELECT COALESCE(SUM((i->>'quantity')::numeric * (i->>'unit_price')::numeric), 0) INTO v_total FROM jsonb_array_elements(p_items) i;
      SELECT COALESCE((SELECT SUM(si.quantity * si.unit_price) FROM sales s JOIN sale_items si ON si.sale_id = s.id
                        WHERE s.customer_id = p_customer_id AND s.payment_method = 'credit'), 0)
           - COALESCE((SELECT SUM(amount) FROM debt_payments WHERE customer_id = p_customer_id), 0) INTO v_balance;
      IF v_balance + v_total > v_limit THEN
        RAISE EXCEPTION 'Credit limit exceeded: % Br remaining', round(GREATEST(v_limit - v_balance, 0), 2);
      END IF;
    END IF;
  END IF;

  INSERT INTO public.sales (sale_date, payment_method, customer_id, note)
  VALUES (COALESCE(p_sale_date, current_date), p_payment_method,
          CASE WHEN p_payment_method = 'credit' THEN p_customer_id ELSE NULL END, p_note)
  RETURNING id INTO v_sale_id;

  FOR v_item IN SELECT * FROM jsonb_array_elements(p_items) LOOP
    v_pid := NULLIF(v_item->>'product_id', '')::uuid;
    v_qty := (v_item->>'quantity')::numeric;
    INSERT INTO public.sale_items (sale_id, item_name, quantity, unit_price, unit_cost, product_id, unit)
    VALUES (v_sale_id, v_item->>'item_name', v_qty, (v_item->>'unit_price')::numeric,
            COALESCE((v_item->>'unit_cost')::numeric, 0), v_pid, NULLIF(v_item->>'unit', ''));
    IF v_pid IS NOT NULL THEN
      INSERT INTO public.stock_movements (product_id, kind, quantity, sale_id, moved_on)
      VALUES (v_pid, 'sale', -v_qty, v_sale_id, COALESCE(p_sale_date, current_date));
    END IF;
  END LOOP;
  RETURN v_sale_id;
END;
$function$;