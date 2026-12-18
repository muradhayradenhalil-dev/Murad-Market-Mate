ALTER TABLE public.customers ADD COLUMN credit_due_on date;
CREATE INDEX customers_credit_due_idx ON public.customers(user_id,credit_due_on) WHERE credit_due_on IS NOT NULL;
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
  SELECT COALESCE((SELECT SUM(COALESCE(si.line_total_birr,COALESCE(si.quantity_precise,si.quantity)*si.unit_price)) FROM sales s JOIN sale_items si ON si.sale_id=s.id WHERE s.customer_id=p_customer_id AND s.payment_method='credit'),0)-COALESCE((SELECT SUM(dp.amount) FROM debt_payments dp WHERE dp.customer_id=p_customer_id),0) INTO bal;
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

CREATE OR REPLACE FUNCTION public.customer_credit_deadlines(p_today date,p_owner uuid)
RETURNS TABLE(customer_id uuid,customer_name text,due_on date,balance numeric)
LANGUAGE sql STABLE SET search_path TO public AS $$
 SELECT c.id,c.name,c.credit_due_on,
   COALESCE((SELECT SUM(COALESCE(i.line_total_birr,COALESCE(i.quantity_precise,i.quantity)*i.unit_price)) FROM sales s JOIN sale_items i ON i.sale_id=s.id WHERE s.customer_id=c.id AND s.payment_method='credit'),0)
   -COALESCE((SELECT SUM(dp.amount) FROM debt_payments dp WHERE dp.customer_id=c.id),0)+c.balance_adjustment AS balance
 FROM customers c WHERE c.user_id=p_owner AND NOT c.archived AND c.credit_due_on IS NOT NULL AND c.credit_due_on<=p_today+3
 AND COALESCE((SELECT SUM(COALESCE(i.line_total_birr,COALESCE(i.quantity_precise,i.quantity)*i.unit_price)) FROM sales s JOIN sale_items i ON i.sale_id=s.id WHERE s.customer_id=c.id AND s.payment_method='credit'),0)
   -COALESCE((SELECT SUM(dp.amount) FROM debt_payments dp WHERE dp.customer_id=c.id),0)+c.balance_adjustment>0
 ORDER BY c.credit_due_on,c.id
$$;
REVOKE EXECUTE ON FUNCTION public.customer_credit_deadlines(date,uuid) FROM public,anon;
GRANT EXECUTE ON FUNCTION public.customer_credit_deadlines(date,uuid) TO authenticated,service_role;
