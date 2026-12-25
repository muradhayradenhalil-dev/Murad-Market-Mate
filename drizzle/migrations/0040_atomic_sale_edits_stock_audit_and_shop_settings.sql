ALTER TABLE public.sales ADD COLUMN client_request_id uuid;
CREATE UNIQUE INDEX sales_request_once ON public.sales(user_id,client_request_id) WHERE client_request_id IS NOT NULL;
ALTER TABLE public.shop_profile ADD COLUMN default_credit_limit numeric DEFAULT 5000 NOT NULL, ADD COLUMN backup_frequency text DEFAULT 'off' NOT NULL, ADD COLUMN last_backup_at timestamptz;
ALTER TABLE public.shop_profile ADD CONSTRAINT shop_default_limit_nonnegative CHECK(default_credit_limit>=0), ADD CONSTRAINT shop_backup_frequency CHECK(backup_frequency IN ('off','daily','weekly'));
ALTER TABLE public.personal_loans ADD COLUMN customer_id uuid REFERENCES public.customers(id);
CREATE INDEX personal_loans_customer_idx ON public.personal_loans(customer_id);
CREATE TABLE public.reorder_items(id uuid PRIMARY KEY DEFAULT gen_random_uuid(), user_id uuid NOT NULL DEFAULT public.shop_owner_id(), name text NOT NULL, created_at timestamptz NOT NULL DEFAULT now());
CREATE INDEX reorder_items_owner_idx ON public.reorder_items(user_id,created_at DESC);
GRANT SELECT,INSERT,UPDATE,DELETE ON public.reorder_items TO authenticated; GRANT ALL ON public.reorder_items TO service_role;
ALTER TABLE public.reorder_items ENABLE ROW LEVEL SECURITY;
CREATE POLICY reorder_read ON public.reorder_items FOR SELECT TO authenticated USING(user_id=(select public.shop_owner_id()));
CREATE POLICY reorder_insert ON public.reorder_items FOR INSERT TO authenticated WITH CHECK(user_id=(select public.shop_owner_id()) AND (select public.shop_can('stock')));
CREATE POLICY reorder_update ON public.reorder_items FOR UPDATE TO authenticated USING(user_id=(select public.shop_owner_id()) AND (select public.shop_can('stock'))) WITH CHECK(user_id=(select public.shop_owner_id()) AND (select public.shop_can('stock')));
CREATE POLICY reorder_delete ON public.reorder_items FOR DELETE TO authenticated USING(user_id=(select public.shop_owner_id()) AND (select public.shop_can('stock')));
CREATE TABLE public.shop_role_permissions(owner_id uuid NOT NULL DEFAULT auth.uid(), role text NOT NULL, see_profit boolean NOT NULL DEFAULT false, see_credit boolean NOT NULL DEFAULT true, edit_stock boolean NOT NULL DEFAULT false, delete_records boolean NOT NULL DEFAULT false, PRIMARY KEY(owner_id,role));
GRANT SELECT,INSERT,UPDATE,DELETE ON public.shop_role_permissions TO authenticated; GRANT ALL ON public.shop_role_permissions TO service_role;
ALTER TABLE public.shop_role_permissions ENABLE ROW LEVEL SECURITY;
CREATE POLICY role_permissions_read ON public.shop_role_permissions FOR SELECT TO authenticated USING(owner_id=(select public.shop_owner_id()));
CREATE POLICY role_permissions_insert ON public.shop_role_permissions FOR INSERT TO authenticated WITH CHECK(owner_id=(select auth.uid()) AND (select public.shop_role())='owner' AND role IN ('manager','cashier','stock','viewer'));
CREATE POLICY role_permissions_update ON public.shop_role_permissions FOR UPDATE TO authenticated USING(owner_id=(select auth.uid()) AND (select public.shop_role())='owner') WITH CHECK(owner_id=(select auth.uid()) AND (select public.shop_role())='owner' AND role IN ('manager','cashier','stock','viewer'));
CREATE POLICY role_permissions_delete ON public.shop_role_permissions FOR DELETE TO authenticated USING(owner_id=(select auth.uid()) AND (select public.shop_role())='owner');
ALTER TABLE public.shop_members DROP CONSTRAINT shop_members_role_check;
ALTER TABLE public.shop_members ADD CONSTRAINT shop_members_role_check CHECK(role IN ('manager','cashier','stock','viewer'));
CREATE OR REPLACE FUNCTION public.shop_can(area text) RETURNS boolean LANGUAGE sql STABLE SECURITY DEFINER SET search_path=public AS $$
 SELECT CASE WHEN auth.uid() IS NULL THEN false WHEN public.shop_role()='owner' THEN true
 WHEN area='admin' THEN false
 WHEN area='profit' THEN coalesce((SELECT see_profit FROM shop_role_permissions WHERE owner_id=public.shop_owner_id() AND role=public.shop_role()),false)
 WHEN area='credit' THEN public.shop_role() IN ('manager','cashier','viewer') AND coalesce((SELECT see_credit FROM shop_role_permissions WHERE owner_id=public.shop_owner_id() AND role=public.shop_role()),true)
 WHEN area='stock' THEN coalesce((SELECT edit_stock FROM shop_role_permissions WHERE owner_id=public.shop_owner_id() AND role=public.shop_role()), public.shop_role() IN ('manager','stock')) AND public.shop_role()<>'viewer'
 ELSE CASE public.shop_role() WHEN 'manager' THEN true WHEN 'viewer' THEN true WHEN 'cashier' THEN area='sales' ELSE false END END
