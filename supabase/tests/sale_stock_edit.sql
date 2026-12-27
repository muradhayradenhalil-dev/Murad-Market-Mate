DO $$
DECLARE owner uuid:=gen_random_uuid(); cid uuid; pid uuid; sid uuid; iid uuid; request uuid:=gen_random_uuid(); q numeric; n int;
BEGIN
 PERFORM set_config('request.jwt.claims',json_build_object('sub',owner,'role','authenticated')::text,true);
 SET LOCAL ROLE authenticated;
 INSERT INTO public.customers(name,credit_limit) VALUES('Credit regression',5000) RETURNING id INTO cid;
 INSERT INTO public.products(name,unit,unit_price,unit_cost) VALUES('Stock regression','kg',100,60) RETURNING id INTO pid;
 INSERT INTO public.stock_movements(product_id,kind,quantity) VALUES(pid,'in',50);
 sid:=public.save_sale(NULL,request,'2026-12-27','credit',cid,NULL,jsonb_build_array(jsonb_build_object('item_name','Stock regression','product_id',pid,'quantity',2.345,'unit_price',100,'unit_cost',60)),NULL);
 SELECT stock INTO q FROM public.products WHERE id=pid;
 IF q<>47.655 THEN RAISE EXCEPTION 'FAIL: credit quantity deduction %',q; END IF;
 IF (SELECT sum(line_total_birr) FROM public.sale_items WHERE sale_id=sid)<>234.50 THEN RAISE EXCEPTION 'FAIL: credit debt total'; END IF;
 IF public.save_sale(NULL,request,'2026-12-27','credit',cid,NULL,jsonb_build_array(jsonb_build_object('item_name','Stock regression','product_id',pid,'quantity',2.345,'unit_price',100,'unit_cost',60)),NULL)<>sid THEN RAISE EXCEPTION 'FAIL: retry duplicated sale'; END IF;
 IF (SELECT stock FROM public.products WHERE id=pid)<>47.655 THEN RAISE EXCEPTION 'FAIL: retry deducted twice'; END IF;
 SELECT id INTO iid FROM public.sale_items WHERE sale_id=sid;
 UPDATE public.products SET unit_cost=80 WHERE id=pid;
 PERFORM public.save_sale(sid,NULL,'2026-12-27','cash',NULL,NULL,jsonb_build_array(jsonb_build_object('id',iid,'item_name','Stock regression','product_id',pid,'quantity',3.123,'unit_price',100,'unit_cost',60)),NULL);
 IF (SELECT unit_cost FROM public.sale_items_read WHERE id=iid)<>60 THEN RAISE EXCEPTION 'FAIL: edit changed historical purchase cost'; END IF;
 IF (SELECT stock FROM public.products WHERE id=pid)<>46.877 THEN RAISE EXCEPTION 'FAIL: edit stock difference'; END IF;
 BEGIN
  PERFORM public.save_sale(NULL,gen_random_uuid(),'2026-12-27','credit',cid,NULL,jsonb_build_array(jsonb_build_object('item_name','Stock regression','product_id',pid,'quantity',60,'unit_price',100,'unit_cost',60)),NULL);
  RAISE EXCEPTION 'FAIL: credit limit allowed';
 EXCEPTION WHEN OTHERS THEN IF SQLERRM NOT LIKE 'Credit limit exceeded:%' THEN RAISE; END IF; END;
 IF (SELECT stock FROM public.products WHERE id=pid)<>46.877 OR (SELECT count(*) FROM public.sales)<>1 THEN RAISE EXCEPTION 'FAIL: failed credit changed stock or sales'; END IF;
 PERFORM public.save_sale(NULL,gen_random_uuid(),'2026-12-27','cash',NULL,NULL,jsonb_build_array(jsonb_build_object('item_name','Stock regression','product_id',pid,'amount_birr',120,'units_per_bulk',1,'unit_price',100,'unit_cost',60)),NULL);
 IF (SELECT stock FROM public.products WHERE id=pid)<>45.677 THEN RAISE EXCEPTION 'FAIL: Birr entry quantity'; END IF;
 DELETE FROM public.sales WHERE id=sid;
 IF (SELECT stock FROM public.products WHERE id=pid)<>48.8 THEN RAISE EXCEPTION 'FAIL: delete stock restore'; END IF;
 PERFORM public.adjust_product_stock(pid,50,'Counted actual stock');
 IF (SELECT stock FROM public.products WHERE id=pid)<>50 THEN RAISE EXCEPTION 'FAIL: adjustment'; END IF;
 IF EXISTS(SELECT 1 FROM public.stock_reconciliation() WHERE product_id=pid) THEN RAISE EXCEPTION 'FAIL: audit mismatch'; END IF;
 RAISE EXCEPTION 'TEST PASSED: credit, retry, edit, limit rollback, Birr entry, delete and stock adjustment; all test rows rolled back';
END $$;
