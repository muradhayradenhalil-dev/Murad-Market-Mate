ALTER TABLE public.customers ADD COLUMN balance_adjustment numeric NOT NULL DEFAULT 0;
ALTER TABLE public.customers ADD COLUMN balance_adjusted_on date;
CREATE OR REPLACE FUNCTION public.create_sale(p_sale_date date,p_payment_method text,p_customer_id uuid,p_note text,p_items jsonb,p_account_id uuid)
RETURNS uuid LANGUAGE plpgsql SET search_path TO public AS $$
DECLARE sid uuid; item jsonb; pid uuid; qty numeric; price numeric; cost numeric; amount numeric; pack numeric; total numeric:=0; bal numeric; lim numeric; adjustment numeric; acct uuid; prepared jsonb:='[]'::jsonb;
BEGIN
 IF auth.uid() IS NULL THEN RAISE EXCEPTION 'Not signed in'; END IF;
 IF p_items IS NULL OR jsonb_typeof(p_items)<>'array' OR jsonb_array_length(p_items)=0 THEN RAISE EXCEPTION 'A sale needs at least one item'; END IF;
 FOR item IN SELECT * FROM jsonb_array_elements(p_items) LOOP
  pid:=NULLIF(item->>'product_id','')::uuid;
  price:=round((item->>'unit_price')::numeric,2); cost:=round(COALESCE((item->>'unit_cost')::numeric,0),2);
  amount:=NULLIF(item->>'amount_birr','')::numeric;
  IF amount IS NOT NULL THEN
   amount:=round(amount,2); pack:=COALESCE(NULLIF(item->>'units_per_bulk','')::numeric,1);
   IF amount<=0 OR price<=0 OR pack<=0 THEN RAISE EXCEPTION 'Amount, price and package quantity must be above zero'; END IF;
   qty:=round(amount/price*pack,3); price:=price/pack;
  ELSE
   qty:=round((item->>'quantity')::numeric,3);
  END IF;
  IF qty IS NULL OR qty<=0 OR price IS NULL OR price<0 OR cost<0 OR COALESCE(btrim(item->>'item_name'),'')='' THEN RAISE EXCEPTION 'Invalid sale item'; END IF;
  IF pid IS NOT NULL AND NOT EXISTS(SELECT 1 FROM products WHERE id=pid AND user_id=shop_owner_id()) THEN RAISE EXCEPTION 'Product not found'; END IF;
  total:=total+COALESCE(amount,qty*price);
  prepared:=prepared||jsonb_build_array(item||jsonb_build_object('quantity',qty,'unit_price',price,'unit_cost',cost,'amount_birr',amount));
 END LOOP;
 IF p_payment_method='credit' THEN
  SELECT credit_limit, balance_adjustment INTO lim, adjustment FROM customers WHERE id=p_customer_id AND user_id=shop_owner_id() AND NOT archived FOR UPDATE;
  IF NOT FOUND THEN RAISE EXCEPTION 'Active customer not found'; END IF;
  SELECT COALESCE((SELECT SUM(COALESCE(si.line_total_birr,COALESCE(si.quantity_precise,si.quantity)*si.unit_price)) FROM sales s JOIN sale_items si ON si.sale_id=s.id WHERE s.customer_id=p_customer_id AND s.payment_method='credit'),0)-COALESCE((SELECT SUM(amount) FROM debt_payments WHERE customer_id=p_customer_id),0) INTO bal;
  IF COALESCE(lim,0)>0 AND bal+adjustment+total>lim THEN RAISE EXCEPTION 'Credit limit exceeded: % Br remaining',round(GREATEST(lim-bal-adjustment,0),2); END IF;
 END IF;
 IF p_payment_method IN ('bank','telebirr') AND p_account_id IS NOT NULL THEN
  SELECT id INTO acct FROM money_accounts WHERE id=p_account_id AND user_id=shop_owner_id() AND kind=p_payment_method;
  IF acct IS NULL THEN RAISE EXCEPTION 'Account not found'; END IF;
 END IF;
 INSERT INTO sales(sale_date,payment_method,customer_id,note,account_id) VALUES(COALESCE(p_sale_date,current_date),p_payment_method,CASE WHEN p_payment_method='credit' THEN p_customer_id ELSE NULL END,p_note,acct) RETURNING id INTO sid;
 FOR item IN SELECT * FROM jsonb_array_elements(prepared) LOOP
  pid:=NULLIF(item->>'product_id','')::uuid; qty:=(item->>'quantity')::numeric; price:=(item->>'unit_price')::numeric;
  INSERT INTO sale_items(sale_id,item_name,quantity,quantity_precise,unit_price,unit_cost,product_id,unit,line_total_birr)
  VALUES(sid,item->>'item_name',GREATEST(round(qty,2),0.01),qty,price,(item->>'unit_cost')::numeric,pid,NULLIF(item->>'unit',''),COALESCE(NULLIF(item->>'amount_birr','')::numeric,round(qty*price,2)));
  IF pid IS NOT NULL THEN INSERT INTO stock_movements(product_id,kind,quantity,sale_id,moved_on) VALUES(pid,'sale',-qty,sid,COALESCE(p_sale_date,current_date)); END IF;
 END LOOP;
 RETURN sid;
