CREATE OR REPLACE FUNCTION public.claim_staff_invite()
RETURNS text LANGUAGE plpgsql SECURITY DEFINER SET search_path TO 'public' AS $$
DECLARE uid uuid := auth.uid();
BEGIN
  IF uid IS NOT NULL
     AND NOT EXISTS (SELECT 1 FROM public.user_roles r WHERE r.user_id = uid)
     AND EXISTS (SELECT 1 FROM auth.users u WHERE u.id = uid AND u.email_confirmed_at IS NOT NULL AND lower(u.email) = lower(auth.email()))
     -- The sign-in provider itself must have verified this address.
     AND EXISTS (SELECT 1 FROM auth.identities i WHERE i.user_id = uid AND lower(i.identity_data->>'email') = lower(auth.email()) AND (i.identity_data->>'email_verified') = 'true')
     -- An account that already runs its own shop is never moved into another shop.
     AND NOT EXISTS (SELECT 1 FROM public.shop_profile p WHERE p.owner_id = uid)
     AND NOT EXISTS (SELECT 1 FROM public.shop_members m WHERE m.owner_id = uid)
     AND NOT EXISTS (SELECT 1 FROM public.sales s WHERE s.user_id = uid)
     AND NOT EXISTS (SELECT 1 FROM public.customers c WHERE c.user_id = uid)
     AND NOT EXISTS (SELECT 1 FROM public.products p WHERE p.user_id = uid) THEN
    UPDATE public.shop_members SET member_id = uid
    WHERE id = (SELECT m.id FROM public.shop_members m
                WHERE m.member_id IS NULL AND lower(m.email) = lower(auth.email()) AND m.owner_id <> uid
                ORDER BY m.created_at, m.id LIMIT 1);
  END IF;
  RETURN public.shop_role();
END $$;

DROP POLICY reorder_read ON public.reorder_items;
CREATE POLICY reorder_read ON public.reorder_items FOR SELECT TO authenticated
  USING (user_id = (SELECT public.shop_owner_id()) AND ((SELECT public.shop_can('stock')) OR (SELECT public.shop_role()) IN ('owner','manager')));

-- Sales and their money fields change only through save_sale / update_credit_debt_item (checked, security definer).
CREATE OR REPLACE FUNCTION public.guard_direct_sale_write()
RETURNS trigger LANGUAGE plpgsql SET search_path TO 'public' AS $$
BEGIN
  IF current_user NOT IN ('authenticated','anon') THEN RETURN NEW; END IF;
  IF TG_OP = 'INSERT' THEN RAISE EXCEPTION 'Record sales through the sale form'; END IF;
  IF TG_TABLE_NAME = 'sales' THEN
    IF ROW(NEW.user_id, NEW.sale_date, NEW.payment_method, NEW.customer_id, NEW.account_id, NEW.recorded_by, NEW.recorded_by_name, NEW.client_request_id)
       IS DISTINCT FROM ROW(OLD.user_id, OLD.sale_date, OLD.payment_method, OLD.customer_id, OLD.account_id, OLD.recorded_by, OLD.recorded_by_name, OLD.client_request_id) THEN
      RAISE EXCEPTION 'Edit sales through the sale form';
    END IF;
  ELSIF ROW(NEW.user_id, NEW.sale_id, NEW.product_id, NEW.quantity, NEW.quantity_precise, NEW.unit_price, NEW.unit_cost, NEW.line_total_birr)
        IS DISTINCT FROM ROW(OLD.user_id, OLD.sale_id, OLD.product_id, OLD.quantity, OLD.quantity_precise, OLD.unit_price, OLD.unit_cost, OLD.line_total_birr) THEN
    RAISE EXCEPTION 'Edit sales through the sale form';
  END IF;
  RETURN NEW;
END $$;
CREATE TRIGGER sales_guard_direct_write BEFORE INSERT OR UPDATE ON public.sales FOR EACH ROW EXECUTE FUNCTION public.guard_direct_sale_write();
CREATE TRIGGER sale_items_guard_direct_write BEFORE INSERT OR UPDATE ON public.sale_items FOR EACH ROW EXECUTE FUNCTION public.guard_direct_sale_write();

CREATE OR REPLACE FUNCTION public.update_credit_debt_item(p_item_id uuid, p_item_name text, p_unit_price numeric)
 RETURNS void LANGUAGE plpgsql SECURITY DEFINER SET search_path TO 'public'
