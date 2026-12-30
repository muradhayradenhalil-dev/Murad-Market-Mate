-- TRUNCATE ignores row security, so app users never need or get it. Signed-out visitors get nothing.
REVOKE TRUNCATE, REFERENCES, TRIGGER ON ALL TABLES IN SCHEMA public FROM authenticated;
REVOKE ALL ON ALL TABLES IN SCHEMA public FROM anon;
ALTER DEFAULT PRIVILEGES IN SCHEMA public REVOKE TRUNCATE, REFERENCES, TRIGGER ON TABLES FROM authenticated;
ALTER DEFAULT PRIVILEGES IN SCHEMA public REVOKE ALL ON TABLES FROM anon;
REVOKE EXECUTE ON FUNCTION public.normalize_et_phone(text) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.normalize_et_phone(text) TO authenticated, service_role;

ALTER POLICY "Signed-in read plan" ON public.plan_settings USING ((SELECT public.shop_role()) = 'owner' OR (SELECT public.is_platform_admin()));

CREATE OR REPLACE FUNCTION public.sync_user_role() RETURNS trigger
LANGUAGE plpgsql SECURITY DEFINER SET search_path TO 'public' AS $$
BEGIN
  IF TG_OP IN ('UPDATE','DELETE') AND OLD.member_id IS NOT NULL AND (TG_OP = 'DELETE' OR NEW.member_id IS DISTINCT FROM OLD.member_id) THEN
    DELETE FROM public.user_roles WHERE user_id = OLD.member_id AND shop_owner_id = OLD.owner_id;
    -- A removed person's phone must stop getting this shop's alerts.
    DELETE FROM public.push_devices WHERE user_id = OLD.member_id AND owner_id = OLD.owner_id;
  END IF;
  IF TG_OP <> 'DELETE' AND NEW.member_id IS NOT NULL THEN
    INSERT INTO public.user_roles (user_id, shop_owner_id, role) VALUES (NEW.member_id, NEW.owner_id, NEW.role::public.app_role)
    ON CONFLICT (user_id) DO UPDATE SET shop_owner_id = EXCLUDED.shop_owner_id, role = EXCLUDED.role;
  END IF;
  IF TG_OP = 'DELETE' THEN RETURN OLD; END IF;
  RETURN NEW;
END $$;

