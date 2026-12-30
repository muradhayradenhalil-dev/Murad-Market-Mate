ALTER TABLE public.sales ADD COLUMN late_entry boolean NOT NULL DEFAULT false, ADD COLUMN synced_at timestamptz;
ALTER TABLE public.debt_payments ADD COLUMN client_request_id uuid, ADD COLUMN synced_at timestamptz;
ALTER TABLE public.expenses ADD COLUMN client_request_id uuid, ADD COLUMN synced_at timestamptz;
CREATE UNIQUE INDEX debt_payments_request_once ON public.debt_payments (user_id, client_request_id) WHERE client_request_id IS NOT NULL;
CREATE UNIQUE INDEX expenses_request_once ON public.expenses (user_id, client_request_id) WHERE client_request_id IS NOT NULL;

-- The original time and the marks come only from save_entry (transaction settings); a direct write cannot set them.
CREATE FUNCTION public.stamp_phone_entry() RETURNS trigger LANGUAGE plpgsql SET search_path TO 'public' AS $$
DECLARE made timestamptz := nullif(current_setting('app.made_at', true), '')::timestamptz; req uuid := nullif(current_setting('app.request_id', true), '')::uuid;
BEGIN
  IF TG_OP = 'UPDATE' THEN
    NEW.synced_at := OLD.synced_at;
    IF TG_TABLE_NAME = 'sales' THEN NEW.late_entry := OLD.late_entry; ELSE NEW.client_request_id := OLD.client_request_id; END IF;
    RETURN NEW;
  END IF;
  IF made IS NOT NULL THEN NEW.created_at := made; END IF;
  IF TG_TABLE_NAME = 'sale_items' THEN RETURN NEW; END IF;
  NEW.synced_at := CASE WHEN made IS NULL THEN NULL ELSE now() END;
  IF TG_TABLE_NAME = 'sales' THEN NEW.late_entry := coalesce(current_setting('app.late_entry', true), '') = 'on';
  ELSE NEW.client_request_id := req; END IF;
  RETURN NEW;
END $$;
REVOKE ALL ON FUNCTION public.stamp_phone_entry() FROM PUBLIC, anon, authenticated;
CREATE TRIGGER zz_phone_entry BEFORE INSERT OR UPDATE ON public.sales FOR EACH ROW EXECUTE FUNCTION public.stamp_phone_entry();
CREATE TRIGGER zz_phone_entry BEFORE INSERT ON public.sale_items FOR EACH ROW EXECUTE FUNCTION public.stamp_phone_entry();
CREATE TRIGGER zz_phone_entry BEFORE INSERT OR UPDATE ON public.debt_payments FOR EACH ROW EXECUTE FUNCTION public.stamp_phone_entry();
CREATE TRIGGER zz_phone_entry BEFORE INSERT OR UPDATE ON public.expenses FOR EACH ROW EXECUTE FUNCTION public.stamp_phone_entry();

