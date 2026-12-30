CREATE TABLE public.platform_admins (user_id uuid PRIMARY KEY, created_at timestamptz NOT NULL DEFAULT now());
REVOKE ALL ON public.platform_admins FROM PUBLIC, anon, authenticated;
GRANT ALL ON public.platform_admins TO service_role;
ALTER TABLE public.platform_admins ENABLE ROW LEVEL SECURITY;
-- Readable only through is_platform_admin(); no app role can add itself.
INSERT INTO public.platform_admins(user_id) VALUES ('03becb2a-b188-4e9b-aa07-b69a9882214c');

CREATE FUNCTION public.is_platform_admin() RETURNS boolean LANGUAGE sql STABLE SECURITY DEFINER SET search_path TO 'public' AS $$
  SELECT EXISTS (SELECT 1 FROM platform_admins WHERE user_id = auth.uid())
$$;
REVOKE ALL ON FUNCTION public.is_platform_admin() FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.is_platform_admin() TO authenticated, service_role;

CREATE TABLE public.plan_settings (
  id boolean PRIMARY KEY DEFAULT true CHECK (id),
  monthly_price numeric(10,2) NOT NULL CHECK (monthly_price > 0 AND monthly_price < 1000000),
  trial_days integer NOT NULL CHECK (trial_days BETWEEN 0 AND 365),
  payee_name text CHECK (length(payee_name) <= 120),
  telebirr_number text CHECK (length(telebirr_number) <= 60),
  bank_account text CHECK (length(bank_account) <= 120)
);
INSERT INTO public.plan_settings(monthly_price, trial_days) VALUES (100, 30);
REVOKE ALL ON public.plan_settings FROM PUBLIC, anon, authenticated;
GRANT SELECT, UPDATE ON public.plan_settings TO authenticated;
GRANT ALL ON public.plan_settings TO service_role;
ALTER TABLE public.plan_settings ENABLE ROW LEVEL SECURITY;
CREATE POLICY "Signed-in read plan" ON public.plan_settings FOR SELECT TO authenticated USING (true);
CREATE POLICY "App owner edits plan" ON public.plan_settings FOR UPDATE TO authenticated USING ((SELECT public.is_platform_admin())) WITH CHECK ((SELECT public.is_platform_admin()));

CREATE TABLE public.plan_payments (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  owner_id uuid NOT NULL,
  months integer NOT NULL CHECK (months BETWEEN 1 AND 12),
  amount numeric(12,2) NOT NULL CHECK (amount > 0),
  method text NOT NULL CHECK (method IN ('telebirr','bank')),
  reference text NOT NULL CHECK (reference ~ '^[A-Z0-9]{6,40}$'),
  status text NOT NULL DEFAULT 'pending' CHECK (status IN ('pending','approved','declined')),
  paid_from date,
  paid_until date,
  created_at timestamptz NOT NULL DEFAULT now(),
  decided_at timestamptz,
  decided_by uuid
);
CREATE UNIQUE INDEX plan_payments_reference_once ON public.plan_payments (reference) WHERE status <> 'declined';
CREATE UNIQUE INDEX plan_payments_one_waiting ON public.plan_payments (owner_id) WHERE status = 'pending';
CREATE INDEX plan_payments_owner ON public.plan_payments (owner_id, created_at DESC);
REVOKE ALL ON public.plan_payments FROM PUBLIC, anon, authenticated;
GRANT SELECT ON public.plan_payments TO authenticated;
GRANT ALL ON public.plan_payments TO service_role;
ALTER TABLE public.plan_payments ENABLE ROW LEVEL SECURITY;
CREATE POLICY "Own plan payments" ON public.plan_payments FOR SELECT TO authenticated USING (owner_id = (SELECT auth.uid()) OR (SELECT public.is_platform_admin()));

CREATE FUNCTION public.plan_trial_end(p_owner uuid) RETURNS date LANGUAGE sql STABLE SECURITY DEFINER SET search_path TO 'public' AS $$
  SELECT (u.created_at AT TIME ZONE 'Africa/Addis_Ababa')::date + s.trial_days FROM auth.users u, plan_settings s WHERE u.id = p_owner
$$;
REVOKE ALL ON FUNCTION public.plan_trial_end(uuid) FROM PUBLIC, anon, authenticated;

