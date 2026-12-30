-- Explicit definitions preserve the tested guards without text-replacement assumptions.
CREATE OR REPLACE FUNCTION public.save_sale(p_sale_id uuid, p_request_id uuid, p_sale_date date, p_payment_method text, p_customer_id uuid, p_note text, p_items jsonb, p_account_id uuid DEFAULT NULL::uuid)
 RETURNS uuid
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
 DECLARE sid uuid; item jsonb; iid uuid; pid uuid; qty numeric; price numeric; cost numeric; amount numeric; pack numeric; total numeric:=0; bal numeric; lim numeric; adjustment numeric; acct uuid; prepared jsonb:='[]'; keep_ids uuid[]:='{}'; old_customer uuid; BEGIN
 IF auth.uid() IS NULL OR NOT shop_can('sales') OR NOT shop_can_write() THEN RAISE EXCEPTION 'Sales write access required'; END IF;
 IF p_request_id IS NOT NULL AND p_sale_id IS NULL THEN PERFORM pg_advisory_xact_lock(hashtextextended(shop_owner_id()::text||p_request_id::text,0)); SELECT id INTO sid FROM sales WHERE user_id=shop_owner_id() AND client_request_id=p_request_id; IF FOUND THEN RETURN sid; END IF; END IF;
 IF p_sale_id IS NOT NULL THEN SELECT id,customer_id INTO sid,old_customer FROM sales WHERE id=p_sale_id AND user_id=shop_owner_id() FOR UPDATE; IF NOT FOUND THEN RAISE EXCEPTION 'Sale not found'; END IF; END IF;
 IF p_items IS NULL OR jsonb_typeof(p_items)<>'array' OR jsonb_array_length(p_items)=0 THEN RAISE EXCEPTION 'A sale needs at least one item'; END IF;
 IF p_payment_method NOT IN ('cash','telebirr','bank','credit') THEN RAISE EXCEPTION 'Invalid payment method'; END IF;
 IF p_payment_method='credit' AND NOT shop_can('credit') THEN RAISE EXCEPTION 'Credit access required'; END IF;
 IF p_sale_id IS NOT NULL AND EXISTS(SELECT 1 FROM payment_allocations a JOIN sale_items i ON i.id=a.sale_item_id WHERE i.sale_id=sid) AND (p_payment_method<>'credit' OR p_customer_id IS DISTINCT FROM old_customer) THEN RAISE EXCEPTION 'This sale has allocated repayments; keep its customer and credit method'; END IF;
 FOR item IN SELECT * FROM jsonb_array_elements(p_items) LOOP
  iid:=nullif(item->>'id','')::uuid; pid:=nullif(item->>'product_id','')::uuid;
  IF (item->>'unit_price')::numeric<0 OR coalesce((item->>'unit_cost')::numeric,0)<0 OR coalesce(nullif(item->>'line_total_birr','')::numeric,0)<0 THEN RAISE EXCEPTION 'Enter a nonnegative price and amount'; END IF;
  price:=round((item->>'unit_price')::numeric,2); cost:=round(coalesce((item->>'unit_cost')::numeric,0),2); amount:=nullif(item->>'amount_birr','')::numeric;
  IF amount IS NOT NULL THEN amount:=round(amount,2); pack:=coalesce(nullif(item->>'units_per_bulk','')::numeric,1); IF amount<=0 OR price<=0 OR pack<=0 THEN RAISE EXCEPTION 'Invalid amount or package'; END IF; qty:=round(amount/price*pack,3); price:=price/pack;
  ELSE qty:=round((item->>'quantity')::numeric,3); amount:=nullif(item->>'line_total_birr','')::numeric; END IF;
  IF qty IS NULL OR qty<=0 OR price IS NULL OR price<0 OR cost<0 OR coalesce(btrim(item->>'item_name'),'')='' THEN RAISE EXCEPTION 'Invalid sale item'; END IF;
  IF iid IS NOT NULL AND NOT EXISTS(SELECT 1 FROM sale_items WHERE id=iid AND sale_id=sid) THEN RAISE EXCEPTION 'Item does not belong to this sale'; END IF;
  IF iid=ANY(keep_ids) THEN RAISE EXCEPTION 'Duplicate sale item'; END IF;
  IF iid IS NOT NULL THEN keep_ids:=array_append(keep_ids,iid); END IF;
  IF pid IS NOT NULL AND NOT EXISTS(SELECT 1 FROM products WHERE id=pid AND user_id=shop_owner_id()) THEN RAISE EXCEPTION 'Product not found'; END IF;
  IF NOT shop_can('profit') THEN IF iid IS NOT NULL THEN SELECT i.unit_cost INTO cost FROM public.sale_items i WHERE i.id=iid AND i.sale_id=sid; ELSIF pid IS NOT NULL THEN SELECT p.unit_cost INTO cost FROM public.products p WHERE p.id=pid AND p.user_id=shop_owner_id(); END IF; END IF;
  amount:=round(coalesce(amount,qty*price),2);
  IF qty::text IN ('NaN','Infinity','-Infinity') OR price::text IN ('NaN','Infinity','-Infinity') OR cost::text IN ('NaN','Infinity','-Infinity') OR amount::text IN ('NaN','Infinity','-Infinity') OR amount<0 THEN RAISE EXCEPTION 'Enter a valid quantity, price and amount'; END IF;
  total:=total+amount;
  IF iid IS NOT NULL AND coalesce((SELECT sum(a.amount) FROM payment_allocations a WHERE a.sale_item_id=iid),0)>amount THEN RAISE EXCEPTION 'Item total cannot be below its allocated repayments'; END IF;
  prepared:=prepared||jsonb_build_array(item||jsonb_build_object('quantity',qty,'unit_price',price,'unit_cost',cost,'line_total_birr',amount));
 END LOOP;
 IF p_sale_id IS NOT NULL AND EXISTS(SELECT 1 FROM sale_items i JOIN payment_allocations a ON a.sale_item_id=i.id WHERE i.sale_id=sid AND NOT i.id=ANY(keep_ids)) THEN RAISE EXCEPTION 'Cannot remove an item with allocated repayments'; END IF;
 IF p_payment_method='credit' THEN
  PERFORM id FROM customers WHERE id IN (p_customer_id,old_customer) ORDER BY id FOR UPDATE;
  SELECT credit_limit,balance_adjustment INTO lim,adjustment FROM customers WHERE id=p_customer_id AND user_id=shop_owner_id() AND NOT archived;
  IF NOT FOUND THEN RAISE EXCEPTION 'Active customer not found'; END IF;
  SELECT coalesce((SELECT sum(coalesce(i.line_total_birr,round(coalesce(i.quantity_precise,i.quantity)*i.unit_price,2))) FROM sales s JOIN sale_items i ON i.sale_id=s.id WHERE s.customer_id=p_customer_id AND s.payment_method='credit' AND (p_sale_id IS NULL OR s.id<>p_sale_id)),0)-coalesce((SELECT sum(dp.amount) FROM public.debt_payments dp WHERE dp.customer_id=p_customer_id),0) INTO bal;
  IF coalesce(lim,0)>0 AND bal+adjustment+total>lim THEN RAISE EXCEPTION 'Credit limit exceeded: % Br remaining',round(greatest(lim-bal-adjustment,0),2); END IF;
 END IF;
 IF p_payment_method IN ('bank','telebirr') AND p_account_id IS NOT NULL THEN SELECT id INTO acct FROM money_accounts WHERE id=p_account_id AND user_id=shop_owner_id() AND kind=p_payment_method; IF NOT FOUND THEN RAISE EXCEPTION 'Account not found'; END IF; END IF;
 IF p_sale_id IS NULL THEN INSERT INTO sales(sale_date,payment_method,customer_id,note,account_id,client_request_id) VALUES(coalesce(p_sale_date,current_date),p_payment_method,CASE WHEN p_payment_method='credit' THEN p_customer_id END,p_note,acct,p_request_id) RETURNING id INTO sid;
 ELSE UPDATE sales SET sale_date=p_sale_date,payment_method=p_payment_method,customer_id=CASE WHEN p_payment_method='credit' THEN p_customer_id END,note=p_note,account_id=acct WHERE id=sid; DELETE FROM sale_items WHERE sale_id=sid AND NOT id=ANY(keep_ids); END IF;
 FOR item IN SELECT * FROM jsonb_array_elements(prepared) LOOP
  iid:=nullif(item->>'id','')::uuid; pid:=nullif(item->>'product_id','')::uuid; qty:=(item->>'quantity')::numeric;
  IF iid IS NULL THEN INSERT INTO sale_items(sale_id,item_name,quantity,quantity_precise,unit_price,unit_cost,product_id,unit,line_total_birr) VALUES(sid,btrim(item->>'item_name'),greatest(round(qty,2),0.01),qty,(item->>'unit_price')::numeric,(item->>'unit_cost')::numeric,pid,nullif(item->>'unit',''),(item->>'line_total_birr')::numeric);
  ELSE UPDATE sale_items SET item_name=btrim(item->>'item_name'),quantity=greatest(round(qty,2),0.01),quantity_precise=qty,unit_price=(item->>'unit_price')::numeric,unit_cost=(item->>'unit_cost')::numeric,product_id=pid,unit=nullif(item->>'unit',''),line_total_birr=(item->>'line_total_birr')::numeric WHERE id=iid; END IF;
 END LOOP;
 RETURN sid; END $function$;