-- Limits. An upper bound also refuses NaN and Infinity, which pass "> 0".
DO $$
DECLARE x text[];
BEGIN
  FOREACH x SLICE 1 IN ARRAY ARRAY[
    ['products','unit_price','1000000000'],['products','unit_cost','1000000000'],['products','low_stock_alert','10000000'],['products','units_per_bulk','1000000'],
    ['sale_items','quantity','1000000'],['sale_items','quantity_precise','1000000'],['sale_items','unit_price','1000000000'],['sale_items','unit_cost','1000000000'],['sale_items','line_total_birr','1000000000'],
    ['debt_payments','amount','1000000000'],['expenses','amount','1000000000'],['fixed_expenses','amount','1000000000'],['recurring_rules','amount','1000000000'],
    ['supplier_entries','amount','1000000000'],['supplier_entries','quantity','10000000'],['account_transactions','amount','1000000000'],
    ['equb_entries','amount','1000000000'],['equb_groups','contribution','1000000000'],['equb_groups','members','10000'],
    ['personal_loans','amount','1000000000'],['loan_repayments','amount','1000000000'],['profit_box_entries','amount','1000000000'],['payment_promises','amount','1000000000'],['payment_allocations','amount','1000000000'],
    ['customers','credit_limit','1000000000'],['customers','installment_amount','1000000000'],['shop_profile','default_credit_limit','1000000000'],['shop_profile','large_balance_threshold','1000000000'],
    ['stock_movements','unit_cost','1000000000'],['stock_movements','bulk_qty','10000000'],['stock_movements','bulk_price','1000000000']]
  LOOP EXECUTE format('ALTER TABLE public.%I ADD CONSTRAINT %I CHECK (%I < %s)', x[1], x[1]||'_'||x[2]||'_too_large', x[2], x[3]); END LOOP;
  FOREACH x SLICE 1 IN ARRAY ARRAY[['customers','balance_adjustment','1000000000'],['money_accounts','opening_balance','1000000000'],['stock_movements','quantity','10000000']]
  LOOP EXECUTE format('ALTER TABLE public.%I ADD CONSTRAINT %I CHECK (%I > -%s AND %I < %s)', x[1], x[1]||'_'||x[2]||'_too_large', x[2], x[3], x[2], x[3]); END LOOP;
  FOREACH x SLICE 1 IN ARRAY ARRAY[['products','name'],['customers','name'],['suppliers','name'],['money_accounts','name'],['equb_groups','name'],['fixed_expenses','name'],['recurring_rules','name'],['ventures','name'],['reorder_items','name'],['sale_items','item_name']]
  LOOP EXECUTE format('ALTER TABLE public.%I ADD CONSTRAINT %I CHECK (btrim(%I) <> '''' AND length(%I) <= 200)', x[1], x[1]||'_name_filled', x[2], x[2]); END LOOP;
END $$;
ALTER TABLE public.products ADD CONSTRAINT products_units_per_bulk_above_zero CHECK (units_per_bulk > 0);
ALTER TABLE public.stock_movements ADD CONSTRAINT stock_movements_quantity_nonzero CHECK (quantity <> 0), ADD CONSTRAINT stock_movements_unit_cost_above_zero CHECK (unit_cost >= 0);
ALTER TABLE public.shop_members ADD CONSTRAINT shop_members_email_valid CHECK (email ~ '^[^@\s]+@[^@\s]+\.[^@\s]+$' AND length(email) <= 254);

ALTER TABLE public.record_history DROP CONSTRAINT record_history_record_type_check;
ALTER TABLE public.record_history ADD CONSTRAINT record_history_record_type_check CHECK (record_type IN ('sale','sale_item','payment','customer','product','account','staff','permissions','settings','expense','supplier','supplier_entry','stock','account_move','equb_entry','loan','loan_repayment'));

CREATE OR REPLACE FUNCTION public.log_managed_change() RETURNS trigger
LANGUAGE plpgsql SECURITY DEFINER SET search_path TO 'public' AS $$
DECLARE o jsonb := '{}'; n jsonb := '{}'; r jsonb; f text; changes jsonb := '{}'; v_owner uuid; v_name text; v_label text; v_type text := TG_ARGV[0];
BEGIN
  IF TG_OP <> 'INSERT' THEN o := to_jsonb(OLD); END IF;
  IF TG_OP <> 'DELETE' THEN n := to_jsonb(NEW); END IF;
  r := CASE WHEN TG_OP = 'DELETE' THEN o ELSE n END;
  -- Rows written by another record's own save (a sale's stock, an expense's account movement) are covered by that record's entry.
  IF v_type IN ('expense','supplier','supplier_entry','stock','account_move','equb_entry','loan','loan_repayment') AND pg_trigger_depth() > 1 THEN
    IF TG_OP = 'DELETE' THEN RETURN OLD; END IF;
    RETURN NEW;
  END IF;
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
      v_label := CASE v_type
        WHEN 'stock' THEN (SELECT p.name FROM products p WHERE p.id = (r->>'product_id')::uuid)
        WHEN 'supplier_entry' THEN (SELECT s.name FROM suppliers s WHERE s.id = (r->>'supplier_id')::uuid)
        WHEN 'account_move' THEN (SELECT coalesce(nullif(a.nickname, ''), a.name) FROM money_accounts a WHERE a.id = (r->>'account_id')::uuid)
        WHEN 'equb_entry' THEN (SELECT g.name FROM equb_groups g WHERE g.id = (r->>'group_id')::uuid)
        WHEN 'loan' THEN r->>'borrower_name'
        WHEN 'loan_repayment' THEN (SELECT l.borrower_name FROM personal_loans l WHERE l.id = (r->>'loan_id')::uuid)
        WHEN 'expense' THEN nullif(r->>'description', '')
        ELSE coalesce(r->>'name', r->>'display_name', r->>'email', r->>'role') END;
      INSERT INTO record_history(user_id, record_type, record_id, action, old_row, changed_by, changed_by_name)
      -- A stock change belongs to its product.
      VALUES (v_owner, v_type, (CASE WHEN v_type = 'stock' THEN r->>'product_id' ELSE coalesce(r->>'id', r->>'owner_id') END)::uuid, CASE TG_OP WHEN 'INSERT' THEN 'created' WHEN 'DELETE' THEN 'deleted' ELSE 'edited' END,
        jsonb_build_object('label', coalesce(v_label, ''), 'changes', changes), auth.uid(), v_name);
    END IF;
  END IF;
  IF TG_OP = 'DELETE' THEN RETURN OLD; END IF;
  RETURN NEW;
END $$;

CREATE TRIGGER expenses_audit AFTER INSERT OR UPDATE OR DELETE ON public.expenses FOR EACH ROW EXECUTE FUNCTION public.log_managed_change('expense', 'amount,category,description,method,expense_date');
CREATE TRIGGER suppliers_audit AFTER INSERT OR UPDATE OR DELETE ON public.suppliers FOR EACH ROW EXECUTE FUNCTION public.log_managed_change('supplier', 'name,phone,note');
CREATE TRIGGER supplier_entries_audit AFTER INSERT OR UPDATE OR DELETE ON public.supplier_entries FOR EACH ROW EXECUTE FUNCTION public.log_managed_change('supplier_entry', 'kind,amount,quantity,method,entry_date,note');
CREATE TRIGGER stock_movements_audit AFTER INSERT OR UPDATE OR DELETE ON public.stock_movements FOR EACH ROW EXECUTE FUNCTION public.log_managed_change('stock', 'kind,quantity,unit_cost,moved_on,note');
CREATE TRIGGER account_transactions_audit AFTER INSERT OR UPDATE OR DELETE ON public.account_transactions FOR EACH ROW EXECUTE FUNCTION public.log_managed_change('account_move', 'direction,amount,txn_date,description');
CREATE TRIGGER equb_entries_audit AFTER INSERT OR UPDATE OR DELETE ON public.equb_entries FOR EACH ROW EXECUTE FUNCTION public.log_managed_change('equb_entry', 'kind,amount,entry_date,note');
CREATE TRIGGER personal_loans_audit AFTER INSERT OR UPDATE OR DELETE ON public.personal_loans FOR EACH ROW EXECUTE FUNCTION public.log_managed_change('loan', 'amount,lent_on,due_on,phone,note');
CREATE TRIGGER loan_repayments_audit AFTER INSERT OR UPDATE OR DELETE ON public.loan_repayments FOR EACH ROW EXECUTE FUNCTION public.log_managed_change('loan_repayment', 'amount,paid_on,method,note');