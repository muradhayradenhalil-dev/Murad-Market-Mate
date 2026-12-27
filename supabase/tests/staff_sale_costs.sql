DO $$
DECLARE owner uuid:=gen_random_uuid(); staff uuid:=gen_random_uuid(); viewer uuid:=gen_random_uuid(); cid uuid; pid uuid; sid uuid; iid uuid; sid2 uuid;
BEGIN
 PERFORM set_config('request.jwt.claims',json_build_object('sub',owner,'role','authenticated')::text,true); SET LOCAL ROLE authenticated;
 INSERT INTO public.customers(name,credit_limit) VALUES('Permission check',5000) RETURNING id INTO cid;
 INSERT INTO public.products(name,unit,unit_price,unit_cost) VALUES('Cost check','kg',100,60) RETURNING id INTO pid;
 INSERT INTO public.stock_movements(product_id,kind,quantity) VALUES(pid,'in',50);
 INSERT INTO public.shop_members(owner_id,member_id,email,role) VALUES(owner,staff,'cashier@test.invalid','cashier'),(owner,viewer,'viewer@test.invalid','viewer');
 RESET ROLE; UPDATE public.shop_members SET member_id=CASE role WHEN 'cashier' THEN staff ELSE viewer END WHERE owner_id=owner; SET LOCAL ROLE authenticated;
 sid:=public.save_sale(NULL,gen_random_uuid(),'2026-12-27','credit',cid,NULL,jsonb_build_array(jsonb_build_object('item_name','Cost check','product_id',pid,'quantity',2.345,'unit_price',100,'unit_cost',80)),NULL);
 SELECT id INTO iid FROM public.sale_items WHERE sale_id=sid;
 IF (SELECT unit_cost FROM public.sale_items_read WHERE id=iid)<>80 THEN RAISE EXCEPTION 'FAIL: owner purchase cost discarded'; END IF;
 UPDATE public.products SET unit_cost=120 WHERE id=pid;
 PERFORM public.save_sale(sid,NULL,'2026-12-27','credit',cid,'Note edited',jsonb_build_array(jsonb_build_object('id',iid,'item_name','Cost check','product_id',pid,'quantity',2.345,'unit_price',100,'unit_cost',80)),NULL);
 IF (SELECT unit_cost FROM public.sale_items_read WHERE id=iid)<>80 THEN RAISE EXCEPTION 'FAIL: restock rewrote profit'; END IF;
 PERFORM set_config('request.jwt.claims',json_build_object('sub',staff,'role','authenticated')::text,true);
 IF public.shop_can('profit') OR (SELECT unit_cost FROM public.sale_items_read WHERE id=iid)<>0 THEN RAISE EXCEPTION 'FAIL: staff profit visible'; END IF;
 BEGIN PERFORM unit_cost FROM public.sale_items WHERE id=iid; RAISE EXCEPTION 'FAIL: raw purchase cost readable'; EXCEPTION WHEN insufficient_privilege THEN NULL; END;
 PERFORM public.save_sale(sid,NULL,'2026-12-27','credit',cid,'Cashier note',jsonb_build_array(jsonb_build_object('id',iid,'item_name','Cost check','product_id',pid,'quantity',2.345,'unit_price',100,'unit_cost',0)),NULL);
 sid2:=public.save_sale(NULL,gen_random_uuid(),'2026-12-27','credit',cid,NULL,jsonb_build_array(jsonb_build_object('item_name','Cost check','product_id',pid,'quantity',1,'unit_price',100,'unit_cost',0)),NULL);
 PERFORM set_config('request.jwt.claims',json_build_object('sub',owner,'role','authenticated')::text,true);
 IF (SELECT unit_cost FROM public.sale_items_read WHERE id=iid)<>80 OR (SELECT unit_cost FROM public.sale_items_read WHERE sale_id=sid2)<>120 THEN RAISE EXCEPTION 'FAIL: staff saved hidden zero costs'; END IF;
 PERFORM set_config('request.jwt.claims',json_build_object('sub',viewer,'role','authenticated')::text,true);
 BEGIN PERFORM public.save_sale(NULL,gen_random_uuid(),'2026-12-27','cash',NULL,NULL,jsonb_build_array(jsonb_build_object('item_name','Cost check','product_id',pid,'quantity',1,'unit_price',100,'unit_cost',0)),NULL); RAISE EXCEPTION 'FAIL: viewer saved'; EXCEPTION WHEN OTHERS THEN IF SQLERRM<>'Sales write access required' THEN RAISE; END IF; END;
 RAISE EXCEPTION 'TEST PASSED: owner costs, staff masking and accurate saving, Viewer read-only; all rows rolled back';
END $$;
