-- An employee's payment frees no credit room until the owner confirms it, and the employee cannot confirm it. Always rolls back.
DO $$
DECLARE o uuid := gen_random_uuid(); c uuid := gen_random_uuid(); cust uuid; pay uuid; own uuid; sid uuid; msg text := ''; today date := (now() AT TIME ZONE 'Africa/Addis_Ababa')::date;
  pid uuid; item jsonb; small jsonb;
BEGIN
  INSERT INTO public.user_roles(user_id, shop_owner_id, role) VALUES (c, o, 'cashier');
  PERFORM set_config('request.jwt.claims', json_build_object('sub', o, 'role', 'authenticated')::text, true); SET LOCAL ROLE authenticated;
  INSERT INTO public.products(name, unit, unit_price, unit_cost) VALUES ('x', 'kg', 1, 0) RETURNING id INTO pid;
  item := jsonb_build_array(jsonb_build_object('item_name', 'x', 'product_id', pid, 'quantity', 1, 'unit_price', 100, 'unit_cost', 0)); small := jsonb_set(item, '{0,unit_price}', '50');
  INSERT INTO public.customers(name, credit_limit) VALUES ('Check', 100) RETURNING id INTO cust;
  sid := public.save_sale(NULL, gen_random_uuid(), today, 'credit', cust, NULL, item, NULL);
  PERFORM set_config('request.jwt.claims', json_build_object('sub', c, 'role', 'authenticated')::text, true);
  pay := public.record_debt_payment(cust, 60, 'cash', today, NULL, NULL, '[]');
  IF NOT (SELECT needs_check FROM public.debt_payments WHERE id = pay) THEN msg := msg || ' not-marked'; END IF;
  INSERT INTO public.debt_payments(customer_id, amount, paid_on, needs_check) VALUES (cust, 1, today, false) RETURNING id INTO own;
  IF NOT (SELECT needs_check FROM public.debt_payments WHERE id = own) THEN msg := msg || ' forged-insert'; END IF;
  UPDATE public.debt_payments SET needs_check = false WHERE id = pay;
  IF NOT (SELECT needs_check FROM public.debt_payments WHERE id = pay) THEN msg := msg || ' self-confirm'; END IF;
  BEGIN PERFORM public.save_sale(NULL, gen_random_uuid(), today, 'credit', cust, NULL, small, NULL); msg := msg || ' credit-freed'; EXCEPTION WHEN raise_exception THEN IF SQLERRM NOT LIKE 'Credit limit exceeded%' THEN RAISE; END IF; END;
  BEGIN PERFORM public.update_credit_debt_item((SELECT id FROM public.sale_items WHERE sale_id = sid), 'x', 150); msg := msg || ' item-raised'; EXCEPTION WHEN raise_exception THEN IF SQLERRM NOT LIKE 'Credit limit exceeded%' THEN RAISE; END IF; END;
  -- The owner confirms.
  PERFORM set_config('request.jwt.claims', json_build_object('sub', o, 'role', 'authenticated')::text, true);
  UPDATE public.debt_payments SET needs_check = false WHERE id = pay;
  IF (SELECT needs_check FROM public.debt_payments WHERE id = pay) THEN msg := msg || ' owner-confirm'; END IF;
  IF NOT EXISTS (SELECT 1 FROM public.record_history WHERE record_id = pay AND changed_by = o AND old_row->>'checked' = 'true') THEN msg := msg || ' audit'; END IF;
  -- The same employee: confirmed money frees credit; raising the amount sends it back for checking.
  PERFORM set_config('request.jwt.claims', json_build_object('sub', c, 'role', 'authenticated')::text, true);
  PERFORM public.save_sale(NULL, gen_random_uuid(), today, 'credit', cust, NULL, small, NULL);
  UPDATE public.debt_payments SET amount = 90 WHERE id = pay;
  IF NOT (SELECT needs_check FROM public.debt_payments WHERE id = pay) THEN msg := msg || ' raised'; END IF;
  PERFORM set_config('request.jwt.claims', json_build_object('sub', o, 'role', 'authenticated')::text, true);
  own := public.record_debt_payment(cust, 5, 'cash', today, NULL, NULL, '[]');
  IF (SELECT needs_check FROM public.debt_payments WHERE id = own) THEN msg := msg || ' owner-marked'; END IF;
  RAISE EXCEPTION 'RESULT: %', coalesce(nullif(msg, ''), 'TEST PASSED');
END $$;
