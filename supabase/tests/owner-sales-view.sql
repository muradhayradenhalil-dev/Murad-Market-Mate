-- Owner projection reads the existing sale once; another owner and staff see none. Always rolls back.
DO $$
DECLARE owner_id uuid:=gen_random_uuid(); other_id uuid:=gen_random_uuid(); staff_id uuid:=gen_random_uuid(); sid uuid; p uuid; n bigint; r numeric; c numeric; profit numeric;
BEGIN
 PERFORM set_config('request.jwt.claims',json_build_object('sub',owner_id,'role','authenticated')::text,true);
 PERFORM set_config('request.jwt.claim.sub',owner_id::text,true);
 SET LOCAL ROLE authenticated;
 INSERT INTO shop_members(owner_id,member_id,email,display_name,role) VALUES(owner_id,staff_id,staff_id::text||'@example.com','Privacy test manager','manager');
 RESET ROLE; UPDATE shop_members m SET member_id=staff_id WHERE m.owner_id=owner_id; SET LOCAL ROLE authenticated;
 INSERT INTO products(name,unit,unit_price,unit_cost) VALUES('ስኳር','kg',120,100) RETURNING id INTO p;
 INSERT INTO stock_movements(product_id,kind,quantity) VALUES(p,'in',10);
 sid:=create_sale(current_date,'cash',null,null,jsonb_build_array(jsonb_build_object('product_id',p,'item_name','ስኳር','quantity',2,'unit_price',120,'unit_cost',100)),null);
 SELECT count(*),sum(selling_total),sum(cost_total),sum(v.profit) INTO n,r,c,profit FROM owner_sales_lines v WHERE sale_id=sid;
 IF n<>1 OR r<>240 OR c<>200 OR profit<>40 THEN RAISE EXCEPTION 'FAIL: owner totals %,%,%,%',n,r,c,profit; END IF;
 PERFORM set_config('request.jwt.claims',json_build_object('sub',staff_id,'role','authenticated')::text,true);
 PERFORM set_config('request.jwt.claim.sub',staff_id::text,true);
 IF EXISTS(SELECT 1 FROM owner_sales_lines WHERE sale_id=sid) THEN RAISE EXCEPTION 'FAIL: staff saw the owner view'; END IF;
 PERFORM set_config('request.jwt.claims',json_build_object('sub',other_id,'role','authenticated')::text,true);
 PERFORM set_config('request.jwt.claim.sub',other_id::text,true);
 IF EXISTS(SELECT 1 FROM owner_sales_lines WHERE sale_id=sid) THEN RAISE EXCEPTION 'FAIL: another owner saw a sale'; END IF;
 RAISE EXCEPTION 'TEST PASSED';
END $$;

-- Price-only edits keep the customer name; renaming clears the obsolete translation. Always rolls back.
DO $$
DECLARE sid uuid; iid uuid; cid uuid; label text;
BEGIN
 PERFORM set_config('request.jwt.claims',json_build_object('sub',gen_random_uuid(),'role','authenticated')::text,true);
 PERFORM set_config('request.jwt.claim.sub',(current_setting('request.jwt.claims')::json->>'sub'),true);
 SET LOCAL ROLE authenticated;
 INSERT INTO customers(name) VALUES('ሙራድ') RETURNING id INTO cid;
 sid:=create_sale(current_date,'credit',cid,null,'[{"item_name":"Kalsey","quantity":1,"unit_price":100,"unit_cost":50}]'::jsonb);
 SELECT id INTO iid FROM sale_items WHERE sale_id=sid;
 UPDATE sale_items SET item_name_am='ካልሲይ' WHERE id=iid;
 PERFORM update_credit_debt_item(iid,'Kalsey',120);
 SELECT item_name_am INTO label FROM sale_items WHERE id=iid;
 IF label IS DISTINCT FROM 'ካልሲይ' THEN RAISE EXCEPTION 'FAIL: price-only edit lost translation'; END IF;
 PERFORM update_credit_debt_item(iid,'New item',120);
 SELECT item_name_am INTO label FROM sale_items WHERE id=iid;
 IF label IS NOT NULL THEN RAISE EXCEPTION 'FAIL: rename kept obsolete translation'; END IF;
 RAISE EXCEPTION 'TEST PASSED';
END $$;
