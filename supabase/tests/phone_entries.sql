-- save_entry: one record per request id, original time, late mark in the audit log, caller's own rights, no forged marks. Always rolls back.
DO $$
DECLARE o uuid := gen_random_uuid(); c uuid := gen_random_uuid(); cust uuid := gen_random_uuid(); pid uuid; r1 uuid := gen_random_uuid(); r3 uuid := gen_random_uuid(); a uuid; b uuid; n int; x record; msg text := ''; made timestamptz := now() - interval '2 days'; d jsonb;
BEGIN
  INSERT INTO public.user_roles(user_id, shop_owner_id, role) VALUES (c, o, 'cashier');
  PERFORM set_config('request.jwt.claims', json_build_object('sub', o, 'role', 'authenticated')::text, true); SET LOCAL ROLE authenticated;
  INSERT INTO public.products(name, unit, unit_price, unit_cost, stock) VALUES ('x', 'kg', 1, 0, 0) RETURNING id INTO pid;
  PERFORM set_config('request.jwt.claims', json_build_object('sub', c, 'role', 'authenticated')::text, true);
  d := jsonb_build_object('sale_date', made::date, 'payment_method', 'credit', 'customer_id', cust, 'new_customer', jsonb_build_object('id', cust, 'name', 'New one'), 'items', jsonb_build_array(jsonb_build_object('item_name', 'x', 'product_id', pid, 'quantity', 3, 'unit_price', 100, 'unit_cost', 0)));
  a := public.save_entry('sale', r1, d, made, true); b := public.save_entry('sale', r1, d, made, true);
  SELECT * INTO x FROM public.sales WHERE id = a;
  IF a <> b OR x.created_at <> made OR NOT x.late_entry OR x.synced_at IS NULL OR x.recorded_by <> c THEN msg := msg || ' sale'; END IF;
  -- An employee sees no account list: a bank sale without an account must still save.
  a := public.save_entry('sale', gen_random_uuid(), d || '{"payment_method":"telebirr","account_id":"","customer_id":"","new_customer":null}', made, true);
  SELECT * INTO x FROM public.sales WHERE id = a; IF x.account_id IS NOT NULL OR x.payment_method <> 'telebirr' THEN msg := msg || ' no-account'; END IF;
  BEGIN PERFORM public.save_entry('expense', r3, '{"expense_date":"2026-12-28","category":"rent","amount":5,"method":"cash"}'); msg := msg || ' cashier-expense'; EXCEPTION WHEN insufficient_privilege THEN NULL; END;
  PERFORM set_config('request.jwt.claims', json_build_object('sub', o, 'role', 'authenticated')::text, true);
  INSERT INTO public.expenses(expense_date, category, amount, method, synced_at) VALUES ('2026-12-28', 'rent', 1, 'cash', now()) RETURNING * INTO x; IF x.synced_at IS NOT NULL THEN msg := msg || ' forged'; END IF;
  SET CONSTRAINTS ALL IMMEDIATE;
  SELECT count(*) INTO n FROM public.record_history WHERE record_type = 'sale' AND action = 'created' AND old_row->>'late_entry' = 'true'; IF n <> 2 THEN msg := msg || ' audit'; END IF;
  RAISE EXCEPTION 'RESULT: %', coalesce(nullif(msg, ''), 'TEST PASSED');
END $$;