CREATE OR REPLACE FUNCTION public.set_customer_credit_balance(p_customer_id uuid, p_balance numeric)
 RETURNS void
 LANGUAGE plpgsql
 SET search_path TO 'public'
AS $function$
DECLARE base numeric; lim numeric;
BEGIN
 IF auth.uid() IS NULL OR NOT shop_can('credit') THEN RAISE EXCEPTION 'Credit access required'; END IF;
 IF p_balance IS NULL THEN RAISE EXCEPTION 'Balance required'; END IF;
 SELECT credit_limit INTO lim FROM customers WHERE id=p_customer_id AND user_id=shop_owner_id() FOR UPDATE;
 IF NOT FOUND THEN RAISE EXCEPTION 'Customer not found'; END IF;
 IF COALESCE(lim,0)>0 AND p_balance>lim THEN RAISE EXCEPTION 'Balance exceeds credit limit'; END IF;
 SELECT COALESCE((SELECT SUM(COALESCE(i.line_total_birr,round(COALESCE(i.quantity_precise,i.quantity)*i.unit_price,2))) FROM sales s JOIN sale_items i ON i.sale_id=s.id WHERE s.customer_id=p_customer_id AND s.payment_method='credit'),0)-COALESCE((SELECT SUM(amount) FROM debt_payments WHERE customer_id=p_customer_id),0) INTO base;
 UPDATE customers SET balance_adjustment=round(p_balance-base,2), balance_adjusted_on=(now() AT TIME ZONE 'Africa/Addis_Ababa')::date WHERE id=p_customer_id;
