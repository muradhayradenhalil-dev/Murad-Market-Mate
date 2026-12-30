ALTER TABLE public.shop_profile
  ADD COLUMN receipt_header text CHECK (length(receipt_header) <= 200),
  ADD COLUMN whatsapp_template text CHECK (length(whatsapp_template) <= 1500),
  ADD COLUMN payment_methods text[] NOT NULL DEFAULT ARRAY['cash','telebirr','bank','credit']
    CHECK (payment_methods <@ ARRAY['cash','telebirr','bank','credit'] AND payment_methods && ARRAY['cash','telebirr','bank']);
ALTER TABLE public.money_accounts ADD COLUMN nickname text CHECK (length(nickname) <= 60);
ALTER TABLE public.shop_role_permissions
  ADD COLUMN record_credit boolean NOT NULL DEFAULT true,
  ADD COLUMN export_data boolean NOT NULL DEFAULT false;

-- One phone format for customers
CREATE FUNCTION public.normalize_et_phone(p text) RETURNS text LANGUAGE sql IMMUTABLE SET search_path TO 'public' AS $$
  SELECT CASE
    WHEN nullif(btrim(p), '') IS NULL THEN NULL
    WHEN regexp_replace(p, '\D', '', 'g') ~ '^(00251|251|0)[1-9]\d{8}$' THEN '+251' || right(regexp_replace(p, '\D', '', 'g'), 9)
    WHEN regexp_replace(p, '\D', '', 'g') ~ '^[79]\d{8}$' THEN '+251' || regexp_replace(p, '\D', '', 'g')
    ELSE btrim(p) END
$$;
CREATE FUNCTION public.normalize_customer_phone() RETURNS trigger LANGUAGE plpgsql SET search_path TO 'public' AS $$
BEGIN NEW.phone := normalize_et_phone(NEW.phone); RETURN NEW; END $$;
UPDATE public.customers SET phone = public.normalize_et_phone(phone) WHERE phone IS DISTINCT FROM public.normalize_et_phone(phone);
CREATE TRIGGER customers_phone_format BEFORE INSERT OR UPDATE OF phone ON public.customers FOR EACH ROW EXECUTE FUNCTION public.normalize_customer_phone();

-- Permissions
CREATE OR REPLACE FUNCTION public.shop_can(area text) RETURNS boolean LANGUAGE sql STABLE SECURITY DEFINER SET search_path TO 'public' AS $function$
 SELECT CASE WHEN auth.uid() IS NULL THEN false WHEN public.shop_role()='owner' THEN true
 WHEN area='admin' THEN false
 -- Cost and profit are for the owner and, when switched on, managers. No other role can be given them.
 WHEN area='profit' THEN public.shop_role()='manager' AND coalesce((SELECT see_profit FROM shop_role_permissions WHERE owner_id=public.shop_owner_id() AND role=public.shop_role()),false)
 WHEN area='credit' THEN public.shop_role() IN ('manager','cashier','viewer') AND coalesce((SELECT see_credit FROM shop_role_permissions WHERE owner_id=public.shop_owner_id() AND role=public.shop_role()),true)
 -- Recording credit needs the customer balances too, so it follows see_credit.
 WHEN area='record_credit' THEN public.shop_role() IN ('manager','cashier') AND coalesce((SELECT see_credit AND record_credit FROM shop_role_permissions WHERE owner_id=public.shop_owner_id() AND role=public.shop_role()),true)
 WHEN area='export' THEN public.shop_role() IN ('manager','cashier') AND coalesce((SELECT export_data FROM shop_role_permissions WHERE owner_id=public.shop_owner_id() AND role=public.shop_role()),public.shop_role()='manager')
 -- Employees (cashiers) reach Sales and Credit only: the stock switch never applies to them.
 WHEN area='stock' THEN public.shop_role() NOT IN ('viewer','cashier') AND coalesce((SELECT edit_stock FROM shop_role_permissions WHERE owner_id=public.shop_owner_id() AND role=public.shop_role()), public.shop_role() IN ('manager','stock'))
 ELSE CASE public.shop_role() WHEN 'manager' THEN true WHEN 'viewer' THEN true WHEN 'cashier' THEN area='sales' ELSE false END END
$function$;