$$;
CREATE OR REPLACE FUNCTION public.shop_can_write() RETURNS boolean LANGUAGE sql STABLE SECURITY DEFINER SET search_path=public AS $$ SELECT auth.uid() IS NOT NULL AND public.shop_role()<>'viewer' $$;
CREATE OR REPLACE FUNCTION public.shop_can_delete() RETURNS boolean LANGUAGE sql STABLE SECURITY DEFINER SET search_path=public AS $$ SELECT CASE WHEN auth.uid() IS NULL THEN false WHEN public.shop_role()='owner' THEN true WHEN public.shop_role()='viewer' THEN false ELSE coalesce((SELECT delete_records FROM shop_role_permissions WHERE owner_id=public.shop_owner_id() AND role=public.shop_role()),public.shop_role() IN ('manager','cashier','stock')) END $$;
REVOKE ALL ON FUNCTION public.shop_can_write(),public.shop_can_delete() FROM PUBLIC,anon; GRANT EXECUTE ON FUNCTION public.shop_can_write(),public.shop_can_delete() TO authenticated,service_role;
DO $$ DECLARE p record; base text; BEGIN
 FOR p IN SELECT * FROM pg_policies WHERE schemaname='public' AND tablename NOT IN ('shop_members','shop_profile','shop_role_permissions','push_devices') LOOP
  IF p.cmd='ALL' THEN
   EXECUTE format('DROP POLICY %I ON public.%I',p.policyname,p.tablename);
   EXECUTE format('CREATE POLICY %I ON public.%I FOR SELECT TO authenticated USING (%s)',p.policyname||' read',p.tablename,coalesce(p.qual,'true'));
   EXECUTE format('CREATE POLICY %I ON public.%I FOR INSERT TO authenticated WITH CHECK ((%s) AND (select public.shop_can_write()))',p.policyname||' insert',p.tablename,coalesce(p.with_check,p.qual,'true'));
   EXECUTE format('CREATE POLICY %I ON public.%I FOR UPDATE TO authenticated USING ((%s) AND (select public.shop_can_write())) WITH CHECK ((%s) AND (select public.shop_can_write()))',p.policyname||' update',p.tablename,coalesce(p.qual,'true'),coalesce(p.with_check,p.qual,'true'));
   EXECUTE format('CREATE POLICY %I ON public.%I FOR DELETE TO authenticated USING ((%s) AND (select public.shop_can_delete()))',p.policyname||' delete',p.tablename,coalesce(p.qual,'true'));
  ELSIF p.cmd='DELETE' THEN EXECUTE format('ALTER POLICY %I ON public.%I USING ((%s) AND (select public.shop_can_delete()))',p.policyname,p.tablename,coalesce(p.qual,'true'));
  ELSIF p.cmd='INSERT' THEN EXECUTE format('ALTER POLICY %I ON public.%I WITH CHECK ((%s) AND (select public.shop_can_write()))',p.policyname,p.tablename,coalesce(p.with_check,'true'));
  ELSIF p.cmd='UPDATE' THEN EXECUTE format('ALTER POLICY %I ON public.%I USING ((%s) AND (select public.shop_can_write())) WITH CHECK ((%s) AND (select public.shop_can_write()))',p.policyname,p.tablename,coalesce(p.qual,'true'),coalesce(p.with_check,p.qual,'true')); END IF;
 END LOOP;
