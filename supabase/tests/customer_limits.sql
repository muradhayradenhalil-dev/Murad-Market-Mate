-- An employee cannot raise a credit limit, correct a balance, rewrite item times or read purchase costs; a manager can set limits. Always rolls back.
DO $$
DECLARE o uuid := gen_random_uuid(); c uuid := gen_random_uuid(); m uuid := gen_random_uuid(); cid uuid; nid uuid; pid uuid; sid uuid; n int; x numeric; msg text := '';
BEGIN
  PERFORM set_config('request.jwt.claims', json_build_object('sub', o, 'role', 'authenticated')::text, true);
  SET LOCAL ROLE authenticated;
  INSERT INTO public.shop_profile(owner_id, default_credit_limit) VALUES (o, 700);
  INSERT INTO public.customers(name, credit_limit) VALUES ('Limit check', 100) RETURNING id INTO cid;
  INSERT INTO public.products(name, unit, unit_price, unit_cost) VALUES ('Limit item', 'piece', 10, 6) RETURNING id INTO pid;
  INSERT INTO public.stock_movements(product_id, kind, quantity, unit_cost) VALUES (pid, 'in', 20, 6);
  RESET ROLE;
  INSERT INTO public.user_roles(user_id, shop_owner_id, role) VALUES (c, o, 'cashier'), (m, o, 'manager');
  SET LOCAL ROLE authenticated;
  PERFORM set_config('request.jwt.claims', json_build_object('sub', c, 'role', 'authenticated')::text, true);
  BEGIN UPDATE public.customers SET credit_limit = 99999 WHERE id = cid; msg := msg || ' limit-raised'; EXCEPTION WHEN raise_exception THEN NULL; END;
  BEGIN UPDATE public.customers SET credit_limit = 0 WHERE id = cid; msg := msg || ' limit-removed'; EXCEPTION WHEN raise_exception THEN NULL; END;
  BEGIN PERFORM public.set_customer_credit_balance(cid, 5); msg := msg || ' balance-corrected'; EXCEPTION WHEN raise_exception THEN NULL; END;
  UPDATE public.customers SET phone = '0912345678' WHERE id = cid;
  INSERT INTO public.customers(name, credit_limit) VALUES ('New', 999999) RETURNING id, credit_limit INTO nid, x; IF x <> 700 THEN msg := msg || ' new-limit:' || x; END IF;
  sid := public.save_sale(NULL, gen_random_uuid(), '2026-12-30', 'credit', cid, NULL, jsonb_build_array(jsonb_build_object('item_name', 'Limit item', 'product_id', pid, 'quantity', 5, 'unit_price', 10, 'unit_cost', 0)), NULL);
  PERFORM public.record_debt_payment(cid, 20, 'cash', '2026-12-30', NULL, NULL);
  BEGIN UPDATE public.sale_items SET created_at = '2020-01-01' WHERE sale_id = sid; msg := msg || ' item-time'; EXCEPTION WHEN raise_exception THEN NULL; END;
  SELECT count(*) INTO n FROM public.stock_movements; IF n <> 0 THEN msg := msg || ' costs'; END IF;
  PERFORM set_config('request.jwt.claims', json_build_object('sub', m, 'role', 'authenticated')::text, true);
  UPDATE public.customers SET credit_limit = 500 WHERE id = cid; SELECT credit_limit INTO x FROM public.customers WHERE id = cid; IF x <> 500 THEN msg := msg || ' manager-limit'; END IF;
  IF msg <> '' THEN RAISE EXCEPTION 'TEST FAIL:%', msg; END IF;
  RAISE EXCEPTION 'TEST PASSED';
END $$;