CREATE FUNCTION public.my_plan() RETURNS TABLE(is_admin boolean, trial_ends date, paid_until date, waiting integer) LANGUAGE sql STABLE SECURITY DEFINER SET search_path TO 'public' AS $$
  SELECT is_platform_admin(), plan_trial_end(auth.uid()),
    (SELECT max(p.paid_until) FROM plan_payments p WHERE p.owner_id = auth.uid() AND p.status = 'approved'),
    (SELECT count(*)::int FROM plan_payments p WHERE p.status = 'pending' AND (p.owner_id = auth.uid() OR is_platform_admin()))
  WHERE auth.uid() IS NOT NULL AND shop_role() = 'owner'
$$;
REVOKE ALL ON FUNCTION public.my_plan() FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.my_plan() TO authenticated;

CREATE FUNCTION public.submit_plan_payment(p_months integer, p_method text, p_reference text) RETURNS uuid LANGUAGE plpgsql SECURITY DEFINER SET search_path TO 'public' AS $$
DECLARE v_id uuid;
BEGIN
  IF auth.uid() IS NULL OR shop_role() <> 'owner' THEN RAISE EXCEPTION 'Owner access required' USING ERRCODE = '42501'; END IF;
  IF p_months IS NULL OR p_months NOT BETWEEN 1 AND 12 THEN RAISE EXCEPTION 'Choose 1 to 12 months'; END IF;
  INSERT INTO plan_payments(owner_id, months, amount, method, reference)
    SELECT auth.uid(), p_months, s.monthly_price * p_months, p_method, upper(regexp_replace(coalesce(p_reference, ''), '\s', '', 'g')) FROM plan_settings s
    RETURNING id INTO v_id;
  RETURN v_id;
END $$;
REVOKE ALL ON FUNCTION public.submit_plan_payment(integer, text, text) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.submit_plan_payment(integer, text, text) TO authenticated;

CREATE FUNCTION public.decide_plan_payment(p_id uuid, p_approve boolean) RETURNS date LANGUAGE plpgsql SECURITY DEFINER SET search_path TO 'public' AS $$
DECLARE v plan_payments; v_from date;
BEGIN
  IF NOT is_platform_admin() THEN RAISE EXCEPTION 'App owner access required' USING ERRCODE = '42501'; END IF;
  SELECT * INTO v FROM plan_payments WHERE id = p_id FOR UPDATE;
  IF NOT FOUND OR v.status <> 'pending' THEN RAISE EXCEPTION 'This payment was already decided'; END IF;
  IF p_approve THEN
    -- Paid time never overlaps free days or months already paid.
    SELECT greatest((now() AT TIME ZONE 'Africa/Addis_Ababa')::date, plan_trial_end(v.owner_id), max(p.paid_until)) INTO v_from
      FROM plan_payments p WHERE p.owner_id = v.owner_id AND p.status = 'approved';
    UPDATE plan_payments SET status = 'approved', paid_from = v_from, paid_until = (v_from + make_interval(months => v.months))::date, decided_at = now(), decided_by = auth.uid() WHERE id = p_id;
  ELSE
    UPDATE plan_payments SET status = 'declined', decided_at = now(), decided_by = auth.uid() WHERE id = p_id;
  END IF;
  RETURN (SELECT paid_until FROM plan_payments WHERE id = p_id);
END $$;
REVOKE ALL ON FUNCTION public.decide_plan_payment(uuid, boolean) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.decide_plan_payment(uuid, boolean) TO authenticated;

CREATE FUNCTION public.plan_shops() RETURNS TABLE(owner_id uuid, shop_name text, email text, joined_on date, trial_ends date, paid_until date) LANGUAGE sql STABLE SECURITY DEFINER SET search_path TO 'public' AS $$
  SELECT u.id, s.store_name, u.email::text, (u.created_at AT TIME ZONE 'Africa/Addis_Ababa')::date, plan_trial_end(u.id),
    (SELECT max(p.paid_until) FROM plan_payments p WHERE p.owner_id = u.id AND p.status = 'approved')
  FROM auth.users u LEFT JOIN shop_profile s ON s.owner_id = u.id
  WHERE is_platform_admin()
    AND NOT EXISTS (SELECT 1 FROM user_roles r WHERE r.user_id = u.id)
    AND NOT EXISTS (SELECT 1 FROM platform_admins a WHERE a.user_id = u.id)
  ORDER BY u.created_at DESC, u.id
$$;
REVOKE ALL ON FUNCTION public.plan_shops() FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.plan_shops() TO authenticated;