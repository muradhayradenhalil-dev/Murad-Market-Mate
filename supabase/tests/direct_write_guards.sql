-- Sales cannot be written around the checked save; audit fields and opening balances are protected. Always rolls back.
DO $$
DECLARE owner uuid := gen_random_uuid(); cashier uuid := gen_random_uuid(); manager uuid := gen_random_uuid(); stock uuid := gen_random_uuid();
  cid uuid; pid uuid; acc uuid; sid uuid; iid uuid; sup uuid; pay uuid; prom uuid; msg text := ''; d date;
BEGIN
  PERFORM set_config('request.jwt.claims', json_build_object('sub', owner, 'role', 'authenticated')::text, true);
  SET LOCAL ROLE authenticated;
  INSERT INTO public.customers(name, credit_limit) VALUES ('Guard check', 300) RETURNING id INTO cid;
  INSERT INTO public.products(name, unit, unit_price, unit_cost) VALUES ('Guard check item', 'piece', 100, 60) RETURNING id INTO pid;
  INSERT INTO public.stock_movements(product_id, kind, quantity, unit_cost) VALUES (pid, 'in', 50, 60);
  INSERT INTO public.money_accounts(name, kind, opening_balance) VALUES ('Guard bank', 'bank', 500) RETURNING id INTO acc;
  INSERT INTO public.suppliers(name) VALUES ('Guard supplier') RETURNING id INTO sup;
  INSERT INTO public.shop_members(owner_id, email, role) VALUES (owner, 'c@test.invalid', 'cashier'), (owner, 'm@test.invalid', 'manager'), (owner, 's@test.invalid', 'stock');
  RESET ROLE;
  UPDATE public.shop_members SET member_id = CASE role WHEN 'cashier' THEN cashier WHEN 'manager' THEN manager ELSE stock END WHERE owner_id = owner;
  SET LOCAL ROLE authenticated;

  -- Cashier: the checked save works within the limit and refuses beyond it; direct writes are refused.
  PERFORM set_config('request.jwt.claims', json_build_object('sub', cashier, 'role', 'authenticated')::text, true);
  sid := public.create_sale('2026-12-27', 'credit', cid, NULL, jsonb_build_array(jsonb_build_object('item_name', 'Guard check item', 'product_id', pid, 'quantity', 2, 'unit_price', 100, 'unit_cost', 0)));
  SELECT id INTO iid FROM public.sale_items_read WHERE sale_id = sid;
  BEGIN PERFORM public.create_sale('2026-12-27', 'credit', cid, NULL, jsonb_build_array(jsonb_build_object('item_name', 'Guard check item', 'product_id', pid, 'quantity', 2, 'unit_price', 100, 'unit_cost', 0))); msg := msg || ' limit-not-enforced';
  EXCEPTION WHEN OTHERS THEN IF SQLERRM NOT LIKE 'Credit limit exceeded%' THEN msg := msg || ' limit-error:' || SQLERRM; END IF; END;
  BEGIN INSERT INTO public.sales(sale_date, payment_method, customer_id) VALUES ('2026-12-27', 'credit', cid); msg := msg || ' direct-sale-insert';
  EXCEPTION WHEN OTHERS THEN NULL; END;
  BEGIN INSERT INTO public.sale_items(sale_id, item_name, quantity, unit_price, unit_cost, product_id) VALUES (sid, 'Guard check item', 50, 100, 0, pid); msg := msg || ' direct-item-insert';
  EXCEPTION WHEN OTHERS THEN NULL; END;
  BEGIN UPDATE public.sale_items SET unit_price = 5000, line_total_birr = 10000 WHERE id = iid; msg := msg || ' direct-item-price';
  EXCEPTION WHEN OTHERS THEN NULL; END;
  UPDATE public.sale_items SET item_name_am = 'ሙከራ' WHERE id = iid;
  PERFORM public.update_credit_debt_item(iid, 'Guard check item', 120);
  BEGIN PERFORM public.update_credit_debt_item(iid, 'Guard check item', 900); msg := msg || ' debt-edit-over-limit'; EXCEPTION WHEN OTHERS THEN NULL; END;
  pay := public.record_debt_payment(cid, 50, 'cash', '2026-12-27', NULL, NULL);
  UPDATE public.debt_payments SET recorded_by = owner, recorded_by_name = 'Someone else' WHERE id = pay;
  IF (SELECT recorded_by FROM public.debt_payments WHERE id = pay) IS DISTINCT FROM cashier THEN msg := msg || ' recorder-rewritten'; END IF;
  INSERT INTO public.payment_promises(customer_id, amount, promised_on, made_on) VALUES (cid, 100, '2027-01-05', '2020-01-01') RETURNING id, made_on INTO prom, d;
  IF d < current_date - 1 THEN msg := msg || ' promise-backdated-insert'; END IF;
  UPDATE public.payment_promises SET made_on = '2020-01-01' WHERE id = prom;
  IF (SELECT made_on FROM public.payment_promises WHERE id = prom) <> d THEN msg := msg || ' promise-backdated-update'; END IF;

  -- Manager cannot change an opening balance; stock keeper cannot pay a supplier from an account.
  PERFORM set_config('request.jwt.claims', json_build_object('sub', manager, 'role', 'authenticated')::text, true);
  BEGIN UPDATE public.money_accounts SET opening_balance = 999999 WHERE id = acc; msg := msg || ' manager-opening-balance'; EXCEPTION WHEN OTHERS THEN NULL; END;
  UPDATE public.money_accounts SET name = 'Guard bank 2' WHERE id = acc;
  PERFORM set_config('request.jwt.claims', json_build_object('sub', stock, 'role', 'authenticated')::text, true);
  BEGIN INSERT INTO public.supplier_entries(supplier_id, kind, amount, method, entry_date, account_id) VALUES (sup, 'payment', 400, 'bank', '2026-12-27', acc); msg := msg || ' stock-pays-from-account'; EXCEPTION WHEN OTHERS THEN NULL; END;
  INSERT INTO public.supplier_entries(supplier_id, kind, amount, method, entry_date) VALUES (sup, 'payment', 40, 'cash', '2026-12-27');

  -- Owner still can.
  PERFORM set_config('request.jwt.claims', json_build_object('sub', owner, 'role', 'authenticated')::text, true);
  UPDATE public.money_accounts SET opening_balance = 600 WHERE id = acc;
  INSERT INTO public.supplier_entries(supplier_id, kind, amount, method, entry_date, account_id) VALUES (sup, 'payment', 100, 'bank', '2026-12-27', acc);
  DELETE FROM public.sales WHERE id = sid;

  IF msg <> '' THEN RAISE EXCEPTION 'TEST FAIL:%', msg; END IF;
  RAISE EXCEPTION 'TEST PASSED: sales only through the checked save, audit fields and opening balances protected';
END $$;