CREATE FUNCTION public.guard_credit_recording() RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path TO 'public' AS $$
DECLARE adds boolean;
BEGIN
  IF auth.uid() IS NULL OR shop_can('record_credit') THEN RETURN NEW; END IF;
  IF TG_TABLE_NAME = 'sales' THEN adds := NEW.payment_method = 'credit';
  ELSIF TG_TABLE_NAME = 'customers' THEN adds := NEW.balance_adjustment IS DISTINCT FROM (CASE WHEN TG_OP = 'UPDATE' THEN OLD.balance_adjustment ELSE 0 END);
  ELSE adds := EXISTS (SELECT 1 FROM sales s WHERE s.id = NEW.sale_id AND s.payment_method = 'credit');
  END IF;
  IF adds THEN RAISE EXCEPTION 'Recording credit is not allowed for this role' USING ERRCODE = '42501'; END IF;
  RETURN NEW;
END $$;
REVOKE ALL ON FUNCTION public.guard_credit_recording() FROM PUBLIC, anon, authenticated;
CREATE TRIGGER sales_credit_permission BEFORE INSERT OR UPDATE OF payment_method, customer_id, sale_date ON public.sales FOR EACH ROW EXECUTE FUNCTION public.guard_credit_recording();
CREATE TRIGGER sale_items_credit_permission BEFORE INSERT OR UPDATE OF quantity, quantity_precise, unit_price, line_total_birr ON public.sale_items FOR EACH ROW EXECUTE FUNCTION public.guard_credit_recording();
CREATE TRIGGER customers_credit_permission BEFORE INSERT OR UPDATE OF balance_adjustment ON public.customers FOR EACH ROW EXECUTE FUNCTION public.guard_credit_recording();

-- Audit log for everything the owner manages
ALTER TABLE public.record_history DROP CONSTRAINT record_history_record_type_check;
ALTER TABLE public.record_history ADD CONSTRAINT record_history_record_type_check CHECK (record_type IN ('sale','sale_item','payment','customer','product','account','staff','permissions','settings'));
DROP POLICY "Shop credit staff read history" ON public.record_history;
CREATE POLICY "Shop credit staff read history" ON public.record_history FOR SELECT TO authenticated
  USING (user_id = (SELECT public.shop_owner_id()) AND (SELECT public.shop_can('credit')) AND (record_type IN ('sale','sale_item','payment','customer') OR (SELECT public.shop_can('admin'))));

CREATE FUNCTION public.log_managed_change() RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path TO 'public' AS $$
DECLARE o jsonb := '{}'; n jsonb := '{}'; r jsonb; f text; changes jsonb := '{}'; v_owner uuid; v_name text;
BEGIN
  IF TG_OP <> 'INSERT' THEN o := to_jsonb(OLD); END IF;
  IF TG_OP <> 'DELETE' THEN n := to_jsonb(NEW); END IF;
  r := CASE WHEN TG_OP = 'DELETE' THEN o ELSE n END;
  -- Background jobs have no signed-in person and are not "who changed what".
  IF auth.uid() IS NOT NULL THEN
    FOREACH f IN ARRAY string_to_array(TG_ARGV[1], ',') LOOP
      IF o->f IS DISTINCT FROM n->f AND NOT (coalesce(o->f, 'null') = 'null' AND coalesce(n->f, 'null') = 'null') THEN
        changes := changes || jsonb_build_object(f, jsonb_build_array(o->f, n->f));
      END IF;
    END LOOP;
    IF changes <> '{}' THEN
      v_owner := coalesce(r->>'user_id', r->>'owner_id')::uuid;
      IF auth.uid() <> v_owner THEN SELECT coalesce(nullif(m.display_name, ''), m.email) INTO v_name FROM shop_members m WHERE m.member_id = auth.uid() LIMIT 1; END IF;
      INSERT INTO record_history(user_id, record_type, record_id, action, old_row, changed_by, changed_by_name)
      VALUES (v_owner, TG_ARGV[0], coalesce(r->>'id', r->>'owner_id')::uuid, CASE TG_OP WHEN 'INSERT' THEN 'created' WHEN 'DELETE' THEN 'deleted' ELSE 'edited' END,
        jsonb_build_object('label', coalesce(r->>'name', r->>'display_name', r->>'email', r->>'role', ''), 'changes', changes), auth.uid(), v_name);
    END IF;
  END IF;
  IF TG_OP = 'DELETE' THEN RETURN OLD; END IF;
  RETURN NEW;