END $$;
CREATE OR REPLACE FUNCTION public.default_customer_limit() RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path=public AS $$ BEGIN IF NEW.credit_limit IS NULL THEN SELECT default_credit_limit INTO NEW.credit_limit FROM shop_profile WHERE owner_id=NEW.user_id; NEW.credit_limit:=coalesce(NEW.credit_limit,5000); END IF; RETURN NEW; END $$;
CREATE TRIGGER customers_default_limit BEFORE INSERT ON public.customers FOR EACH ROW EXECUTE FUNCTION public.default_customer_limit();
CREATE OR REPLACE FUNCTION public.validate_sale_product_link() RETURNS trigger LANGUAGE plpgsql SET search_path=public AS $$ DECLARE matches uuid[]; BEGIN
 IF NEW.product_id IS NULL AND TG_OP='INSERT' THEN
  SELECT array_agg(id) INTO matches FROM products WHERE user_id=NEW.user_id AND (lower(btrim(name))=lower(btrim(NEW.item_name)) OR lower(btrim(NEW.item_name)) IN (SELECT lower(btrim(a)) FROM unnest(aliases) a));
  IF coalesce(array_length(matches,1),0)=1 THEN NEW.product_id:=matches[1]; ELSE RAISE EXCEPTION 'Choose the stock product or create it before recording this item: %',NEW.item_name; END IF;
 END IF;
 IF NEW.product_id IS NOT NULL AND NOT EXISTS(SELECT 1 FROM products WHERE id=NEW.product_id AND user_id=NEW.user_id) THEN RAISE EXCEPTION 'Product belongs to another shop'; END IF;
 RETURN NEW; END $$;
CREATE TRIGGER sale_items_link BEFORE INSERT OR UPDATE ON public.sale_items FOR EACH ROW EXECUTE FUNCTION public.validate_sale_product_link();
CREATE OR REPLACE FUNCTION public.sync_sale_item_stock() RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path=public AS $$ DECLARE sid uuid; pid uuid; q numeric; owner uuid; day date; BEGIN
 FOR sid,pid IN SELECT DISTINCT x.sid,x.pid FROM (VALUES (CASE WHEN TG_OP<>'DELETE' THEN NEW.sale_id END,CASE WHEN TG_OP<>'DELETE' THEN NEW.product_id END),(CASE WHEN TG_OP<>'INSERT' THEN OLD.sale_id END,CASE WHEN TG_OP<>'INSERT' THEN OLD.product_id END)) x(sid,pid) WHERE x.sid IS NOT NULL AND x.pid IS NOT NULL ORDER BY x.sid,x.pid LOOP
  SELECT user_id,sale_date INTO owner,day FROM sales WHERE id=sid FOR UPDATE;
  IF FOUND THEN
   PERFORM 1 FROM products WHERE id=pid FOR UPDATE;
   DELETE FROM stock_movements WHERE sale_id=sid AND product_id=pid AND kind='sale';
   SELECT coalesce(sum(coalesce(quantity_precise,quantity)),0) INTO q FROM sale_items WHERE sale_id=sid AND product_id=pid;
   IF q>0 THEN INSERT INTO stock_movements(user_id,product_id,kind,quantity,sale_id,moved_on) VALUES(owner,pid,'sale',-q,sid,day); END IF;
  END IF;
 END LOOP;
 IF TG_OP='DELETE' THEN RETURN OLD; END IF; RETURN NEW; END $$;
