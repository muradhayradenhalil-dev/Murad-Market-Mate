-- Product profit uses the cost saved with each sale and is readable only by the owner and permitted managers. Always rolls back.
DO $$
DECLARE owner uuid := gen_random_uuid(); staff uuid := gen_random_uuid(); pid uuid; idle uuid; x record; n int; r text; msg text := '';
BEGIN
  PERFORM set_config('request.jwt.claims', json_build_object('sub', owner, 'role', 'authenticated')::text, true);
  SET LOCAL ROLE authenticated;
  INSERT INTO public.products(name, unit, unit_price, unit_cost) VALUES ('Profit check', 'kg', 100, 60) RETURNING id INTO pid;
  INSERT INTO public.products(name, unit, unit_price, unit_cost) VALUES ('Idle check', 'kg', 100, 60) RETURNING id INTO idle;
  INSERT INTO public.stock_movements(product_id, kind, quantity, unit_cost) VALUES (pid, 'in', 10, 60);
  PERFORM public.save_sale(NULL, gen_random_uuid(), '2026-12-20', 'cash', NULL, NULL, jsonb_build_array(jsonb_build_object('item_name', 'Profit check', 'product_id', pid, 'quantity', 2, 'unit_price', 100, 'unit_cost', 60)), NULL);
  -- A later cost change must not touch the sale above; the next sale is made below the new cost.
  UPDATE public.products SET unit_cost = 90, unit_price = 80 WHERE id = pid;
  PERFORM public.save_sale(NULL, gen_random_uuid(), '2026-12-21', 'cash', NULL, NULL, jsonb_build_array(jsonb_build_object('item_name', 'Profit check', 'product_id', pid, 'quantity', 1, 'unit_price', 80, 'unit_cost', 90)), NULL);
  SELECT * INTO x FROM public.product_profit_totals('2026-12-01', '2026-12-30') WHERE product_id = pid;
  IF (x.quantity, x.revenue, x.cost, x.loss, x.last_sold_on) IS DISTINCT FROM (3::numeric, 280::numeric, 210::numeric, 10::numeric, '2026-12-21'::date) THEN msg := msg || ' totals:' || x::text; END IF;
  SELECT * INTO x FROM public.product_profit_totals('2026-12-20', '2026-12-20') WHERE product_id = pid;
  IF (x.revenue, x.cost, x.loss, x.last_sold_on) IS DISTINCT FROM (200::numeric, 120::numeric, 0::numeric, '2026-12-21'::date) THEN msg := msg || ' period:' || x::text; END IF;
  SELECT line_count INTO n FROM public.product_profit_totals('2026-12-01', '2026-12-30') WHERE product_id = idle; IF n IS DISTINCT FROM 0 THEN msg := msg || ' unsold-missing'; END IF;
  SELECT count(*) INTO n FROM public.product_daily_sales(pid, '2026-12-01', '2026-12-30'); IF n <> 2 THEN msg := msg || ' daily'; END IF;
  INSERT INTO public.shop_members(owner_id, email, role) VALUES (owner, 's@test.invalid', 'manager');
  RESET ROLE;
  UPDATE public.shop_members SET member_id = staff WHERE owner_id = owner;
  FOREACH r IN ARRAY ARRAY['manager_off', 'manager', 'cashier', 'viewer', 'stock'] LOOP
    RESET ROLE;
    UPDATE public.shop_members SET role = split_part(r, '_', 1) WHERE owner_id = owner;
    IF r <> 'manager_off' THEN INSERT INTO public.shop_role_permissions(owner_id, role, see_profit, see_credit, edit_stock, delete_records) VALUES (owner, r, true, true, true, true); END IF;
    PERFORM set_config('request.jwt.claims', json_build_object('sub', staff, 'role', 'authenticated')::text, true);
    SET LOCAL ROLE authenticated;
    SELECT count(*) INTO n FROM public.product_profit_totals('2026-12-01', '2026-12-30');
    n := n + (SELECT count(*) FROM public.product_daily_sales(pid, '2026-12-01', '2026-12-30'));
    IF n <> (CASE WHEN r = 'manager' THEN 4 ELSE 0 END) THEN msg := msg || ' access-' || r || ':' || n; END IF;
  END LOOP;
  IF msg <> '' THEN RAISE EXCEPTION 'TEST FAIL:%', msg; END IF;
  RAISE EXCEPTION 'TEST PASSED: saved cost kept, losses counted, profit limited to owner and permitted managers';
END $$;
