-- All fixtures roll back at the final exception. Historical attribution must never deduct stock or change money.
DO $$
DECLARE owner uuid:=gen_random_uuid(); other uuid:=gen_random_uuid(); staff uuid:=gen_random_uuid(); pid uuid; foreign_pid uuid; sid uuid; iid uuid; v_stock numeric; x record; n integer;
BEGIN
  PERFORM set_config('request.jwt.claims',json_build_object('sub',owner,'role','authenticated')::text,true);
  SET LOCAL ROLE authenticated;
  INSERT INTO products(name,unit,unit_price,unit_cost) VALUES ('Tomato','kg',130,100) RETURNING id INTO pid;
  INSERT INTO stock_movements(product_id,kind,quantity,unit_cost) VALUES(pid,'in',20,100);
  sid:=save_sale(NULL,gen_random_uuid(),'2026-12-20','cash',NULL,NULL,jsonb_build_array(jsonb_build_object('product_id',pid,'item_name','Tomato','quantity',10,'unit_price',130,'unit_cost',100)),NULL);
  -- Use privileged setup to reproduce an old unlinked line; this is not an app write path.
  RESET ROLE;
  SELECT id INTO iid FROM sale_items WHERE sale_id=sid;
  UPDATE sale_items SET product_id=NULL WHERE id=iid;
  SELECT stock INTO v_stock FROM products WHERE id=pid;
  PERFORM set_config('request.jwt.claims',json_build_object('sub',other,'role','authenticated')::text,true);
  SET LOCAL ROLE authenticated;
  INSERT INTO products(name,unit,unit_price,unit_cost) VALUES('Foreign','kg',130,100) RETURNING id INTO foreign_pid;
  PERFORM set_config('request.jwt.claims',json_build_object('sub',owner,'role','authenticated')::text,true);
  BEGIN
    INSERT INTO product_ranking_links(sale_item_id,product_id) VALUES(iid,foreign_pid);
    RAISE EXCEPTION 'TEST FAIL: cross-shop product accepted';
  EXCEPTION WHEN insufficient_privilege THEN NULL; END;
  INSERT INTO product_ranking_links(sale_item_id,product_id) VALUES(iid,pid);
  SELECT * INTO x FROM product_profit_totals('2026-12-01','2026-12-31') WHERE product_id=pid;
  IF (x.revenue,x.cost,x.quantity,x.line_count) IS DISTINCT FROM (1300::numeric,1000::numeric,10::numeric,1::bigint) THEN RAISE EXCEPTION 'TEST FAIL: ranking totals %',x; END IF;
  SELECT * INTO x FROM product_daily_sales(pid,'2026-12-01','2026-12-31');
  IF (x.revenue,x.cost) IS DISTINCT FROM (1300::numeric,1000::numeric) THEN RAISE EXCEPTION 'TEST FAIL: daily totals'; END IF;
  SELECT count(*) INTO n FROM unlinked_product_sales('2026-12-01','2026-12-31');
  IF n<>0 THEN RAISE EXCEPTION 'TEST FAIL: still unlinked'; END IF;
  SELECT count(*) INTO n FROM ranking_product_suggestions('Tomato');
  IF n<>1 THEN RAISE EXCEPTION 'TEST FAIL: suggestion'; END IF;
  SELECT count(*) INTO n FROM record_history WHERE record_type='sale_item' AND old_row->'changes' ? 'sale_item_id';
  IF n<>1 THEN RAISE EXCEPTION 'TEST FAIL: audit'; END IF;
  SELECT stock INTO x FROM products_read WHERE id=pid;
  IF x.stock IS DISTINCT FROM v_stock THEN RAISE EXCEPTION 'TEST FAIL: stock changed'; END IF;
  SELECT product_id INTO x FROM sale_items_read WHERE id=iid;
  IF x.product_id IS NOT NULL THEN RAISE EXCEPTION 'TEST FAIL: sale item changed'; END IF;
  BEGIN
    INSERT INTO product_ranking_links(sale_item_id,product_id) VALUES(iid,pid);
    RAISE EXCEPTION 'TEST FAIL: duplicate accepted';
  EXCEPTION WHEN unique_violation THEN NULL; END;
  PERFORM set_config('request.jwt.claims',json_build_object('sub',other,'role','authenticated')::text,true);
  SELECT count(*) INTO n FROM product_ranking_links;
  IF n<>0 THEN RAISE EXCEPTION 'TEST FAIL: cross-shop read'; END IF;
  BEGIN
    INSERT INTO product_ranking_links(sale_item_id,product_id) VALUES(iid,foreign_pid);
    RAISE EXCEPTION 'TEST FAIL: cross-shop line accepted';
  EXCEPTION WHEN insufficient_privilege THEN NULL; END;
  PERFORM set_config('request.jwt.claims',json_build_object('sub',owner,'role','authenticated')::text,true);
  INSERT INTO shop_members(owner_id,email,role) VALUES(owner,'ranking@test.invalid','manager');
  RESET ROLE;
  UPDATE shop_members SET member_id=staff WHERE owner_id=owner;
  INSERT INTO shop_role_permissions(owner_id,role,see_profit) VALUES(owner,'manager',true);
  PERFORM set_config('request.jwt.claims',json_build_object('sub',staff,'role','authenticated')::text,true);
  SET LOCAL ROLE authenticated;
  SELECT count(*) INTO n FROM product_ranking_links;
  IF n<>1 THEN RAISE EXCEPTION 'TEST FAIL: manager cannot read'; END IF;
  BEGIN
    INSERT INTO product_ranking_links(sale_item_id,product_id) VALUES(iid,pid);
    RAISE EXCEPTION 'TEST FAIL: manager can confirm';
  EXCEPTION WHEN insufficient_privilege THEN NULL; END;
  SELECT count(*) INTO n FROM unlinked_product_sales('2026-12-01','2026-12-31');
  IF n<>0 THEN RAISE EXCEPTION 'TEST FAIL: manager sees matching screen'; END IF;
  RAISE EXCEPTION 'TEST PASSED: confirmed links update ranking and trend, preserve sale items and stock, reject duplicates and cross-shop writes, and stay owner-confirmed';
END $$;
