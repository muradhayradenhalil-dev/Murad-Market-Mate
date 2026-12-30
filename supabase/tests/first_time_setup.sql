-- First-time setup: product import, sample data and staff joining. Always rolls back.
DO $$
DECLARE owner uuid := gen_random_uuid(); staff uuid := gen_random_uuid(); r jsonb; pid uuid; demo uuid; cust uuid; n int; b text; msg text := '';
BEGIN
  PERFORM set_config('request.jwt.claims', json_build_object('sub', owner, 'role', 'authenticated')::text, true);
  SET LOCAL ROLE authenticated;
  r := public.import_products('[{"name":"Own rice","unit":"kg","unit_price":100,"unit_cost":80,"quantity":12.5},{"name":" own RICE ","unit_price":5},{"name":"No stock","unit_price":7}]');
  IF (r->>'added')::int <> 2 OR jsonb_array_length(r->'skipped') <> 1 THEN msg := msg || ' import:' || r::text; END IF;
  SELECT id INTO pid FROM public.products_read WHERE name = 'Own rice' AND stock = 12.5; IF pid IS NULL THEN msg := msg || ' import-stock'; END IF;
  BEGIN PERFORM public.import_products('[{"name":"Good","unit_price":5},{"name":"Free","unit_price":0}]'); msg := msg || ' zero-price'; EXCEPTION WHEN raise_exception THEN NULL; END;
  SELECT count(*) INTO n FROM public.products_read WHERE name = 'Good'; IF n <> 0 THEN msg := msg || ' half-import'; END IF;
  IF NOT (public.demo_data_status()->>'can_load')::boolean THEN msg := msg || ' cannot-load'; END IF;

  FOREACH b IN ARRAY ARRAY['retail', 'pharmacy', 'cafe', 'restaurant'] LOOP
    INSERT INTO public.shop_profile(owner_id, business_type) VALUES (owner, b) ON CONFLICT (owner_id) DO UPDATE SET business_type = b;
    PERFORM public.load_demo_data(CASE WHEN b = 'cafe' THEN 'am' ELSE 'en' END);
    SELECT count(*) INTO n FROM public.products_read; IF n <> 8 THEN msg := msg || ' products-' || b || n; END IF;
    SELECT count(*) INTO n FROM public.sales; IF n <> 14 THEN msg := msg || ' sales-' || b || n; END IF;
    SELECT count(*) INTO n FROM public.products_read WHERE stock < 0; IF n <> 0 THEN msg := msg || ' negative-stock-' || b; END IF;
    BEGIN PERFORM public.load_demo_data('en'); msg := msg || ' twice'; EXCEPTION WHEN raise_exception THEN NULL; END;
    -- The owner tries things out with the samples, and also records one sale of the shop's own product.
    SELECT record_id INTO demo FROM public.demo_records WHERE table_name = 'products' LIMIT 1;
    SELECT record_id INTO cust FROM public.demo_records WHERE table_name = 'customers' LIMIT 1;
    PERFORM public.save_sale(NULL, gen_random_uuid(), '2026-12-30', 'cash', NULL, NULL, jsonb_build_array(jsonb_build_object('item_name', 'x', 'product_id', demo, 'quantity', 1, 'unit_price', 5)), NULL);
    PERFORM public.set_customer_credit_balance(cust, 900);
    PERFORM public.save_sale(NULL, gen_random_uuid(), '2026-12-30', 'cash', NULL, NULL, jsonb_build_array(jsonb_build_object('item_name', 'Own rice', 'product_id', pid, 'quantity', 2, 'unit_price', 100)), NULL);
    r := public.demo_data_status(); IF NOT (r->>'loaded')::boolean OR (r->>'own_records')::int <> 1 THEN msg := msg || ' status:' || r::text; END IF;
    PERFORM public.remove_demo_data();
    SELECT count(*) INTO n FROM public.products_read; IF n <> 2 THEN msg := msg || ' left-products-' || b || n; END IF;
    SELECT count(*) INTO n FROM public.sales; IF n <> 1 THEN msg := msg || ' left-sales-' || b || n; END IF;
    SELECT (SELECT count(*) FROM public.customers) + (SELECT count(*) FROM public.debt_payments) + (SELECT count(*) FROM public.expenses) + (SELECT count(*) FROM public.demo_records) INTO n; IF n <> 0 THEN msg := msg || ' left-others-' || b || n; END IF;
    IF NOT EXISTS (SELECT 1 FROM public.products_read WHERE id = pid AND stock = 10.5) THEN msg := msg || ' own-stock-' || b; END IF;
    BEGIN PERFORM public.load_demo_data('en'); msg := msg || ' into-real-shop'; EXCEPTION WHEN raise_exception THEN NULL; END;
    DELETE FROM public.sales WHERE user_id = owner;
  END LOOP;

  INSERT INTO public.shop_members(owner_id, email, role) VALUES (owner, 's@test.invalid', 'manager');
  RESET ROLE;
  UPDATE public.shop_members SET member_id = staff WHERE owner_id = owner;
  PERFORM set_config('request.jwt.claims', json_build_object('sub', staff, 'role', 'authenticated')::text, true);
  SET LOCAL ROLE authenticated;
  BEGIN PERFORM public.load_demo_data('en'); msg := msg || ' manager-load'; EXCEPTION WHEN raise_exception THEN NULL; END;
  BEGIN PERFORM public.remove_demo_data(); msg := msg || ' manager-remove'; EXCEPTION WHEN raise_exception THEN NULL; END;
  RESET ROLE; UPDATE public.shop_members SET role = 'cashier' WHERE owner_id = owner; SET LOCAL ROLE authenticated;
  BEGIN PERFORM public.import_products('[{"name":"Cashier","unit_price":5}]'); msg := msg || ' cashier-import'; EXCEPTION WHEN raise_exception THEN NULL; END;
  IF msg <> '' THEN RAISE EXCEPTION 'TEST FAIL:%', msg; END IF;
  RAISE EXCEPTION 'TEST PASSED: import is all-or-nothing, samples go completely, own records stay, owner only';
END $$;
