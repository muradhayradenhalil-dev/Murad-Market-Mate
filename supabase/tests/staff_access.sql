-- Database-level access by role: an employee (cashier) reaches Sales and Credit only, a manager reaches the whole shop,
-- nobody reaches another shop, and roles cannot be granted from the app. Always rolls back.
DO $$
DECLARE owner uuid := gen_random_uuid(); cashier uuid := gen_random_uuid(); manager uuid := gen_random_uuid(); other uuid := gen_random_uuid();
  cid uuid; pid uuid; acc uuid; n int; c numeric; msg text := '';
BEGIN
  PERFORM set_config('request.jwt.claims', json_build_object('sub', owner, 'role', 'authenticated')::text, true);
  SET LOCAL ROLE authenticated;
  INSERT INTO public.customers(name, credit_limit) VALUES ('Access check', 5000) RETURNING id INTO cid;
  INSERT INTO public.products(name, unit, unit_price, unit_cost) VALUES ('Access check item', 'kg', 100, 60) RETURNING id INTO pid;
  INSERT INTO public.stock_movements(product_id, kind, quantity, unit_cost) VALUES (pid, 'in', 10, 60);
  INSERT INTO public.money_accounts(name, kind, opening_balance) VALUES ('Access check bank', 'bank', 500) RETURNING id INTO acc;
  INSERT INTO public.expenses(expense_date, category, amount, method) VALUES ('2026-12-27', 'rent', 10, 'cash');
  PERFORM public.save_sale(NULL, gen_random_uuid(), '2026-12-27', 'credit', cid, NULL, jsonb_build_array(jsonb_build_object('item_name', 'Access check item', 'product_id', pid, 'quantity', 1, 'unit_price', 100, 'unit_cost', 60)), NULL);
  -- An owner cannot attach an arbitrary account: the link is dropped until that person claims the invite.
  INSERT INTO public.shop_members(owner_id, member_id, email, role) VALUES (owner, cashier, 'c@test.invalid', 'cashier'), (owner, manager, 'm@test.invalid', 'manager');
  SELECT count(*) INTO n FROM public.shop_members WHERE owner_id = owner AND member_id IS NOT NULL; IF n <> 0 THEN msg := msg || ' owner-attached-account'; END IF;
  -- Even with the stock switch on, an employee stays on Sales and Credit.
  INSERT INTO public.shop_role_permissions(owner_id, role, see_profit, see_credit, edit_stock, delete_records) VALUES (owner, 'cashier', false, true, true, true);
  RESET ROLE;
  UPDATE public.shop_members SET member_id = CASE role WHEN 'cashier' THEN cashier ELSE manager END WHERE owner_id = owner;
  SET LOCAL ROLE authenticated;

  -- Employee (cashier)
  PERFORM set_config('request.jwt.claims', json_build_object('sub', cashier, 'role', 'authenticated')::text, true);
  IF public.shop_role() <> 'cashier' OR public.shop_owner_id() <> owner OR NOT public.has_role(cashier, 'cashier') THEN msg := msg || ' cashier-role'; END IF;
  SELECT count(*) INTO n FROM public.sales; IF n <> 1 THEN msg := msg || ' cashier-sales'; END IF;
  SELECT count(*) INTO n FROM public.customers; IF n <> 1 THEN msg := msg || ' cashier-credit'; END IF;
  IF public.shop_can('stock') OR public.shop_can('money') OR public.shop_can('profit') OR NOT public.shop_can('sales') OR NOT public.shop_can('credit') THEN msg := msg || ' cashier-areas'; END IF;
  SELECT count(*) INTO n FROM public.expenses; IF n <> 0 THEN msg := msg || ' cashier-expenses'; END IF;
  SELECT count(*) INTO n FROM public.money_accounts; IF n <> 0 THEN msg := msg || ' cashier-money'; END IF;
  SELECT count(*) INTO n FROM public.stock_movements; IF n <> 0 THEN msg := msg || ' cashier-stock-history'; END IF;
  SELECT count(*) INTO n FROM public.suppliers; IF n <> 0 THEN msg := msg || ' cashier-suppliers'; END IF;
  SELECT count(*) INTO n FROM public.recurring_rules; IF n <> 0 THEN msg := msg || ' cashier-recurring'; END IF;
  SELECT count(*) INTO n FROM public.user_roles WHERE user_id <> cashier; IF n <> 0 THEN msg := msg || ' cashier-other-roles'; END IF;
  SELECT max(unit_cost) INTO c FROM public.products_read; IF c IS DISTINCT FROM 0 THEN msg := msg || ' cashier-product-cost'; END IF;
  SELECT max(unit_cost) INTO c FROM public.sale_items_read; IF c IS DISTINCT FROM 0 THEN msg := msg || ' cashier-sale-cost'; END IF;
  BEGIN PERFORM unit_cost FROM public.products LIMIT 1; msg := msg || ' raw-product-cost'; EXCEPTION WHEN insufficient_privilege THEN NULL; END;
  BEGIN UPDATE public.sale_items_read SET unit_price = 1; msg := msg || ' view-write'; EXCEPTION WHEN insufficient_privilege THEN NULL; END;
  BEGIN INSERT INTO public.user_roles(user_id, shop_owner_id, role) VALUES (gen_random_uuid(), owner, 'manager'); msg := msg || ' role-insert'; EXCEPTION WHEN insufficient_privilege THEN NULL; END;
  BEGIN UPDATE public.user_roles SET role = 'manager' WHERE user_id = cashier; msg := msg || ' role-update'; EXCEPTION WHEN insufficient_privilege THEN NULL; END;
  UPDATE public.shop_members SET role = 'manager' WHERE member_id = cashier; GET DIAGNOSTICS n = ROW_COUNT; IF n <> 0 THEN msg := msg || ' self-promote'; END IF;
  BEGIN INSERT INTO public.expenses(expense_date, category, amount, method) VALUES ('2026-12-27', 'rent', 1, 'cash'); msg := msg || ' cashier-expense-write'; EXCEPTION WHEN insufficient_privilege THEN NULL; END;
  BEGIN UPDATE public.products SET unit_price = 1 WHERE id = pid; GET DIAGNOSTICS n = ROW_COUNT; IF n <> 0 THEN msg := msg || ' cashier-product-write'; END IF; EXCEPTION WHEN insufficient_privilege THEN NULL; END;
  PERFORM public.save_sale(NULL, gen_random_uuid(), '2026-12-27', 'cash', NULL, NULL, jsonb_build_array(jsonb_build_object('item_name', 'Access check item', 'product_id', pid, 'quantity', 1, 'unit_price', 100, 'unit_cost', 0)), NULL);
  SELECT count(*) INTO n FROM public.sales; IF n <> 2 THEN msg := msg || ' cashier-cannot-sell'; END IF;

  -- Manager: the whole shop
  PERFORM set_config('request.jwt.claims', json_build_object('sub', manager, 'role', 'authenticated')::text, true);
  SELECT count(*) INTO n FROM public.expenses; IF n <> 1 THEN msg := msg || ' manager-expenses'; END IF;
  SELECT count(*) INTO n FROM public.money_accounts; IF n <> 1 THEN msg := msg || ' manager-money'; END IF;
  SELECT count(*) INTO n FROM public.stock_movements; IF n < 1 THEN msg := msg || ' manager-stock'; END IF;
  SELECT count(*) INTO n FROM public.sales; IF n <> 2 THEN msg := msg || ' manager-sales'; END IF;
  IF NOT public.shop_can('stock') THEN msg := msg || ' manager-stock-area'; END IF;
  SELECT count(*) INTO n FROM public.customers; IF n <> 1 THEN msg := msg || ' manager-credit'; END IF;

  -- Another shop sees nothing and cannot pull an existing shop owner in as staff.
  PERFORM set_config('request.jwt.claims', json_build_object('sub', other, 'role', 'authenticated')::text, true);
  SELECT (SELECT count(*) FROM public.sales) + (SELECT count(*) FROM public.customers) + (SELECT count(*) FROM public.products_read) + (SELECT count(*) FROM public.expenses) + (SELECT count(*) FROM public.sale_items_read) + (SELECT count(*) FROM public.user_roles) INTO n;
  IF n <> 0 THEN msg := msg || ' cross-shop-read'; END IF;
  INSERT INTO public.shop_members(owner_id, member_id, email, role) VALUES (other, owner, 'victim@test.invalid', 'viewer');
  PERFORM set_config('request.jwt.claims', json_build_object('sub', owner, 'role', 'authenticated')::text, true);
  IF public.shop_role() <> 'owner' OR public.shop_owner_id() <> owner THEN msg := msg || ' owner-hijacked'; END IF;

  IF msg <> '' THEN RAISE EXCEPTION 'TEST FAIL:%', msg; END IF;
  RAISE EXCEPTION 'TEST PASSED: cashier limited to sales and credit, manager sees the shop, shops isolated, roles protected';
END $$;
