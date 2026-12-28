DO $m$
DECLARE d text; old_d text; f regprocedure;
BEGIN
 FOR f IN SELECT unnest(ARRAY['public.save_sale(uuid,uuid,date,text,uuid,text,jsonb,uuid)'::regprocedure,'public.set_customer_credit_balance(uuid,numeric)'::regprocedure,'public.update_credit_debt_item(uuid,text,numeric)'::regprocedure]) LOOP
  SELECT pg_get_functiondef(f) INTO d; old_d:=d;
  d:=replace(d,'coalesce(i.line_total_birr,coalesce(i.quantity_precise,i.quantity)*i.unit_price)','coalesce(i.line_total_birr,round(coalesce(i.quantity_precise,i.quantity)*i.unit_price,2))');
  d:=replace(d,'COALESCE(i.line_total_birr,COALESCE(i.quantity_precise,i.quantity)*i.unit_price)','COALESCE(i.line_total_birr,round(COALESCE(i.quantity_precise,i.quantity)*i.unit_price,2))');
  IF f='public.save_sale(uuid,uuid,date,text,uuid,text,jsonb,uuid)'::regprocedure THEN
   d:=replace(d,'amount:=coalesce(amount,round(qty*price,2)); total:=total+amount;', 'amount:=round(coalesce(amount,qty*price),2);
  IF qty::text IN (''NaN'',''Infinity'',''-Infinity'') OR price::text IN (''NaN'',''Infinity'',''-Infinity'') OR cost::text IN (''NaN'',''Infinity'',''-Infinity'') OR amount::text IN (''NaN'',''Infinity'',''-Infinity'') OR amount<0 THEN RAISE EXCEPTION ''Enter a valid quantity, price and amount''; END IF;
  total:=total+amount;');
  END IF;
  IF f='public.update_credit_debt_item(uuid,text,numeric)'::regprocedure THEN
   d:=replace(d,'other+qty*price-paid+adjustment>lim','other+round(qty*price,2)-paid+adjustment>lim');
  END IF;
  IF d=old_d THEN RAISE EXCEPTION 'Expected accuracy change missing for %',f; END IF;
  EXECUTE d;
 END LOOP;
END $m$;

CREATE OR REPLACE FUNCTION public.guard_sale_item_integrity() RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path=public AS $f$
DECLARE paid numeric;
BEGIN
 IF TG_OP='DELETE' THEN
  -- Full-sale cascade occurs after its parent is gone. The shared save runs as its definer.
  RETURN OLD;
 END IF;
 IF coalesce(NEW.quantity_precise,NEW.quantity)::text IN ('NaN','Infinity','-Infinity') OR NEW.unit_price::text IN ('NaN','Infinity','-Infinity') OR NEW.unit_cost::text IN ('NaN','Infinity','-Infinity') OR NEW.line_total_birr::text IN ('NaN','Infinity','-Infinity') THEN RAISE EXCEPTION 'Enter a valid quantity, price and amount'; END IF;
 SELECT coalesce(sum(amount),0) INTO paid FROM public.payment_allocations WHERE sale_item_id=NEW.id;
 IF paid>coalesce(NEW.line_total_birr,round(coalesce(NEW.quantity_precise,NEW.quantity)*NEW.unit_price,2)) THEN RAISE EXCEPTION 'Item total cannot be below its allocated repayments'; END IF;
 RETURN NEW;
END $f$;
REVOKE ALL ON FUNCTION public.guard_sale_item_integrity() FROM PUBLIC,anon,authenticated;
CREATE TRIGGER sale_item_integrity BEFORE INSERT OR UPDATE ON public.sale_items FOR EACH ROW EXECUTE FUNCTION public.guard_sale_item_integrity();

CREATE OR REPLACE FUNCTION public.guard_direct_sale_item_delete() RETURNS trigger LANGUAGE plpgsql SET search_path=public AS $f$
BEGIN
 IF current_user IN ('authenticated','anon') AND EXISTS(SELECT 1 FROM public.sales WHERE id=OLD.sale_id) THEN RAISE EXCEPTION 'Delete or edit the full sale, not an individual item'; END IF;
 RETURN OLD;
END $f$;
REVOKE ALL ON FUNCTION public.guard_direct_sale_item_delete() FROM PUBLIC,anon,authenticated;
CREATE TRIGGER sale_item_delete_guard BEFORE DELETE ON public.sale_items FOR EACH ROW EXECUTE FUNCTION public.guard_direct_sale_item_delete();

CREATE OR REPLACE FUNCTION public.guard_debt_payment_integrity() RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path=public AS $f$
DECLARE allocated numeric;
BEGIN
 IF NEW.amount::text IN ('NaN','Infinity','-Infinity') THEN RAISE EXCEPTION 'Enter a valid payment amount'; END IF;
 IF TG_OP='UPDATE' THEN
  SELECT coalesce(sum(amount),0) INTO allocated FROM public.payment_allocations WHERE payment_id=OLD.id;
  IF allocated>NEW.amount THEN RAISE EXCEPTION 'Payment cannot be less than its allocated items'; END IF;
  IF NEW.customer_id IS DISTINCT FROM OLD.customer_id AND allocated>0 THEN RAISE EXCEPTION 'Keep the customer on a payment with allocated items'; END IF;
 END IF;
 RETURN NEW;
END $f$;
REVOKE ALL ON FUNCTION public.guard_debt_payment_integrity() FROM PUBLIC,anon,authenticated;
CREATE TRIGGER debt_payment_integrity BEFORE INSERT OR UPDATE ON public.debt_payments FOR EACH ROW EXECUTE FUNCTION public.guard_debt_payment_integrity();

CREATE OR REPLACE FUNCTION public.sync_sale_wallet() RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path=public AS $f$
DECLARE s public.sales; total numeric; sid uuid;
BEGIN
 IF TG_TABLE_NAME='sales' THEN sid:=NEW.id;
 ELSIF TG_OP='DELETE' THEN sid:=OLD.sale_id; ELSE sid:=NEW.sale_id; END IF;
 SELECT * INTO s FROM public.sales WHERE id=sid;
 IF FOUND THEN
  DELETE FROM public.account_transactions WHERE sale_id=s.id;
  IF s.account_id IS NOT NULL AND s.payment_method IN ('bank','telebirr') THEN
   SELECT coalesce(sum(coalesce(line_total_birr,round(coalesce(quantity_precise,quantity)*unit_price,2))),0) INTO total FROM public.sale_items WHERE sale_id=s.id;
   IF total>0 THEN INSERT INTO public.account_transactions(user_id,account_id,direction,amount,txn_date,description,sale_id) VALUES(s.user_id,s.account_id,'in',total,s.sale_date,'Sale',s.id); END IF;
  END IF;
 END IF;
 IF TG_OP='DELETE' THEN RETURN OLD; END IF; RETURN NEW;
END $f$;
CREATE TRIGGER sale_items_wallet_delete AFTER DELETE ON public.sale_items FOR EACH ROW EXECUTE FUNCTION public.sync_sale_wallet();
CREATE TRIGGER sales_wallet_update AFTER UPDATE OF sale_date,payment_method,account_id ON public.sales FOR EACH ROW EXECUTE FUNCTION public.sync_sale_wallet();