AS $function$
DECLARE cid uuid; qty numeric; lim numeric; other numeric; paid numeric; price numeric; adjustment numeric;
BEGIN
 IF auth.uid() IS NULL OR NOT shop_can('sales') OR NOT shop_can('credit') OR NOT shop_can_write() THEN RAISE EXCEPTION 'Not allowed'; END IF;
 IF COALESCE(btrim(p_item_name),'')='' OR p_unit_price IS NULL OR p_unit_price<0 THEN RAISE EXCEPTION 'Check the item name and price'; END IF;
 price:=round(p_unit_price,2);
 SELECT s.customer_id,COALESCE(i.quantity_precise,i.quantity) INTO cid,qty FROM sale_items i JOIN sales s ON s.id=i.sale_id WHERE i.id=p_item_id AND s.payment_method='credit' AND s.user_id=shop_owner_id();
 IF NOT FOUND THEN RAISE EXCEPTION 'Credit debt item not found'; END IF;
 SELECT credit_limit,balance_adjustment INTO lim,adjustment FROM customers WHERE id=cid AND user_id=shop_owner_id() FOR UPDATE;
 SELECT COALESCE(SUM(COALESCE(i.line_total_birr,COALESCE(i.quantity_precise,i.quantity)*i.unit_price)),0) INTO other FROM sales s JOIN sale_items i ON i.sale_id=s.id WHERE s.customer_id=cid AND s.payment_method='credit' AND i.id<>p_item_id;
 SELECT COALESCE(SUM(dp.amount),0) INTO paid FROM debt_payments dp WHERE dp.customer_id=cid;
 IF COALESCE(lim,0)>0 AND other+qty*price-paid+adjustment>lim THEN RAISE EXCEPTION 'Credit limit exceeded: % Br remaining',round(GREATEST(lim-(other-paid+adjustment),0),2); END IF;
 UPDATE sale_items SET item_name=btrim(p_item_name),unit_price=price,line_total_birr=round(qty*price,2) WHERE id=p_item_id;
END $function$;
REVOKE EXECUTE ON FUNCTION public.update_credit_debt_item(uuid, text, numeric) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.update_credit_debt_item(uuid, text, numeric) TO authenticated, service_role;

-- Who recorded a payment or promise, and when a promise was made, cannot be rewritten.
CREATE OR REPLACE FUNCTION public.pin_audit_fields()
RETURNS trigger LANGUAGE plpgsql SET search_path TO 'public' AS $$
BEGIN
  IF current_user NOT IN ('authenticated','anon') THEN RETURN NEW; END IF;
  IF TG_OP = 'UPDATE' THEN
    NEW.user_id := OLD.user_id; NEW.recorded_by := OLD.recorded_by; NEW.recorded_by_name := OLD.recorded_by_name;
    IF TG_TABLE_NAME = 'payment_promises' THEN NEW.made_on := OLD.made_on; END IF;
  ELSIF TG_TABLE_NAME = 'payment_promises' THEN
    NEW.made_on := (now() AT TIME ZONE 'Africa/Addis_Ababa')::date;
  END IF;
  RETURN NEW;
END $$;
CREATE TRIGGER debt_payments_pin_audit BEFORE UPDATE ON public.debt_payments FOR EACH ROW EXECUTE FUNCTION public.pin_audit_fields();
CREATE TRIGGER payment_promises_pin_audit BEFORE INSERT OR UPDATE ON public.payment_promises FOR EACH ROW EXECUTE FUNCTION public.pin_audit_fields();

-- Only the owner changes an opening balance.
CREATE OR REPLACE FUNCTION public.guard_opening_balance()
RETURNS trigger LANGUAGE plpgsql SET search_path TO 'public' AS $$
BEGIN
  IF current_user IN ('authenticated','anon') AND NEW.opening_balance IS DISTINCT FROM OLD.opening_balance AND public.shop_role() <> 'owner' THEN
    RAISE EXCEPTION 'Only the shop owner can change an opening balance';
  END IF;
  RETURN NEW;
END $$;
CREATE TRIGGER money_accounts_guard_opening BEFORE UPDATE ON public.money_accounts FOR EACH ROW EXECUTE FUNCTION public.guard_opening_balance();

CREATE OR REPLACE FUNCTION public.sync_supplier_payment_wallet()
 RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path TO 'public'
AS $function$
BEGIN
  IF NEW.account_id IS NOT NULL AND NOT EXISTS (SELECT 1 FROM money_accounts a WHERE a.id = NEW.account_id AND a.user_id = NEW.user_id) THEN
    RAISE EXCEPTION 'Account not found';
  END IF;
  IF NEW.account_id IS NOT NULL AND auth.uid() IS NOT NULL AND NOT public.shop_can('money') THEN
    RAISE EXCEPTION 'Money access is needed to pay a supplier from an account';
  END IF;
  DELETE FROM account_transactions WHERE supplier_entry_id = NEW.id;
  IF NEW.account_id IS NOT NULL AND NEW.kind = 'payment' THEN
    INSERT INTO account_transactions (user_id, account_id, direction, amount, txn_date, description, supplier_entry_id)
    VALUES (NEW.user_id, NEW.account_id, 'out', NEW.amount, NEW.entry_date, 'Supplier payment', NEW.id);
  END IF;
  RETURN NEW;
END $function$;

REVOKE EXECUTE ON FUNCTION public.guard_direct_sale_write(), public.pin_audit_fields(), public.guard_opening_balance(), public.sync_supplier_payment_wallet() FROM PUBLIC, anon, authenticated;