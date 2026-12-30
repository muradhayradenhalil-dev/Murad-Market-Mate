-- Launch checklist: form limits, employee blocked from money/expenses/profit/reports, removed employee loses everything, audit log. Always rolls back.
DO $$
DECLARE o uuid := gen_random_uuid(); c uuid := gen_random_uuid(); cid uuid; pid uuid; sup uuid; acc uuid; eid uuid; mid uuid; n int; q text; msg text := ''; r jsonb;
BEGIN
  PERFORM set_config('request.jwt.claims', json_build_object('sub', o, 'role', 'authenticated')::text, true);
  SET LOCAL ROLE authenticated;
  INSERT INTO public.customers(name) VALUES ('Check') RETURNING id INTO cid;
  INSERT INTO public.products(name, unit, unit_price, unit_cost) VALUES ('Check item', 'piece', 10, 6) RETURNING id INTO pid;
  INSERT INTO public.suppliers(name) VALUES ('Check supplier') RETURNING id INTO sup;
  INSERT INTO public.money_accounts(name, kind) VALUES ('1000', 'bank') RETURNING id INTO acc;
  -- Each of these must be refused.
  FOREACH q IN ARRAY ARRAY[
    $q$INSERT INTO products(name,unit,unit_price,unit_cost) VALUES ('  ','kg',1,1)$q$, $q$INSERT INTO products(name,unit,unit_price,unit_cost) VALUES ('x','kg',-1,1)$q$, $q$INSERT INTO products(name,unit,unit_price,unit_cost) VALUES ('x','kg','NaN',1)$q$, $q$INSERT INTO products(name,unit,unit_price,unit_cost) VALUES ('x','kg',1,2000000000)$q$,
    $q$INSERT INTO customers(name) VALUES ('')$q$, $q$INSERT INTO customers(name,credit_limit) VALUES ('x',-5)$q$, $q$INSERT INTO suppliers(name) VALUES (' ')$q$, $q$INSERT INTO money_accounts(name,kind) VALUES ('','bank')$q$, $q$INSERT INTO equb_groups(name,contribution,frequency,members,start_date) VALUES ('',5,'daily',2,'2026-12-30')$q$,
    $q$INSERT INTO expenses(expense_date,category,amount,method) VALUES ('2026-12-30','other',-1,'cash')$q$, $q$INSERT INTO expenses(expense_date,category,amount,method) VALUES ('2026-12-30','other',0,'cash')$q$, $q$INSERT INTO expenses(expense_date,category,amount,method) VALUES ('2026-12-30','other',9000000000,'cash')$q$,
    $q$INSERT INTO shop_members(owner_id,email,role) VALUES (auth.uid(),'not-an-email','cashier')$q$, $q$INSERT INTO personal_loans(borrower_name,amount,lent_on) VALUES ('x','NaN','2026-12-30')$q$,
    format($q$INSERT INTO stock_movements(product_id,kind,quantity) VALUES (%L,'in',0)$q$, pid), format($q$INSERT INTO stock_movements(product_id,kind,quantity) VALUES (%L,'in',99999999)$q$, pid), format($q$INSERT INTO stock_movements(product_id,kind,quantity,unit_cost) VALUES (%L,'in',1,-3)$q$, pid),
    format($q$INSERT INTO supplier_entries(supplier_id,kind,amount,entry_date) VALUES (%L,'delivery',-3,'2026-12-30')$q$, sup), format($q$INSERT INTO supplier_entries(supplier_id,kind,amount,quantity,product_id,entry_date) VALUES (%L,'delivery',3,0,%L,'2026-12-30')$q$, sup, pid),
    format($q$INSERT INTO account_transactions(account_id,direction,amount,txn_date) VALUES (%L,'in',0,'2026-12-30')$q$, acc), format($q$SELECT record_debt_payment(%L,-5,'cash','2026-12-30',NULL,NULL)$q$, cid), format($q$SELECT record_debt_payment(%L,5000000000,'cash','2026-12-30',NULL,NULL)$q$, cid)] LOOP
    BEGIN EXECUTE q; msg := msg || ' accepted:' || q; EXCEPTION WHEN OTHERS THEN IF SQLSTATE NOT IN ('23514','P0001','22003') THEN msg := msg || ' wrong-error:' || SQLSTATE || ':' || q; END IF; END;
  END LOOP;
  FOREACH r IN ARRAY ARRAY['{"item_name":"x","quantity":0,"unit_price":1}','{"item_name":"x","quantity":-1,"unit_price":1}','{"item_name":"x","quantity":1,"unit_price":-1}','{"item_name":" ","quantity":1,"unit_price":1}','{"item_name":"x","quantity":5000000,"unit_price":1}','{"item_name":"x","quantity":900000,"unit_price":900000}']::jsonb[] LOOP
    BEGIN PERFORM public.save_sale(NULL, gen_random_uuid(), '2026-12-30', 'cash', NULL, NULL, jsonb_build_array(r), NULL); msg := msg || ' sale-accepted:' || r; EXCEPTION WHEN OTHERS THEN NULL; END;
  END LOOP;

  -- Audit log: who, what, when; linked rows are not logged twice.
  INSERT INTO public.expenses(expense_date, category, amount, method, account_id) VALUES ('2026-12-30', 'rent', 50, 'bank', acc) RETURNING id INTO eid;
  UPDATE public.expenses SET amount = 60 WHERE id = eid; DELETE FROM public.expenses WHERE id = eid;
  SELECT count(*) INTO n FROM public.record_history WHERE record_type = 'expense' AND changed_by = o; IF n <> 3 THEN msg := msg || ' expense-log:' || n; END IF;
  SELECT count(*) INTO n FROM public.record_history WHERE record_type = 'account_move'; IF n <> 0 THEN msg := msg || ' double-log:' || n; END IF;
  INSERT INTO public.stock_movements(product_id, kind, quantity, unit_cost) VALUES (pid, 'in', 20, 6);
  PERFORM public.adjust_product_stock(pid, 18, 'two broken');
  SELECT count(*) INTO n FROM public.record_history WHERE record_type = 'stock' AND old_row->>'label' = 'Check item'; IF n <> 2 THEN msg := msg || ' stock-log:' || n; END IF;
  INSERT INTO public.supplier_entries(supplier_id, kind, amount, quantity, product_id, entry_date) VALUES (sup, 'delivery', 60, 10, pid, '2026-12-30');
  SELECT count(*) INTO n FROM public.record_history WHERE record_type IN ('supplier_entry','stock'); IF n <> 3 THEN msg := msg || ' delivery-log:' || n; END IF;
  PERFORM public.save_sale(NULL, gen_random_uuid(), '2026-12-30', 'cash', NULL, NULL, jsonb_build_array(jsonb_build_object('item_name', 'Check item', 'product_id', pid, 'quantity', 2, 'unit_price', 10, 'unit_cost', 6)), NULL);
  SET CONSTRAINTS ALL IMMEDIATE;
  SELECT count(*) INTO n FROM public.record_history WHERE record_type = 'sale' AND action = 'created'; IF n <> 1 THEN msg := msg || ' sale-log:' || n; END IF;
  BEGIN DELETE FROM public.record_history; msg := msg || ' log-deletable'; EXCEPTION WHEN insufficient_privilege THEN NULL; END;
  BEGIN UPDATE public.record_history SET changed_by_name = 'x'; msg := msg || ' log-editable'; EXCEPTION WHEN insufficient_privilege THEN NULL; END;
  INSERT INTO public.expenses(expense_date, category, amount, method) VALUES ('2026-12-30', 'rent', 50, 'cash');

  -- Employee: blocked in the database from balances, expenses, reports and profit.
  INSERT INTO public.shop_members(owner_id, email, role) VALUES (o, 'c@test.invalid', 'cashier') RETURNING id INTO mid;
  RESET ROLE;
  UPDATE public.shop_members SET member_id = c WHERE id = mid;
  SET LOCAL ROLE authenticated;
  PERFORM set_config('request.jwt.claims', json_build_object('sub', c, 'role', 'authenticated')::text, true);
  INSERT INTO public.push_devices(token) VALUES ('t-' || c);
  FOREACH q IN ARRAY ARRAY['expenses','money_accounts','account_transactions','owner_sales_lines','day_closings','supplier_entries','suppliers','stock_movements','profit_box_entries','ventures','equb_groups','equb_entries','fixed_expenses','recurring_rules','payment_sms','plan_settings','shop_backups','shop_role_permissions'] LOOP
    IF q = 'shop_role_permissions' THEN CONTINUE; END IF;
    EXECUTE format('SELECT count(*) FROM public.%I', q) INTO n; IF n <> 0 THEN msg := msg || ' employee-reads:' || q; END IF;
  END LOOP;
  BEGIN SELECT count(*) INTO n FROM public.product_profit_totals('2026-01-01', '2026-12-31'); IF n <> 0 THEN msg := msg || ' employee-profit'; END IF; EXCEPTION WHEN OTHERS THEN NULL; END;
  SELECT count(*) INTO n FROM public.record_history WHERE record_type NOT IN ('sale','sale_item','payment','customer'); IF n <> 0 THEN msg := msg || ' employee-audit'; END IF;
  SELECT count(*) INTO n FROM public.sales; IF n <> 1 THEN msg := msg || ' employee-sales'; END IF;

  -- Removing the employee ends everything at once.
  PERFORM set_config('request.jwt.claims', json_build_object('sub', o, 'role', 'authenticated')::text, true);
  DELETE FROM public.shop_members WHERE id = mid;
  PERFORM set_config('request.jwt.claims', json_build_object('sub', c, 'role', 'authenticated')::text, true);
  SELECT (SELECT count(*) FROM public.sales) + (SELECT count(*) FROM public.customers) + (SELECT count(*) FROM public.products_read) + (SELECT count(*) FROM public.record_history) + (SELECT count(*) FROM public.shop_profile) + (SELECT count(*) FROM public.user_roles) + (SELECT count(*) FROM public.push_devices) INTO n;
  IF n <> 0 THEN msg := msg || ' removed-still-sees:' || n; END IF;
  RESET ROLE;
  SELECT count(*) INTO n FROM public.record_history WHERE user_id = o AND record_type = 'staff' AND action = 'deleted'; IF n <> 1 THEN msg := msg || ' removal-not-logged'; END IF;

  IF msg <> '' THEN RAISE EXCEPTION 'TEST FAIL:%', msg; END IF;
  RAISE EXCEPTION 'TEST PASSED: limits, employee block, removal and audit log';
END $$;