CREATE TRIGGER sale_items_stock AFTER INSERT OR UPDATE OR DELETE ON public.sale_items FOR EACH ROW EXECUTE FUNCTION public.sync_sale_item_stock();
CREATE OR REPLACE FUNCTION public.apply_stock_movement() RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path=public AS $$ BEGIN
 IF TG_OP IN ('DELETE','UPDATE') THEN UPDATE products SET stock=stock-OLD.quantity WHERE id=OLD.product_id; END IF;
 IF TG_OP IN ('INSERT','UPDATE') THEN UPDATE products SET stock=stock+NEW.quantity WHERE id=NEW.product_id; END IF;
 IF TG_OP='DELETE' THEN RETURN OLD; END IF; RETURN NEW; END $$;
CREATE TRIGGER stock_movements_apply_update AFTER UPDATE ON public.stock_movements FOR EACH ROW EXECUTE FUNCTION public.apply_stock_movement();
CREATE OR REPLACE FUNCTION public.adjust_product_stock(p_product_id uuid,p_stock numeric,p_note text) RETURNS void LANGUAGE plpgsql SET search_path=public AS $$ DECLARE current_stock numeric; BEGIN
 IF NOT shop_can('stock') OR NOT shop_can_write() THEN RAISE EXCEPTION 'Stock edit access required'; END IF;
 IF p_stock IS NULL OR p_stock<0 OR coalesce(btrim(p_note),'')='' THEN RAISE EXCEPTION 'Enter a nonnegative stock quantity and a correction note'; END IF;
 SELECT stock INTO current_stock FROM products WHERE id=p_product_id AND user_id=shop_owner_id() FOR UPDATE;
 IF NOT FOUND THEN RAISE EXCEPTION 'Product not found'; END IF;
 IF p_stock<>current_stock THEN INSERT INTO stock_movements(product_id,kind,quantity,note) VALUES(p_product_id,'adjust',round(p_stock,3)-current_stock,btrim(p_note)); END IF;
 END $$;
CREATE OR REPLACE FUNCTION public.stock_reconciliation() RETURNS TABLE(product_id uuid,name text,stock numeric,expected_stock numeric,sold_quantity numeric,deducted_quantity numeric,unlinked_lines bigint) LANGUAGE sql STABLE SET search_path=public AS $$
 WITH movements AS (SELECT product_id,sum(quantity) net,sum(CASE WHEN kind='sale' AND sale_id IS NOT NULL THEN -quantity ELSE 0 END) deducted FROM stock_movements GROUP BY product_id), sold AS (SELECT product_id,sum(coalesce(quantity_precise,quantity)) qty FROM sale_items WHERE product_id IS NOT NULL GROUP BY product_id), unlinked AS (SELECT p.id,count(*) n FROM products p JOIN sale_items i ON i.user_id=p.user_id AND i.product_id IS NULL AND lower(btrim(i.item_name))=lower(btrim(p.name)) GROUP BY p.id)
 SELECT p.id,p.name,p.stock,coalesce(m.net,0),coalesce(s.qty,0),coalesce(m.deducted,0),coalesce(u.n,0) FROM products p LEFT JOIN movements m ON m.product_id=p.id LEFT JOIN sold s ON s.product_id=p.id LEFT JOIN unlinked u ON u.id=p.id WHERE p.user_id=shop_owner_id() AND (p.stock IS DISTINCT FROM coalesce(m.net,0) OR coalesce(s.qty,0) IS DISTINCT FROM coalesce(m.deducted,0) OR coalesce(u.n,0)>0) ORDER BY p.name,p.id
