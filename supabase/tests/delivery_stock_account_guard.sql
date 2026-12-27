-- A supplier delivery and its stock change are saved and undone together, and an account movement
-- recorded by a sale cannot be deleted on its own. Always rolls back.
DO $$
DECLARE owner uuid := gen_random_uuid(); pid uuid; sup uuid; eid uuid; acc uuid; sid uuid; tid uuid; n numeric; msg text := '';
BEGIN
  PERFORM set_config('request.jwt.claims', json_build_object('sub', owner, 'role', 'authenticated')::text, true);
  SET LOCAL ROLE authenticated;
  INSERT INTO public.products(name, unit, unit_price, unit_cost) VALUES ('Delivery item', 'piece', 30, 10) RETURNING id INTO pid;
  INSERT INTO public.suppliers(name) VALUES ('Test supplier') RETURNING id INTO sup;

  INSERT INTO public.supplier_entries(supplier_id, kind, amount, product_id, quantity, entry_date) VALUES (sup, 'delivery', 250, pid, 10, current_date) RETURNING id INTO eid;
  SELECT stock INTO n FROM public.products WHERE id = pid; IF n <> 10 THEN msg := msg || ' stock-after-delivery=' || n; END IF;
  SELECT unit_cost INTO n FROM public.products_read WHERE id = pid; IF n <> 25 THEN msg := msg || ' cost-after-delivery=' || n; END IF;
  -- An older app version adding the same stock again right away must not count it twice.
  INSERT INTO public.stock_movements(product_id, kind, quantity, unit_cost) VALUES (pid, 'in', 10, 25);
  SELECT stock INTO n FROM public.products WHERE id = pid; IF n <> 10 THEN msg := msg || ' stock-after-duplicate=' || n; END IF;
  -- The linked stock row cannot be removed on its own.
  BEGIN DELETE FROM public.stock_movements WHERE supplier_entry_id = eid; msg := msg || ' linked-stock-delete-allowed';
  EXCEPTION WHEN raise_exception THEN NULL; END;
  -- Deleting the delivery removes the debt and the stock together.
  DELETE FROM public.supplier_entries WHERE id = eid;
  SELECT stock INTO n FROM public.products WHERE id = pid; IF n <> 0 THEN msg := msg || ' stock-after-delivery-delete=' || n; END IF;
  -- A payment or a delivery without a product never touches stock.
  INSERT INTO public.supplier_entries(supplier_id, kind, amount, entry_date) VALUES (sup, 'payment', 100, current_date);
  SELECT stock INTO n FROM public.products WHERE id = pid; IF n <> 0 THEN msg := msg || ' stock-after-payment=' || n; END IF;

  -- Account movements: a Telebirr sale's movement is protected, a manual one is not.
  INSERT INTO public.money_accounts(name, kind) VALUES ('Test wallet', 'telebirr') RETURNING id INTO acc;
  INSERT INTO public.stock_movements(product_id, kind, quantity, unit_cost) VALUES (pid, 'in', 5, 25);
  sid := public.save_sale(NULL, gen_random_uuid(), current_date, 'telebirr', NULL, NULL, jsonb_build_array(jsonb_build_object('item_name', 'Delivery item', 'product_id', pid, 'quantity', 1, 'unit_price', 40, 'unit_cost', 25)), acc);
  IF (SELECT count(*) FROM public.account_transactions WHERE sale_id = sid) <> 1 THEN msg := msg || ' sale-movement-missing'; END IF;
  BEGIN DELETE FROM public.account_transactions WHERE sale_id = sid; msg := msg || ' linked-movement-delete-allowed';
  EXCEPTION WHEN raise_exception THEN NULL; END;
  INSERT INTO public.account_transactions(account_id, direction, amount, txn_date) VALUES (acc, 'in', 5, current_date) RETURNING id INTO tid;
  DELETE FROM public.account_transactions WHERE id = tid;
  IF EXISTS (SELECT 1 FROM public.account_transactions WHERE id = tid) THEN msg := msg || ' manual-movement-not-deleted'; END IF;
  -- Deleting the sale itself still removes its movement.
  DELETE FROM public.sales WHERE id = sid;
  IF EXISTS (SELECT 1 FROM public.account_transactions WHERE sale_id = sid) THEN msg := msg || ' movement-left-after-sale-delete'; END IF;

  IF msg <> '' THEN RAISE EXCEPTION 'TEST FAIL:%', msg; END IF;
  RAISE EXCEPTION 'TEST PASSED: delivery stock link, duplicate skip, linked account movement guard';
END $$;