END $$;
REVOKE ALL ON FUNCTION public.log_managed_change() FROM PUBLIC, anon, authenticated;
CREATE TRIGGER customers_audit AFTER UPDATE OR DELETE ON public.customers FOR EACH ROW EXECUTE FUNCTION public.log_managed_change('customer', 'name,phone,credit_limit,archived,credit_due_on,balance_adjustment,reliability_override');
CREATE TRIGGER products_audit AFTER UPDATE OR DELETE ON public.products FOR EACH ROW EXECUTE FUNCTION public.log_managed_change('product', 'name,unit,unit_price,unit_cost,barcode');
CREATE TRIGGER money_accounts_audit AFTER INSERT OR UPDATE OR DELETE ON public.money_accounts FOR EACH ROW EXECUTE FUNCTION public.log_managed_change('account', 'name,nickname,kind,opening_balance');
CREATE TRIGGER shop_members_audit AFTER INSERT OR UPDATE OR DELETE ON public.shop_members FOR EACH ROW EXECUTE FUNCTION public.log_managed_change('staff', 'email,display_name,role');
CREATE TRIGGER shop_role_permissions_audit AFTER INSERT OR UPDATE OR DELETE ON public.shop_role_permissions FOR EACH ROW EXECUTE FUNCTION public.log_managed_change('permissions', 'see_profit,see_credit,edit_stock,delete_records,record_credit,export_data');
CREATE TRIGGER shop_profile_audit AFTER UPDATE ON public.shop_profile FOR EACH ROW EXECUTE FUNCTION public.log_managed_change('settings', 'store_name,phone,address,tin,business_type,receipt_header,receipt_footer,payment_methods,statement_payment_details,default_credit_limit,large_balance_threshold,message_shop_name,sms_template,chat_template,whatsapp_template,backup_frequency');

-- Unmatched payment messages
ALTER TABLE public.payment_sms DROP CONSTRAINT payment_sms_one_record;
ALTER TABLE public.payment_sms ADD CONSTRAINT payment_sms_one_record CHECK (num_nonnulls(sale_id, debt_payment_id) <= 1);
ALTER TABLE public.payment_sms DROP CONSTRAINT payment_sms_sale_id_fkey, DROP CONSTRAINT payment_sms_debt_payment_id_fkey;
ALTER TABLE public.payment_sms
  ADD CONSTRAINT payment_sms_sale_id_fkey FOREIGN KEY (sale_id) REFERENCES public.sales(id) ON DELETE SET NULL,
  ADD CONSTRAINT payment_sms_debt_payment_id_fkey FOREIGN KEY (debt_payment_id) REFERENCES public.debt_payments(id) ON DELETE SET NULL;
GRANT UPDATE (sale_id, debt_payment_id) ON public.payment_sms TO authenticated;
CREATE POLICY "Shop sms match later" ON public.payment_sms FOR UPDATE TO authenticated
  USING (user_id = public.shop_owner_id() AND sale_id IS NULL AND debt_payment_id IS NULL AND (SELECT public.shop_can('money')) AND (SELECT public.shop_can('credit')) AND (SELECT public.shop_can_write()))
  WITH CHECK (user_id = public.shop_owner_id());
CREATE OR REPLACE FUNCTION public.guard_payment_sms() RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path TO 'public' AS $$
DECLARE v_amount numeric; v_method text;
BEGIN
  IF TG_OP = 'INSERT' THEN NEW.created_by := auth.uid(); NEW.created_at := now(); END IF;
  -- No record yet: the message waits in the Unmatched list.
  IF NEW.sale_id IS NULL AND NEW.debt_payment_id IS NULL THEN RETURN NEW; END IF;
  IF NEW.sale_id IS NOT NULL THEN
    SELECT s.payment_method, (SELECT sum(coalesce(i.line_total_birr, round(coalesce(i.quantity_precise, i.quantity) * i.unit_price, 2))) FROM sale_items i WHERE i.sale_id = s.id)
      INTO v_method, v_amount FROM sales s WHERE s.id = NEW.sale_id AND s.user_id = NEW.user_id;
  ELSE
    SELECT p.method, p.amount INTO v_method, v_amount FROM debt_payments p WHERE p.id = NEW.debt_payment_id AND p.user_id = NEW.user_id;
  END IF;
  IF v_method IS NULL THEN RAISE EXCEPTION 'Sale or payment not found'; END IF;
  IF v_method <> NEW.method OR round(v_amount, 2) <> NEW.amount THEN RAISE EXCEPTION 'The amount or payment type of this record does not match the SMS'; END IF;
  RETURN NEW;
END $$;
DROP TRIGGER payment_sms_guard ON public.payment_sms;
CREATE TRIGGER payment_sms_guard BEFORE INSERT OR UPDATE ON public.payment_sms FOR EACH ROW EXECUTE FUNCTION public.guard_payment_sms();