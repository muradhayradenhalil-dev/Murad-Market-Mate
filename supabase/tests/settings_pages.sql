-- Settings pages: phone format, record credit and export switches, audit log of managed changes, unmatched payment messages. Always rolls back.
DO $$
DECLARE owner uuid := gen_random_uuid(); staff uuid := gen_random_uuid(); cid uuid; pid uuid; sid uuid; acc uuid; m uuid; pay uuid; n int; j jsonb; msg text := '';
  line jsonb;
BEGIN
  PERFORM set_config('request.jwt.claims', json_build_object('sub', owner, 'role', 'authenticated')::text, true);
  SET LOCAL ROLE authenticated;
  INSERT INTO public.shop_profile(owner_id, store_name) VALUES (owner, 'Before');
  INSERT INTO public.customers(name, phone, credit_limit) VALUES ('Settings check', '0912 345 678', 5000) RETURNING id INTO cid;
  IF (SELECT phone FROM public.customers WHERE id = cid) <> '+251912345678' THEN msg := msg || ' phone'; END IF;
  INSERT INTO public.products(name, unit, unit_price, unit_cost) VALUES ('Settings item', 'kg', 100, 60) RETURNING id INTO pid;
  INSERT INTO public.stock_movements(product_id, kind, quantity) VALUES (pid, 'in', 20);
  line := jsonb_build_array(jsonb_build_object('item_name', 'Settings item', 'product_id', pid, 'quantity', 1, 'unit_price', 100, 'unit_cost', 60));
  -- Audit: old and new values of what the owner changed.
  UPDATE public.customers SET credit_limit = 700 WHERE id = cid;
  UPDATE public.products SET unit_price = 110 WHERE id = pid;
  UPDATE public.shop_profile SET store_name = 'After', payment_methods = ARRAY['cash','credit'] WHERE owner_id = owner;
  INSERT INTO public.money_accounts(name, kind, opening_balance) VALUES ('123', 'bank', 0) RETURNING id INTO acc;
  UPDATE public.money_accounts SET nickname = 'CBE' WHERE id = acc;
  SELECT old_row->'changes'->'credit_limit' INTO j FROM public.record_history WHERE record_type = 'customer' AND record_id = cid; IF j IS DISTINCT FROM '[5000.00, 700.00]'::jsonb AND j IS DISTINCT FROM '[5000, 700]'::jsonb THEN msg := msg || ' audit-customer:' || coalesce(j::text, 'none'); END IF;
  SELECT count(*) INTO n FROM public.record_history WHERE record_type IN ('product','settings','account') AND action = 'edited'; IF n <> 3 THEN msg := msg || ' audit-count:' || n; END IF;
  BEGIN UPDATE public.shop_profile SET payment_methods = ARRAY['credit'] WHERE owner_id = owner; msg := msg || ' only-credit'; EXCEPTION WHEN check_violation THEN NULL; END;
  -- Unmatched messages
  INSERT INTO public.payment_sms(method, amount, reference, received_on) VALUES ('bank', 50, 'UNMATCHED1', current_date) RETURNING id INTO m;
  pay := public.record_debt_payment(cid, 50, 'bank', current_date, NULL, NULL, '[]');
  BEGIN UPDATE public.payment_sms SET amount = 60 WHERE id = m; msg := msg || ' sms-edit'; EXCEPTION WHEN insufficient_privilege THEN NULL; END;
  UPDATE public.payment_sms SET debt_payment_id = pay WHERE id = m; GET DIAGNOSTICS n = ROW_COUNT; IF n <> 1 THEN msg := msg || ' match-later'; END IF;
  UPDATE public.payment_sms SET debt_payment_id = NULL WHERE id = m; GET DIAGNOSTICS n = ROW_COUNT; IF n <> 0 THEN msg := msg || ' rematch'; END IF;
  DELETE FROM public.debt_payments WHERE id = pay; SELECT count(*) INTO n FROM public.payment_sms WHERE id = m AND debt_payment_id IS NULL; IF n <> 1 THEN msg := msg || ' back-to-unmatched'; END IF;
  -- Staff switches
  INSERT INTO public.shop_members(owner_id, email, role) VALUES (owner, 's@test.invalid', 'cashier');
  INSERT INTO public.shop_role_permissions(owner_id, role, see_profit, see_credit, edit_stock, delete_records, record_credit, export_data) VALUES (owner, 'cashier', false, true, false, true, false, false);
  RESET ROLE; UPDATE public.shop_members SET member_id = staff WHERE owner_id = owner; SET LOCAL ROLE authenticated;
  PERFORM set_config('request.jwt.claims', json_build_object('sub', staff, 'role', 'authenticated')::text, true);
  IF public.shop_can('record_credit') OR public.shop_can('export') OR NOT public.shop_can('credit') THEN msg := msg || ' switches'; END IF;
  BEGIN PERFORM public.save_sale(NULL, gen_random_uuid(), current_date, 'credit', cid, NULL, line, NULL); msg := msg || ' credit-saved'; EXCEPTION WHEN insufficient_privilege THEN NULL; END;
  BEGIN PERFORM public.set_customer_credit_balance(cid, 300); msg := msg || ' balance-raised'; EXCEPTION WHEN insufficient_privilege THEN NULL; END;
  sid := public.save_sale(NULL, gen_random_uuid(), current_date, 'cash', NULL, NULL, line, NULL);
  BEGIN PERFORM public.save_sale(sid, gen_random_uuid(), current_date, 'credit', cid, NULL, line, NULL); msg := msg || ' cash-to-credit'; EXCEPTION WHEN insufficient_privilege THEN NULL; END;
  PERFORM public.record_debt_payment(cid, 10, 'cash', current_date, NULL, NULL, '[]');
  SELECT count(*) INTO n FROM public.record_history WHERE record_type IN ('product','settings','account','staff','permissions'); IF n <> 0 THEN msg := msg || ' staff-sees-owner-log'; END IF;
  RESET ROLE; UPDATE public.shop_role_permissions SET record_credit = true WHERE owner_id = owner; SET LOCAL ROLE authenticated;
  PERFORM public.save_sale(NULL, gen_random_uuid(), current_date, 'credit', cid, NULL, line, NULL);
  IF msg <> '' THEN RAISE EXCEPTION 'TEST FAIL:%', msg; END IF;
  RAISE EXCEPTION 'TEST PASSED: phone format, credit switch enforced, changes logged, unmatched messages matched later';
END $$;