END $function$;

CREATE OR REPLACE FUNCTION public.update_credit_debt_item(p_item_id uuid, p_item_name text, p_unit_price numeric)
 RETURNS void
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
DECLARE cid uuid; qty numeric; lim numeric; other numeric; paid numeric; price numeric; adjustment numeric;
BEGIN
 IF auth.uid() IS NULL OR NOT shop_can('sales') OR NOT shop_can('credit') OR NOT shop_can_write() THEN RAISE EXCEPTION 'Not allowed'; END IF;
 IF COALESCE(btrim(p_item_name),'')='' OR p_unit_price IS NULL OR p_unit_price<0 THEN RAISE EXCEPTION 'Check the item name and price'; END IF;
 IF p_unit_price::text IN ('NaN','Infinity','-Infinity') THEN RAISE EXCEPTION 'Enter a valid price'; END IF;
 price:=round(p_unit_price,2);
 SELECT s.customer_id,COALESCE(i.quantity_precise,i.quantity) INTO cid,qty FROM sale_items i JOIN sales s ON s.id=i.sale_id WHERE i.id=p_item_id AND s.payment_method='credit' AND s.user_id=shop_owner_id();
 IF NOT FOUND THEN RAISE EXCEPTION 'Credit debt item not found'; END IF;
 SELECT credit_limit,balance_adjustment INTO lim,adjustment FROM customers WHERE id=cid AND user_id=shop_owner_id() FOR UPDATE;
 SELECT COALESCE(SUM(COALESCE(i.line_total_birr,round(COALESCE(i.quantity_precise,i.quantity)*i.unit_price,2))),0) INTO other FROM sales s JOIN sale_items i ON i.sale_id=s.id WHERE s.customer_id=cid AND s.payment_method='credit' AND i.id<>p_item_id;
 SELECT COALESCE(SUM(dp.amount),0) INTO paid FROM debt_payments dp WHERE dp.customer_id=cid;
 IF COALESCE(lim,0)>0 AND other+round(qty*price,2)-paid+adjustment>lim THEN RAISE EXCEPTION 'Credit limit exceeded: % Br remaining',round(GREATEST(lim-(other-paid+adjustment),0),2); END IF;
 UPDATE sale_items SET item_name=btrim(p_item_name),unit_price=price,line_total_birr=round(qty*price,2) WHERE id=p_item_id;
END $function$
;
