ALTER TABLE public.debt_payments ADD COLUMN proof_path text;
ALTER TABLE public.debt_payments ADD CONSTRAINT debt_payments_proof_path_own
  CHECK (proof_path IS NULL OR proof_path LIKE user_id::text || '/' || id::text || '/%');

CREATE POLICY "Shop reads payment proofs" ON storage.objects FOR SELECT TO authenticated
  USING (bucket_id = 'payment-proofs' AND (storage.foldername(name))[1] = (select public.shop_owner_id())::text AND (select public.shop_can('credit')));
CREATE POLICY "Shop adds payment proofs" ON storage.objects FOR INSERT TO authenticated
  WITH CHECK (bucket_id = 'payment-proofs' AND (storage.foldername(name))[1] = (select public.shop_owner_id())::text AND (select public.shop_can('credit')));
CREATE POLICY "Owner deletes payment proofs" ON storage.objects FOR DELETE TO authenticated
  USING (bucket_id = 'payment-proofs' AND (storage.foldername(name))[1] = (select auth.uid())::text AND (select public.shop_role()) = 'owner');

CREATE OR REPLACE FUNCTION public.log_record_change()
 RETURNS trigger
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
DECLARE
  v_uid uuid := auth.uid();
  v_owner uuid;
  v_name text;
  v_customer uuid;
  v_old jsonb := to_jsonb(OLD);
  v_new jsonb;
  v_type text;
BEGIN
  IF TG_OP = 'UPDATE' THEN v_new := to_jsonb(NEW); END IF;
  IF TG_TABLE_NAME = 'sale_items' THEN
    v_type := 'sale_item';
    v_old := v_old - 'unit_cost';
    v_new := v_new - 'unit_cost';
    SELECT s.customer_id INTO v_customer FROM public.sales s WHERE s.id = (v_old->>'sale_id')::uuid;
    -- An item removed together with its sale is kept inside that sale's history entry.
    IF NOT FOUND THEN RETURN OLD; END IF;
  ELSE
    v_type := CASE TG_TABLE_NAME WHEN 'sales' THEN 'sale' ELSE 'payment' END;
    v_customer := (v_old->>'customer_id')::uuid;
  END IF;
  -- Attaching the first receipt photo adds evidence and changes nothing recorded, so it is not an edit.
  IF TG_OP = 'UPDATE' AND (v_new = v_old OR (v_old->>'proof_path' IS NULL AND (v_new - 'proof_path') = (v_old - 'proof_path'))) THEN RETURN NEW; END IF;
  IF TG_OP = 'DELETE' AND TG_TABLE_NAME = 'sales' THEN
    v_old := v_old || jsonb_build_object('items', COALESCE(
      (SELECT jsonb_agg(to_jsonb(i) - 'unit_cost' ORDER BY i.created_at, i.id) FROM public.sale_items i WHERE i.sale_id = (v_old->>'id')::uuid), '[]'::jsonb));
  END IF;
  v_owner := (v_old->>'user_id')::uuid;
  IF v_uid IS NOT NULL AND v_uid <> v_owner THEN
    SELECT COALESCE(NULLIF(m.display_name, ''), m.email) INTO v_name FROM public.shop_members m WHERE m.member_id = v_uid LIMIT 1;
  END IF;
  INSERT INTO public.record_history (user_id, customer_id, record_type, record_id, action, old_row, changed_by, changed_by_name)
  VALUES (v_owner, v_customer, v_type, (v_old->>'id')::uuid, CASE TG_OP WHEN 'DELETE' THEN 'deleted' ELSE 'edited' END, v_old, v_uid, v_name);
  IF TG_OP = 'DELETE' THEN RETURN OLD; END IF;
  RETURN NEW;
END $function$;