END $$;
CREATE OR REPLACE FUNCTION public.update_credit_debt_item(p_item_id uuid,p_item_name text,p_unit_price numeric)
RETURNS void LANGUAGE plpgsql SET search_path TO public AS $$
DECLARE cid uuid; qty numeric; lim numeric; other numeric; paid numeric; price numeric; adjustment numeric;
BEGIN
 IF auth.uid() IS NULL OR NOT shop_can('sales') OR NOT shop_can('credit') THEN RAISE EXCEPTION 'Not allowed'; END IF;
 IF COALESCE(btrim(p_item_name),'')='' OR p_unit_price IS NULL OR p_unit_price<0 THEN RAISE EXCEPTION 'Check the item name and price'; END IF;
 price:=round(p_unit_price,2);
 SELECT s.customer_id,COALESCE(i.quantity_precise,i.quantity) INTO cid,qty FROM sale_items i JOIN sales s ON s.id=i.sale_id WHERE i.id=p_item_id AND s.payment_method='credit' AND s.user_id=shop_owner_id();
 IF NOT FOUND THEN RAISE EXCEPTION 'Credit debt item not found'; END IF;
 SELECT credit_limit,balance_adjustment INTO lim,adjustment FROM customers WHERE id=cid FOR UPDATE;
 SELECT COALESCE(SUM(COALESCE(i.line_total_birr,COALESCE(i.quantity_precise,i.quantity)*i.unit_price)),0) INTO other FROM sales s JOIN sale_items i ON i.sale_id=s.id WHERE s.customer_id=cid AND s.payment_method='credit' AND i.id<>p_item_id;
 SELECT COALESCE(SUM(amount),0) INTO paid FROM debt_payments WHERE customer_id=cid;
 IF COALESCE(lim,0)>0 AND other+qty*price-paid+adjustment>lim THEN RAISE EXCEPTION 'Credit limit exceeded: % Br remaining',round(GREATEST(lim-(other-paid+adjustment),0),2); END IF;
 UPDATE sale_items SET item_name=btrim(p_item_name),unit_price=price,line_total_birr=round(qty*price,2) WHERE id=p_item_id;
END $$;

CREATE OR REPLACE FUNCTION public.set_customer_credit_balance(p_customer_id uuid,p_balance numeric)
RETURNS void LANGUAGE plpgsql SET search_path TO public AS $$
DECLARE base numeric; lim numeric;
BEGIN
 IF auth.uid() IS NULL OR NOT shop_can('credit') THEN RAISE EXCEPTION 'Credit access required'; END IF;
 IF p_balance IS NULL THEN RAISE EXCEPTION 'Balance required'; END IF;
 SELECT credit_limit INTO lim FROM customers WHERE id=p_customer_id AND user_id=shop_owner_id() FOR UPDATE;
 IF NOT FOUND THEN RAISE EXCEPTION 'Customer not found'; END IF;
 IF COALESCE(lim,0)>0 AND p_balance>lim THEN RAISE EXCEPTION 'Balance exceeds credit limit'; END IF;
 SELECT COALESCE((SELECT SUM(COALESCE(i.line_total_birr,COALESCE(i.quantity_precise,i.quantity)*i.unit_price)) FROM sales s JOIN sale_items i ON i.sale_id=s.id WHERE s.customer_id=p_customer_id AND s.payment_method='credit'),0)-COALESCE((SELECT SUM(amount) FROM debt_payments WHERE customer_id=p_customer_id),0) INTO base;
 UPDATE customers SET balance_adjustment=round(p_balance-base,2), balance_adjusted_on=(now() AT TIME ZONE 'Africa/Addis_Ababa')::date WHERE id=p_customer_id;
END $$;
REVOKE EXECUTE ON FUNCTION public.set_customer_credit_balance(uuid,numeric) FROM public,anon;
GRANT EXECUTE ON FUNCTION public.set_customer_credit_balance(uuid,numeric) TO authenticated,service_role;
