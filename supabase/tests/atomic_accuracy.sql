-- All test rows roll back, including successful sale/stock writes.
DO $$
DECLARE owner uuid:=gen_random_uuid(); pid uuid; gram uuid; cid uuid; other uuid; sid uuid; iid uuid; second uuid; pay uuid; bank uuid; rid uuid:=gen_random_uuid(); item jsonb; q numeric; n integer; failed boolean; x text;
BEGIN
 PERFORM set_config('request.jwt.claims',json_build_object('sub',owner,'role','authenticated')::text,true);
 SET LOCAL ROLE authenticated;
 INSERT INTO public.products(name,unit,unit_price,unit_cost) VALUES('Atomic sugar','kg',100,50) RETURNING id INTO pid;
 INSERT INTO public.stock_movements(product_id,kind,quantity) VALUES(pid,'in',100);
 INSERT INTO public.products(name,unit,unit_price,unit_cost) VALUES('Atomic grams','g',0.30,0.10) RETURNING id INTO gram;
 INSERT INTO public.stock_movements(product_id,kind,quantity) VALUES(gram,'in',1000);
 INSERT INTO public.customers(name,credit_limit) VALUES('Atomic customer',1000) RETURNING id INTO cid;
 INSERT INTO public.customers(name,credit_limit) VALUES('Other customer',1000) RETURNING id INTO other;
 INSERT INTO public.money_accounts(name,kind,opening_balance) VALUES('Atomic bank','bank',0) RETURNING id INTO bank;
 item:=jsonb_build_object('product_id',pid,'item_name','Atomic sugar','unit_price',100,'unit_cost',50,'unit','kg');
 -- Rounded weight, cent price, explicit cent amount, and retry id.
 sid:=public.save_sale(NULL,rid,current_date-400,'credit',cid,NULL,jsonb_build_array(item||jsonb_build_object('quantity',1.23456)),NULL);
 IF (SELECT stock FROM public.products WHERE id=pid)<>98.765 OR (SELECT line_total_birr FROM public.sale_items WHERE sale_id=sid)<>123.50 THEN RAISE EXCEPTION 'FAIL: weight preview/save'; END IF;
 IF public.save_sale(NULL,rid,current_date,'credit',cid,NULL,jsonb_build_array(item||jsonb_build_object('quantity',1.23456)),NULL)<>sid OR (SELECT stock FROM public.products WHERE id=pid)<>98.765 THEN RAISE EXCEPTION 'FAIL: duplicate retry'; END IF;
 SELECT id INTO iid FROM public.sale_items WHERE sale_id=sid;
 pay:=public.record_debt_payment(cid,20.005,'bank',current_date,NULL,bank,jsonb_build_array(jsonb_build_object('item_id',iid,'amount',20.01)));
 IF (SELECT amount FROM public.debt_payments WHERE id=pay)<>20.01 OR (SELECT amount FROM public.account_transactions WHERE debt_payment_id=pay)<>20.01 THEN RAISE EXCEPTION 'FAIL: payment cent/wallet'; END IF;
 IF (SELECT sum(line_total_birr) FROM public.sale_items WHERE sale_id=sid)-(SELECT sum(amount) FROM public.debt_payments WHERE customer_id=cid)<>103.49 THEN RAISE EXCEPTION 'FAIL: customer debt'; END IF;
 failed:=false; BEGIN UPDATE public.debt_payments SET amount=10 WHERE id=pay; EXCEPTION WHEN raise_exception THEN failed:=true; END;
 IF NOT failed OR (SELECT amount FROM public.debt_payments WHERE id=pay)<>20.01 THEN RAISE EXCEPTION 'FAIL: allocated payment reduction'; END IF;
 failed:=false; BEGIN UPDATE public.debt_payments SET customer_id=other WHERE id=pay; EXCEPTION WHEN raise_exception THEN failed:=true; END;
 IF NOT failed THEN RAISE EXCEPTION 'FAIL: allocated payment customer'; END IF;
 failed:=false; BEGIN PERFORM public.update_credit_debt_item(iid,'Atomic sugar',1); EXCEPTION WHEN raise_exception THEN failed:=true; END;
 IF NOT failed OR (SELECT line_total_birr FROM public.sale_items WHERE id=iid)<>123.50 THEN RAISE EXCEPTION 'FAIL: allocated item reduction'; END IF;
 failed:=false; BEGIN DELETE FROM public.sale_items WHERE id=iid; EXCEPTION WHEN raise_exception THEN failed:=true; END;
 IF NOT failed THEN RAISE EXCEPTION 'FAIL: direct item delete'; END IF;
 -- Old edit with allocated repayments preserves those payments and updates stock/credit together.
 PERFORM public.save_sale(sid,NULL,current_date-401,'credit',cid,NULL,jsonb_build_array(item||jsonb_build_object('id',iid,'quantity',2)),NULL);
 IF (SELECT stock FROM public.products WHERE id=pid)<>98 OR (SELECT line_total_birr FROM public.sale_items WHERE id=iid)<>200 THEN RAISE EXCEPTION 'FAIL: old edit'; END IF;
 -- Failed credit and a failure late inside the stock trigger leave the old sale untouched.
 failed:=false; BEGIN PERFORM public.save_sale(sid,NULL,current_date,'credit',cid,NULL,jsonb_build_array(item||jsonb_build_object('id',iid,'quantity',20)),NULL); EXCEPTION WHEN raise_exception THEN failed:=true; END;
 IF NOT failed OR (SELECT stock FROM public.products WHERE id=pid)<>98 OR (SELECT line_total_birr FROM public.sale_items WHERE id=iid)<>200 THEN RAISE EXCEPTION 'FAIL: failed credit rollback'; END IF;
 failed:=false; BEGIN PERFORM public.save_sale(NULL,gen_random_uuid(),current_date,'bank',NULL,NULL,jsonb_build_array(item||jsonb_build_object('quantity',9999999999,'unit_price',0.01)),bank); EXCEPTION WHEN numeric_value_out_of_range THEN failed:=true; END;
 IF NOT failed OR (SELECT stock FROM public.products WHERE id=pid)<>98 OR (SELECT count(*) FROM public.sales)<>1 OR EXISTS(SELECT 1 FROM public.account_transactions WHERE sale_id IS NOT NULL) THEN RAISE EXCEPTION 'FAIL: late stock failure rollback'; END IF;
 -- Delete reverses credit and stock; repayment stays as customer credit, not extra revenue.
 DELETE FROM public.sales WHERE id=sid;
 IF (SELECT stock FROM public.products WHERE id=pid)<>100 OR EXISTS(SELECT 1 FROM public.payment_allocations WHERE payment_id=pay) OR NOT EXISTS(SELECT 1 FROM public.debt_payments WHERE id=pay) THEN RAISE EXCEPTION 'FAIL: delete reversal'; END IF;
 DELETE FROM public.debt_payments WHERE id=pay;
 IF EXISTS(SELECT 1 FROM public.account_transactions WHERE debt_payment_id=pay) THEN RAISE EXCEPTION 'FAIL: payment delete wallet'; END IF;
 -- Removing one bank-sale line recomputes wallet and stock, then deleting clears both.
 sid:=public.save_sale(NULL,gen_random_uuid(),current_date,'bank',NULL,NULL,jsonb_build_array(item||jsonb_build_object('quantity',1),item||jsonb_build_object('quantity',2)),bank);
 SELECT id INTO iid FROM public.sale_items WHERE sale_id=sid ORDER BY quantity LIMIT 1;
 PERFORM public.save_sale(sid,NULL,current_date-400,'bank',NULL,NULL,jsonb_build_array(item||jsonb_build_object('id',iid,'quantity',1)),bank);
 IF (SELECT amount FROM public.account_transactions WHERE sale_id=sid)<>100 OR (SELECT stock FROM public.products WHERE id=pid)<>99 THEN RAISE EXCEPTION 'FAIL: remove line wallet/stock'; END IF;
 DELETE FROM public.sales WHERE id=sid;
 IF EXISTS(SELECT 1 FROM public.account_transactions WHERE sale_id=sid) OR (SELECT stock FROM public.products WHERE id=pid)<>100 THEN RAISE EXCEPTION 'FAIL: bank delete reversal'; END IF;
 -- Amount-based sales preserve received Birr rather than recomputing from approximate weights.
 sid:=public.save_sale(NULL,gen_random_uuid(),current_date,'cash',NULL,NULL,jsonb_build_array(item||jsonb_build_object('amount_birr',100.005,'unit_price',120.004)),NULL);
 IF (SELECT quantity_precise FROM public.sale_items WHERE sale_id=sid)<>0.833 OR (SELECT line_total_birr FROM public.sale_items WHERE sale_id=sid)<>100.01 THEN RAISE EXCEPTION 'FAIL: amount rounding'; END IF;
 DELETE FROM public.sales WHERE id=sid;
 sid:=public.save_sale(NULL,gen_random_uuid(),current_date,'cash',NULL,NULL,jsonb_build_array(item||jsonb_build_object('quantity',1,'line_total_birr',1.005)),NULL);
 IF (SELECT line_total_birr FROM public.sale_items WHERE sale_id=sid)<>1.01 THEN RAISE EXCEPTION 'FAIL: explicit total cent rounding'; END IF;
 DELETE FROM public.sales WHERE id=sid;
 sid:=public.save_sale(NULL,gen_random_uuid(),current_date,'cash',NULL,NULL,jsonb_build_array(jsonb_build_object('product_id',gram,'item_name','Atomic grams','unit','g','quantity',335,'unit_price',0.30,'unit_cost',0.10)),NULL);
 IF (SELECT stock FROM public.products WHERE id=gram)<>665 OR (SELECT line_total_birr FROM public.sale_items WHERE sale_id=sid)<>100.50 THEN RAISE EXCEPTION 'FAIL: grams'; END IF;
 DELETE FROM public.sales WHERE id=sid;
 -- Zero, negative, nonfinite and sub-precision values fail, without changing stock.
 FOREACH x IN ARRAY ARRAY['0','-1','0.0004','"NaN"'] LOOP
  failed:=false; BEGIN PERFORM public.save_sale(NULL,gen_random_uuid(),current_date,'cash',NULL,NULL,jsonb_build_array(item||jsonb_build_object('quantity',x::jsonb)),NULL); EXCEPTION WHEN OTHERS THEN failed:=true; END;
  IF NOT failed THEN RAISE EXCEPTION 'FAIL: invalid quantity %',x; END IF;
 END LOOP;
 FOREACH x IN ARRAY ARRAY['-1','-0.001','"NaN"'] LOOP
  failed:=false; BEGIN PERFORM public.save_sale(NULL,gen_random_uuid(),current_date,'cash',NULL,NULL,jsonb_build_array(item||jsonb_build_object('quantity',1,'unit_price',x::jsonb)),NULL); EXCEPTION WHEN OTHERS THEN failed:=true; END;
  IF NOT failed THEN RAISE EXCEPTION 'FAIL: invalid price %',x; END IF;
 END LOOP;
 FOR q IN SELECT unnest(ARRAY[0,-1]::numeric[]) LOOP
  failed:=false; BEGIN PERFORM public.record_debt_payment(cid,q,'cash',current_date,NULL,NULL,'[]'); EXCEPTION WHEN OTHERS THEN failed:=true; END;
  IF NOT failed THEN RAISE EXCEPTION 'FAIL: invalid payment %',q; END IF;
 END LOOP;
 IF (SELECT stock FROM public.products WHERE id=pid)<>100 THEN RAISE EXCEPTION 'FAIL: invalid input changed stock'; END IF;
 -- A credit item edit compares the rounded line, not the fractional-cent product.
 UPDATE public.customers SET credit_limit=1 WHERE id=cid;
 sid:=public.save_sale(NULL,gen_random_uuid(),current_date,'credit',cid,NULL,jsonb_build_array(item||jsonb_build_object('quantity',0.251,'unit_price',3)),NULL);
 SELECT id INTO iid FROM public.sale_items WHERE sale_id=sid;
 PERFORM public.update_credit_debt_item(iid,'Atomic sugar',4);
 IF (SELECT line_total_birr FROM public.sale_items WHERE id=iid)<>1 THEN RAISE EXCEPTION 'FAIL: rounded limit edit'; END IF;
 DELETE FROM public.sales WHERE id=sid;
 -- Legacy half-cent lines must count separately rounded values at the limit.
 UPDATE public.customers SET credit_limit=2.02 WHERE id=cid;
 sid:=public.save_sale(NULL,gen_random_uuid(),current_date,'credit',cid,NULL,jsonb_build_array(item||jsonb_build_object('quantity',0.335,'unit_price',3),item||jsonb_build_object('quantity',0.335,'unit_price',3)),NULL);
 RESET ROLE;
 UPDATE public.sale_items SET line_total_birr=NULL WHERE sale_id=sid;
 SET LOCAL ROLE authenticated;
 failed:=false; BEGIN PERFORM public.save_sale(NULL,gen_random_uuid(),current_date,'credit',cid,NULL,jsonb_build_array(item||jsonb_build_object('quantity',1,'unit_price',0.01)),NULL); EXCEPTION WHEN raise_exception THEN failed:=true; END;
 IF NOT failed THEN RAISE EXCEPTION 'FAIL: legacy fractional-cent limit'; END IF;
 DELETE FROM public.sales WHERE id=sid;
 -- Very large supported totals save exactly; overflow is refused atomically.
 sid:=public.save_sale(NULL,gen_random_uuid(),current_date,'cash',NULL,NULL,jsonb_build_array(item||jsonb_build_object('quantity',99999,'unit_price',99999.99)),NULL);
 IF (SELECT line_total_birr FROM public.sale_items WHERE sale_id=sid)<>9999899000.01 THEN RAISE EXCEPTION 'FAIL: large total'; END IF;
 DELETE FROM public.sales WHERE id=sid;
 IF (SELECT stock FROM public.products WHERE id=pid)<>100 OR EXISTS(SELECT 1 FROM public.stock_reconciliation() WHERE product_id IN(pid,gram)) THEN RAISE EXCEPTION 'FAIL: final stock reconciliation'; END IF;
 SET CONSTRAINTS ALL IMMEDIATE;
 IF NOT EXISTS(SELECT 1 FROM public.record_history WHERE action='deleted' AND record_type='sale') THEN RAISE EXCEPTION 'FAIL: delete audit'; END IF;
 RAISE EXCEPTION 'TEST PASSED: atomic rollback, retry, debt, kg/grams, cent rounding, allocation edits, old sale edits/deletes, wallet reversal, invalid and large values';
END $$;
