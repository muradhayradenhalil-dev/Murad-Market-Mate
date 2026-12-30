CREATE OR REPLACE FUNCTION public.log_managed_change() RETURNS trigger
LANGUAGE plpgsql SECURITY DEFINER SET search_path TO 'public' AS $$
DECLARE o jsonb := '{}'; n jsonb := '{}'; r jsonb; f text; changes jsonb := '{}'; v_owner uuid; v_name text; v_label text; v_type text := TG_ARGV[0];
BEGIN
  IF TG_OP <> 'INSERT' THEN o := to_jsonb(OLD); END IF;
  IF TG_OP <> 'DELETE' THEN n := to_jsonb(NEW); END IF;
  r := CASE WHEN TG_OP = 'DELETE' THEN o ELSE n END;
  -- Rows written or removed together with another record (a sale's stock, an expense's account movement, a deleted product's stock) are covered by that record's entry.
  IF (v_type IN ('expense','supplier','supplier_entry','stock','account_move','equb_entry','loan','loan_repayment') AND pg_trigger_depth() > 1)
     OR (v_type IN ('stock','account_move') AND coalesce(r->>'sale_id', r->>'supplier_entry_id', r->>'expense_id', r->>'equb_entry_id', r->>'debt_payment_id') IS NOT NULL)
     OR (v_type = 'stock' AND NOT EXISTS (SELECT 1 FROM products p WHERE p.id = (r->>'product_id')::uuid)) THEN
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