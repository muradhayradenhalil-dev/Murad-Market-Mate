-- Payment SMS matching and best-seller list: used once, amount and type checked, roles limited, cost hidden. Always rolls back.
DO $$
DECLARE owner uuid := gen_random_uuid(); staff uuid := gen_random_uuid(); cid uuid; pid uuid; p2 uuid; sid uuid; pay uuid; m uuid; n int; r text; c numeric; msg text := '';
BEGIN
  PERFORM set_config('request.jwt.claims', json_build_object('sub', owner, 'role', 'authenticated')::text, true);
  SET LOCAL ROLE authenticated;
  INSERT INTO public.customers(name, credit_limit) VALUES ('Sms check', 5000) RETURNING id INTO cid;
  INSERT INTO public.products(name, unit, unit_price, unit_cost) VALUES ('Zz best', 'kg', 100, 60) RETURNING id INTO pid;
  INSERT INTO public.products(name, unit, unit_price, unit_cost) VALUES ('Aa slow', 'kg', 100, 60) RETURNING id INTO p2;
  INSERT INTO public.stock_movements(product_id, kind, quantity) VALUES (pid, 'in', 10);
  sid := public.save_sale(NULL, gen_random_uuid(), current_date, 'telebirr', NULL, NULL, jsonb_build_array(jsonb_build_object('item_name', 'Zz best', 'product_id', pid, 'quantity', 5, 'unit_price', 100, 'unit_cost', 60)), NULL);
  IF (SELECT id FROM public.sale_products ORDER BY sold_count DESC, name LIMIT 1) <> pid THEN msg := msg || ' order'; END IF;
  pay := public.record_debt_payment(cid, 500, 'bank', current_date, NULL, NULL, '[]');
  BEGIN INSERT INTO public.payment_sms(method, amount, reference, received_on, sale_id) VALUES ('telebirr', 499, 'ABC1234567', current_date, sid); msg := msg || ' wrong-amount'; EXCEPTION WHEN raise_exception THEN NULL; END;
  BEGIN INSERT INTO public.payment_sms(method, amount, reference, received_on, sale_id) VALUES ('bank', 500, 'ABC1234567', current_date, sid); msg := msg || ' wrong-method'; EXCEPTION WHEN raise_exception THEN NULL; END;
  INSERT INTO public.payment_sms(method, amount, reference, received_on, sale_id) VALUES ('telebirr', 500, 'ABC1234567', current_date, sid) RETURNING id INTO m;
  BEGIN INSERT INTO public.payment_sms(method, amount, reference, received_on, debt_payment_id) VALUES ('bank', 500, 'ABC1234567', current_date, pay); msg := msg || ' sms-reused'; EXCEPTION WHEN unique_violation THEN NULL; END;
  BEGIN INSERT INTO public.payment_sms(method, amount, reference, received_on, sale_id) VALUES ('telebirr', 500, 'ABC7654321', current_date, sid); msg := msg || ' sale-twice'; EXCEPTION WHEN unique_violation THEN NULL; END;
  INSERT INTO public.shop_members(owner_id, email, role) VALUES (owner, 's@test.invalid', 'manager');
  RESET ROLE; UPDATE public.shop_members SET member_id = staff WHERE owner_id = owner;
  FOREACH r IN ARRAY ARRAY['manager', 'cashier', 'stock', 'viewer'] LOOP
    RESET ROLE; UPDATE public.shop_members SET role = r WHERE owner_id = owner;
    PERFORM set_config('request.jwt.claims', json_build_object('sub', staff, 'role', 'authenticated')::text, true); SET LOCAL ROLE authenticated;
    SELECT count(*) INTO n FROM public.payment_sms; IF n <> (CASE WHEN r IN ('manager', 'viewer') THEN 1 ELSE 0 END) THEN msg := msg || ' read-' || r; END IF;
    BEGIN INSERT INTO public.payment_sms(method, amount, reference, received_on, debt_payment_id) VALUES ('bank', 500, 'REF' || upper(r) || '1', current_date, pay); IF r <> 'manager' THEN msg := msg || ' write-' || r; ELSE DELETE FROM public.payment_sms WHERE debt_payment_id = pay; END IF; EXCEPTION WHEN insufficient_privilege THEN IF r = 'manager' THEN msg := msg || ' manager-blocked'; END IF; END;
    IF r = 'cashier' THEN SELECT max(unit_cost), count(*) INTO c, n FROM public.sale_products; IF c <> 0 OR n <> 2 THEN msg := msg || ' cashier-products'; END IF; END IF;
  END LOOP;
  PERFORM set_config('request.jwt.claims', json_build_object('sub', gen_random_uuid(), 'role', 'authenticated')::text, true);
  SELECT (SELECT count(*) FROM public.payment_sms) + (SELECT count(*) FROM public.sale_products) INTO n; IF n <> 0 THEN msg := msg || ' other-shop'; END IF;
  BEGIN INSERT INTO public.payment_sms(method, amount, reference, received_on, sale_id) VALUES ('telebirr', 500, 'OTHER12345', current_date, sid); msg := msg || ' foreign-sale'; EXCEPTION WHEN raise_exception THEN NULL; END;
  PERFORM set_config('request.jwt.claims', json_build_object('sub', owner, 'role', 'authenticated')::text, true);
  -- Deleting the sale sends its message back to the Unmatched list.
  DELETE FROM public.sales WHERE id = sid; SELECT count(*) INTO n FROM public.payment_sms WHERE id = m AND sale_id IS NULL; IF n <> 1 THEN msg := msg || ' not-unmatched'; END IF;
  IF msg <> '' THEN RAISE EXCEPTION 'TEST FAIL:%', msg; END IF;
  RAISE EXCEPTION 'TEST PASSED: sms used once, amount and type checked, roles limited, best sellers first, cost hidden';
END $$;