-- One retry-safe way in for entries made on a phone: the caller's own access rules apply to every step.
CREATE FUNCTION public.save_entry(p_kind text, p_request_id uuid, p_data jsonb, p_made_at timestamptz DEFAULT NULL, p_late boolean DEFAULT false) RETURNS uuid LANGUAGE plpgsql SECURITY INVOKER SET search_path TO 'public' AS $$
DECLARE v_id uuid; v_made timestamptz := p_made_at; v_owner uuid := shop_owner_id(); c jsonb := p_data->'new_customer'; f uuid;
BEGIN
  IF auth.uid() IS NULL THEN RAISE EXCEPTION 'Not signed in' USING ERRCODE = '42501'; END IF;
  IF p_request_id IS NULL THEN RAISE EXCEPTION 'Entry id required'; END IF;
  -- A phone clock that is ahead, or an entry older than 90 days, gets the real time.
  IF v_made > now() OR v_made < now() - interval '90 days' THEN v_made := now(); END IF;
  PERFORM pg_advisory_xact_lock(hashtextextended('entry' || v_owner::text || p_request_id::text, 0));
  PERFORM set_config('app.made_at', coalesce(v_made::text, ''), true), set_config('app.request_id', p_request_id::text, true), set_config('app.late_entry', CASE WHEN p_late THEN 'on' ELSE '' END, true);
  IF p_kind = 'sale' THEN
    SELECT id INTO v_id FROM sales WHERE user_id = v_owner AND client_request_id = p_request_id;
    IF v_id IS NULL THEN
      IF c->>'id' IS NOT NULL AND NOT EXISTS (SELECT 1 FROM customers WHERE id = (c->>'id')::uuid) THEN
        INSERT INTO customers(id, name) VALUES ((c->>'id')::uuid, btrim(c->>'name'));
      END IF;
      v_id := save_sale(NULL, p_request_id, (p_data->>'sale_date')::date, p_data->>'payment_method', (p_data->>'customer_id')::uuid, p_data->>'note', p_data->'items', (p_data->>'account_id')::uuid);
    END IF;
  ELSIF p_kind = 'payment' THEN
    SELECT id INTO v_id FROM debt_payments WHERE user_id = v_owner AND client_request_id = p_request_id;
    IF v_id IS NULL THEN
      v_id := record_debt_payment((p_data->>'customer_id')::uuid, (p_data->>'amount')::numeric, p_data->>'method', (p_data->>'paid_on')::date, coalesce(p_data->>'note', ''), (p_data->>'account_id')::uuid, coalesce(p_data->'allocations', '[]'));
    END IF;
  ELSIF p_kind = 'expense' THEN
    SELECT id INTO v_id FROM expenses WHERE user_id = v_owner AND client_request_id = p_request_id;
    IF v_id IS NULL THEN
      f := (p_data->>'fixed_expense_id')::uuid;
      INSERT INTO expenses(expense_date, category, description, amount, method, account_id, spread_days, fixed_expense_id)
      VALUES ((p_data->>'expense_date')::date, p_data->>'category', nullif(btrim(p_data->>'description'), ''), (p_data->>'amount')::numeric, p_data->>'method', (p_data->>'account_id')::uuid, coalesce((p_data->>'spread_days')::int, 1), f) RETURNING id INTO v_id;
      IF f IS NOT NULL THEN UPDATE fixed_expenses SET last_recorded_on = greatest(coalesce(last_recorded_on, (p_data->>'expense_date')::date), (p_data->>'expense_date')::date) WHERE id = f; END IF;
    END IF;
  ELSE RAISE EXCEPTION 'Unknown entry';
  END IF;
  PERFORM set_config('app.made_at', '', true), set_config('app.request_id', '', true), set_config('app.late_entry', '', true);
  RETURN v_id;
END $$;
REVOKE ALL ON FUNCTION public.save_entry(text, uuid, jsonb, timestamptz, boolean) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.save_entry(text, uuid, jsonb, timestamptz, boolean) TO authenticated;

DROP TRIGGER expenses_audit ON public.expenses;
CREATE TRIGGER expenses_audit AFTER INSERT OR DELETE OR UPDATE ON public.expenses FOR EACH ROW EXECUTE FUNCTION log_managed_change('expense', 'amount,category,description,method,expense_date,synced_at');

CREATE TABLE public.credit_readings (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id uuid NOT NULL DEFAULT auth.uid(),
  credits numeric NOT NULL CHECK (credits >= 0 AND credits < 10000000),
  read_at timestamptz NOT NULL DEFAULT now()
);
GRANT SELECT, INSERT ON public.credit_readings TO authenticated;
GRANT ALL ON public.credit_readings TO service_role;
ALTER TABLE public.credit_readings ENABLE ROW LEVEL SECURITY;
CREATE POLICY "App owner reads credit notes" ON public.credit_readings FOR SELECT TO authenticated USING (user_id = auth.uid() AND (SELECT public.is_platform_admin()));
CREATE POLICY "App owner adds credit notes" ON public.credit_readings FOR INSERT TO authenticated WITH CHECK (user_id = auth.uid() AND (SELECT public.is_platform_admin()));
CREATE INDEX credit_readings_latest ON public.credit_readings (user_id, read_at DESC);