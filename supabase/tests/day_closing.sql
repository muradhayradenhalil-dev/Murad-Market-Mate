-- End-of-day closing: drawer math, one active closing, locked entries, owner-only reopening, audit, cashier sees totals only. Always rolls back.
DO $$
DECLARE o uuid := gen_random_uuid(); staff uuid := gen_random_uuid(); other uuid := gen_random_uuid(); d date := (now() AT TIME ZONE 'Africa/Addis_Ababa')::date; cid uuid; sid uuid; eid uuid; eold uuid; bank uuid; box uuid; cust uuid; c record; s jsonb; n int; r text; q text; msg text := '';
  item jsonb; pid uuid;
BEGIN
  PERFORM set_config('request.jwt.claims', json_build_object('sub', o, 'role', 'authenticated')::text, true);
  SET LOCAL ROLE authenticated;
  INSERT INTO public.money_accounts(name, kind, opening_balance) VALUES ('B', 'bank', 0) RETURNING id INTO bank;
  INSERT INTO public.money_accounts(name, kind, opening_balance) VALUES ('Box', 'cash', 0) RETURNING id INTO box;
  INSERT INTO public.customers(name) VALUES ('C') RETURNING id INTO cust;
  INSERT INTO public.products(name, unit, unit_price, unit_cost, stock) VALUES ('x', 'kg', 1, 0, 0) RETURNING id INTO pid;
  INSERT INTO public.stock_movements(product_id, kind, quantity, moved_on) VALUES (pid, 'in', 99, d);
  item := jsonb_build_array(jsonb_build_object('item_name', 'x', 'product_id', pid, 'quantity', 3, 'unit_price', 100.1, 'unit_cost', 0));
  sid := public.save_sale(NULL, gen_random_uuid(), d, 'cash', NULL, NULL, item);
  PERFORM public.save_sale(NULL, gen_random_uuid(), d, 'telebirr', NULL, NULL, jsonb_set(jsonb_set(item, '{0,quantity}', '1'), '{0,unit_price}', '500'));
  PERFORM public.save_sale(NULL, gen_random_uuid(), d, 'credit', cust, NULL, jsonb_set(jsonb_set(item, '{0,quantity}', '1'), '{0,unit_price}', '900'));
  PERFORM public.record_debt_payment(cust, 200, 'cash', d, NULL, NULL);
  PERFORM public.record_debt_payment(cust, 70, 'bank', d, NULL, bank);
  INSERT INTO public.expenses(expense_date, category, amount, method) VALUES (d, 'rent', 50.25, 'cash') RETURNING id INTO eid;
  INSERT INTO public.expenses(expense_date, category, amount, method, account_id) VALUES (d, 'rent', 667, 'cash', bank), (d, 'rent', 5, 'cash', box);
  INSERT INTO public.expenses(expense_date, category, amount, method) VALUES (d - 3, 'rent', 7, 'cash') RETURNING id INTO eold;
  INSERT INTO public.account_transfers(from_account_id, to_account_id, amount, transfer_date) VALUES (bank, box, 40, d);
  INSERT INTO public.account_transactions(account_id, direction, amount, txn_date) VALUES (box, 'out', 15, d), (bank, 'in', 1000, d);
  s := public.day_closing_state(d);
  IF (s->>'cash_in')::numeric <> 540.30 OR (s->>'cash_out')::numeric <> 70.25 OR (s#>>'{sales,telebirr}')::numeric <> 500 OR (s#>>'{sales,credit}')::numeric <> 900 OR (s#>>'{payments,bank}')::numeric <> 70 OR (s#>>'{out,expenses}')::numeric <> 55.25 OR s->>'opening' IS NOT NULL THEN msg := msg || ' totals:' || s::text; END IF;
  BEGIN PERFORM public.close_day(d, 100, 400, 0, NULL, 1, 70.25); msg := msg || ' stale-close'; EXCEPTION WHEN OTHERS THEN IF SQLERRM <> 'closing_changed' THEN msg := msg || SQLERRM; END IF; END;
  BEGIN PERFORM public.close_day(d + 2, 0, 0, 0, NULL, 0, 0); msg := msg || ' future'; EXCEPTION WHEN invalid_parameter_value THEN NULL; END;
  BEGIN PERFORM public.close_day(d, 100, -1, 0, NULL, 540.30, 70.25); msg := msg || ' negative'; EXCEPTION WHEN check_violation THEN NULL; END;
  BEGIN PERFORM public.close_day(d, 100, 5, 6, NULL, 540.30, 70.25); msg := msg || ' took-too-much'; EXCEPTION WHEN check_violation THEN NULL; END;
  BEGIN INSERT INTO public.day_closings(closing_date, opening_cash, cash_in, cash_out, counted_cash) VALUES (d, 0, 0, 0, 0); msg := msg || ' direct-insert'; EXCEPTION WHEN insufficient_privilege THEN NULL; END;
  -- Day before, then a gap of one open day.
  PERFORM public.close_day(d - 2, 50, 50, 10, NULL, 0, 0);
  INSERT INTO public.expenses(expense_date, category, amount, method) VALUES (d - 1, 'rent', 15, 'cash');
  s := public.day_closing_state(d); IF (s->>'opening')::numeric <> 25 OR NOT (s->>'gap')::boolean THEN msg := msg || ' opening:' || (s->>'opening'); END IF;

  INSERT INTO public.shop_members(owner_id, email, role) VALUES (o, 's@test.invalid', 'manager');
  RESET ROLE; UPDATE public.shop_members SET member_id = staff WHERE owner_id = o;
  FOREACH r IN ARRAY ARRAY['viewer', 'stock', 'cashier'] LOOP
    RESET ROLE; UPDATE public.shop_members SET role = r WHERE owner_id = o;
    PERFORM set_config('request.jwt.claims', json_build_object('sub', staff, 'role', 'authenticated')::text, true);
    SET LOCAL ROLE authenticated;
    SELECT count(*) INTO n FROM public.day_closings; IF n <> 0 THEN msg := msg || ' read-' || r || n; END IF;
    BEGIN PERFORM public.day_closing_state(d); IF r <> 'cashier' THEN msg := msg || ' state-' || r; END IF; EXCEPTION WHEN insufficient_privilege THEN IF r = 'cashier' THEN msg := msg || ' cashier-blocked'; END IF; END;
  END LOOP;
  BEGIN PERFORM public.day_closing_state(d - 2); msg := msg || ' cashier-old-days'; EXCEPTION WHEN insufficient_privilege THEN NULL; END;
  BEGIN PERFORM public.day_cash_totals(o, d - 30, d); msg := msg || ' raw-totals'; EXCEPTION WHEN insufficient_privilege THEN NULL; END;
  SELECT count(*) INTO n FROM public.expenses; IF n <> 0 THEN msg := msg || ' cashier-expenses'; END IF;
  BEGIN PERFORM public.close_day(d, 0, 0, 0, NULL, 540.30, 70.25); msg := msg || ' cashier-opening'; EXCEPTION WHEN OTHERS THEN IF SQLERRM <> 'closing_changed' THEN msg := msg || SQLERRM; END IF; END;
  cid := public.close_day(d, 25, 480, 300, ' short ', 540.30, 70.25);
  SELECT * INTO c FROM public.day_closings WHERE id = cid;
  IF (c.expected_cash, c.difference, c.left_cash, c.note) IS DISTINCT FROM (495.05::numeric, (-15.05)::numeric, 180::numeric, 'short') OR c.closed_by <> staff OR c.user_id <> o OR c.closed_by_name IS NULL THEN msg := msg || ' figures:' || c::text; END IF;
  BEGIN PERFORM public.save_sale(NULL, gen_random_uuid(), d, 'cash', NULL, NULL, item); msg := msg || ' cashier-late-sale'; EXCEPTION WHEN OTHERS THEN IF SQLERRM NOT LIKE 'This day is closed%' THEN msg := msg || SQLERRM; END IF; END;
  UPDATE public.day_closings SET reopened_at = now() WHERE id = cid; GET DIAGNOSTICS n = ROW_COUNT; IF n <> 0 THEN msg := msg || ' cashier-reopen'; END IF;
  RESET ROLE; UPDATE public.shop_members SET role = 'manager' WHERE owner_id = o; SET LOCAL ROLE authenticated;
  UPDATE public.day_closings SET reopened_at = now() WHERE id = cid; GET DIAGNOSTICS n = ROW_COUNT; IF n <> 0 THEN msg := msg || ' manager-reopen'; END IF;

  -- Locked for the owner too, for every kind of entry.
  PERFORM set_config('request.jwt.claims', json_build_object('sub', o, 'role', 'authenticated')::text, true);
  FOREACH q IN ARRAY ARRAY[
    format('SELECT public.save_sale(%L, NULL, %L, ''cash'', NULL, NULL, %L)', sid, d - 1, item),
    format('SELECT public.save_sale(%L, NULL, %L, ''cash'', NULL, NULL, %L)', sid, d, jsonb_set(item, '{0,quantity}', '1')),
    format('DELETE FROM public.sales WHERE id = %L', sid),
    format('SELECT public.record_debt_payment(%L, 1, ''cash'', %L, NULL, NULL)', cust, d),
    'DELETE FROM public.debt_payments',
    format('INSERT INTO public.expenses(expense_date, category, amount, method) VALUES (%L, ''rent'', 1, ''cash'')', d),
    format('UPDATE public.expenses SET amount = 1 WHERE id = %L', eid),
    format('UPDATE public.expenses SET expense_date = %L WHERE id = %L', d, eold),
    format('DELETE FROM public.expenses WHERE id = %L', eid),
    'DELETE FROM public.account_transfers',
    format('INSERT INTO public.account_transactions(account_id, direction, amount, txn_date) VALUES (%L, ''in'', 1, %L)', box, d),
    format('INSERT INTO public.personal_loans(borrower_name, amount, lent_on) VALUES (''L'', 1, %L)', d)] LOOP
    BEGIN EXECUTE q; msg := msg || ' unlocked:' || q; EXCEPTION WHEN OTHERS THEN IF SQLERRM NOT LIKE 'This day is closed%' THEN msg := msg || ' [' || q || ': ' || SQLERRM || ']'; END IF; END;
  END LOOP;
  INSERT INTO public.expenses(expense_date, category, amount, method) VALUES (d - 1, 'rent', 1, 'cash');
  BEGIN PERFORM public.close_day(d, 25, 1, 0, NULL, 540.30, 70.25); msg := msg || ' second-closing'; EXCEPTION WHEN unique_violation THEN NULL; END;
  BEGIN UPDATE public.day_closings SET counted_cash = 1 WHERE id = cid; msg := msg || ' silent-edit'; EXCEPTION WHEN insufficient_privilege THEN NULL; END;
  BEGIN DELETE FROM public.day_closings WHERE id = cid; msg := msg || ' silent-delete'; EXCEPTION WHEN insufficient_privilege THEN NULL; END;
  UPDATE public.day_closings SET reopened_at = now() WHERE id = cid;
  DELETE FROM public.expenses WHERE id = eid;
  SELECT count(*) INTO n FROM public.record_history WHERE record_id = cid AND ((action = 'created' AND changed_by = staff) OR (action = 'reopened' AND changed_by = o)); IF n <> 2 THEN msg := msg || ' audit' || n; END IF;
  PERFORM public.close_day(d, 24, 485.30, 0, NULL, 540.30, 20);
  SELECT count(*) INTO n FROM public.day_closings WHERE closing_date = d; IF n <> 2 THEN msg := msg || ' history'; END IF;
  PERFORM set_config('request.jwt.claims', json_build_object('sub', other, 'role', 'authenticated')::text, true);
  SELECT count(*) INTO n FROM public.day_closings; IF n <> 0 THEN msg := msg || ' other-shop'; END IF;
  IF msg <> '' THEN RAISE EXCEPTION 'TEST FAIL:%', msg; END IF;
  RAISE EXCEPTION 'TEST PASSED: totals, lock, owner-only reopening, audit, roles limited';
END $$;