$$;
REVOKE ALL ON FUNCTION public.adjust_product_stock(uuid,numeric,text),public.stock_reconciliation() FROM PUBLIC,anon; GRANT EXECUTE ON FUNCTION public.adjust_product_stock(uuid,numeric,text),public.stock_reconciliation() TO authenticated,service_role;
CREATE OR REPLACE FUNCTION public.save_sale(p_sale_id uuid,p_request_id uuid,p_sale_date date,p_payment_method text,p_customer_id uuid,p_note text,p_items jsonb,p_account_id uuid DEFAULT NULL) RETURNS uuid LANGUAGE plpgsql SET search_path=public AS $$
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
  price:=round((item->>'unit_price')::numeric,2); cost:=round(coalesce((item->>'unit_cost')::numeric,0),2); amount:=nullif(item->>'amount_birr','')::numeric;
  IF amount IS NOT NULL THEN amount:=round(amount,2); pack:=coalesce(nullif(item->>'units_per_bulk','')::numeric,1); IF amount<=0 OR price<=0 OR pack<=0 THEN RAISE EXCEPTION 'Invalid amount or package'; END IF; qty:=round(amount/price*pack,3); price:=price/pack;
  ELSE qty:=round((item->>'quantity')::numeric,3); amount:=nullif(item->>'line_total_birr','')::numeric; END IF;
  IF qty IS NULL OR qty<=0 OR price IS NULL OR price<0 OR cost<0 OR coalesce(btrim(item->>'item_name'),'')='' THEN RAISE EXCEPTION 'Invalid sale item'; END IF;
  IF iid IS NOT NULL AND NOT EXISTS(SELECT 1 FROM sale_items WHERE id=iid AND sale_id=sid) THEN RAISE EXCEPTION 'Item does not belong to this sale'; END IF;
  IF iid=ANY(keep_ids) THEN RAISE EXCEPTION 'Duplicate sale item'; END IF;
  IF iid IS NOT NULL THEN keep_ids:=array_append(keep_ids,iid); END IF;
  IF pid IS NOT NULL AND NOT EXISTS(SELECT 1 FROM products WHERE id=pid AND user_id=shop_owner_id()) THEN RAISE EXCEPTION 'Product not found'; END IF;
  amount:=coalesce(amount,round(qty*price,2)); total:=total+amount;
  IF iid IS NOT NULL AND coalesce((SELECT sum(a.amount) FROM payment_allocations a WHERE a.sale_item_id=iid),0)>amount THEN RAISE EXCEPTION 'Item total cannot be below its allocated repayments'; END IF;
  prepared:=prepared||jsonb_build_array(item||jsonb_build_object('quantity',qty,'unit_price',price,'unit_cost',cost,'line_total_birr',amount));
 END LOOP;
 IF p_sale_id IS NOT NULL AND EXISTS(SELECT 1 FROM sale_items i JOIN payment_allocations a ON a.sale_item_id=i.id WHERE i.sale_id=sid AND NOT i.id=ANY(keep_ids)) THEN RAISE EXCEPTION 'Cannot remove an item with allocated repayments'; END IF;
 IF p_payment_method='credit' THEN
  PERFORM id FROM customers WHERE id IN (p_customer_id,old_customer) ORDER BY id FOR UPDATE;
  SELECT credit_limit,balance_adjustment INTO lim,adjustment FROM customers WHERE id=p_customer_id AND user_id=shop_owner_id() AND NOT archived;
  IF NOT FOUND THEN RAISE EXCEPTION 'Active customer not found'; END IF;
  SELECT coalesce((SELECT sum(coalesce(i.line_total_birr,coalesce(i.quantity_precise,i.quantity)*i.unit_price)) FROM sales s JOIN sale_items i ON i.sale_id=s.id WHERE s.customer_id=p_customer_id AND s.payment_method='credit' AND (p_sale_id IS NULL OR s.id<>p_sale_id)),0)-coalesce((SELECT sum(amount) FROM debt_payments WHERE customer_id=p_customer_id),0) INTO bal;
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
 RETURN sid; END $$;
REVOKE ALL ON FUNCTION public.save_sale(uuid,uuid,date,text,uuid,text,jsonb,uuid) FROM PUBLIC,anon; GRANT EXECUTE ON FUNCTION public.save_sale(uuid,uuid,date,text,uuid,text,jsonb,uuid) TO authenticated,service_role;
CREATE OR REPLACE FUNCTION public.create_sale(p_sale_date date,p_payment_method text,p_customer_id uuid,p_note text,p_items jsonb,p_account_id uuid) RETURNS uuid LANGUAGE sql SET search_path=public AS $$ SELECT public.save_sale(NULL,NULL,p_sale_date,p_payment_method,p_customer_id,p_note,p_items,p_account_id) $$;