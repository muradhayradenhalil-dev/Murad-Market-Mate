CREATE TABLE public.day_closings (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id uuid NOT NULL DEFAULT public.shop_owner_id(),
  closing_date date NOT NULL,
  opening_cash numeric(14,2) NOT NULL CHECK (opening_cash >= 0 AND opening_cash < 100000000000),
  cash_in numeric(14,2) NOT NULL CHECK (cash_in >= 0 AND cash_in < 100000000000),
  cash_out numeric(14,2) NOT NULL CHECK (cash_out >= 0 AND cash_out < 100000000000),
  counted_cash numeric(14,2) NOT NULL CHECK (counted_cash >= 0 AND counted_cash < 100000000000),
  taken_out numeric(14,2) NOT NULL DEFAULT 0 CHECK (taken_out >= 0 AND taken_out < 100000000000),
  expected_cash numeric(16,2) GENERATED ALWAYS AS (opening_cash + cash_in - cash_out) STORED,
  difference numeric(16,2) GENERATED ALWAYS AS (counted_cash - (opening_cash + cash_in - cash_out)) STORED,
  left_cash numeric(16,2) GENERATED ALWAYS AS (counted_cash - taken_out) STORED,
  note text CHECK (note IS NULL OR length(note) <= 500),
  closed_by uuid,
  closed_by_name text,
  created_at timestamptz NOT NULL DEFAULT now(),
  reopened_at timestamptz,
  CONSTRAINT day_closings_taken_within_count CHECK (taken_out <= counted_cash)
);
CREATE UNIQUE INDEX day_closings_one_active ON public.day_closings (user_id, closing_date) WHERE reopened_at IS NULL;
CREATE INDEX day_closings_history ON public.day_closings (user_id, closing_date DESC, created_at DESC);

-- No DELETE, and reopening is the only change: closings are part of the shop's history.
GRANT SELECT, INSERT ON public.day_closings TO authenticated;
GRANT UPDATE (reopened_at) ON public.day_closings TO authenticated;
GRANT ALL ON public.day_closings TO service_role;
ALTER TABLE public.day_closings ENABLE ROW LEVEL SECURITY;

-- The cash figures come from sales, customer payments and supplier payments, so all three areas are needed.
CREATE POLICY "Shop closing read" ON public.day_closings FOR SELECT TO authenticated
  USING (user_id = public.shop_owner_id() AND (SELECT public.shop_can('money')) AND (SELECT public.shop_can('credit')) AND (SELECT public.shop_can('stock')));
CREATE POLICY "Shop closing insert" ON public.day_closings FOR INSERT TO authenticated
  WITH CHECK (user_id = public.shop_owner_id() AND (SELECT public.shop_can('money')) AND (SELECT public.shop_can('credit')) AND (SELECT public.shop_can('stock')) AND (SELECT public.shop_can_write()));
CREATE POLICY "Owner reopens closing" ON public.day_closings FOR UPDATE TO authenticated
  USING (user_id = public.shop_owner_id() AND (SELECT public.shop_can('admin')))
  WITH CHECK (user_id = public.shop_owner_id() AND (SELECT public.shop_can('admin')));

CREATE FUNCTION public.stamp_day_closing() RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path TO 'public' AS $$
BEGIN
  IF TG_OP = 'UPDATE' THEN
    -- A reopened closing stays reopened, stamped with the real time.
    NEW.reopened_at := COALESCE(OLD.reopened_at, now());
    RETURN NEW;
  END IF;
  IF NEW.closing_date > (now() AT TIME ZONE 'Africa/Addis_Ababa')::date THEN
    RAISE EXCEPTION 'A future day cannot be closed' USING ERRCODE = '22023';
  END IF;
  NEW.created_at := now();
  NEW.reopened_at := NULL;
  NEW.closed_by := auth.uid();
  NEW.closed_by_name := NULL;
  IF NEW.closed_by IS NOT NULL AND NEW.closed_by <> NEW.user_id THEN
    SELECT COALESCE(NULLIF(display_name, ''), email) INTO NEW.closed_by_name FROM shop_members WHERE member_id = NEW.closed_by LIMIT 1;
  END IF;
  RETURN NEW;
END $$;
REVOKE ALL ON FUNCTION public.stamp_day_closing() FROM PUBLIC, anon, authenticated;
CREATE TRIGGER day_closings_stamp BEFORE INSERT OR UPDATE ON public.day_closings FOR EACH ROW EXECUTE FUNCTION public.stamp_day_closing();