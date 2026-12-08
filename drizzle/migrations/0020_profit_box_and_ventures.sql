CREATE TABLE public.ventures (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id uuid NOT NULL DEFAULT public.shop_owner_id(),
  name text NOT NULL CHECK (length(trim(name)) > 0),
  note text,
  created_at timestamptz NOT NULL DEFAULT now()
);
CREATE TABLE public.profit_box_entries (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id uuid NOT NULL DEFAULT public.shop_owner_id(),
  venture_id uuid REFERENCES public.ventures(id) ON DELETE CASCADE,
  kind text NOT NULL CHECK (kind IN ('set_aside','withdraw','invest','venture_income','venture_expense','return')),
  amount numeric NOT NULL CHECK (amount > 0),
  entry_date date NOT NULL DEFAULT current_date,
  note text,
  created_at timestamptz NOT NULL DEFAULT now(),
  CHECK ((kind IN ('set_aside','withdraw')) = (venture_id IS NULL))
);
GRANT SELECT, INSERT, UPDATE, DELETE ON public.ventures, public.profit_box_entries TO authenticated;
GRANT ALL ON public.ventures, public.profit_box_entries TO service_role;
ALTER TABLE public.ventures ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.profit_box_entries ENABLE ROW LEVEL SECURITY;
CREATE POLICY "shop money ventures" ON public.ventures FOR ALL TO authenticated
  USING (user_id = public.shop_owner_id() AND public.shop_can('money'))
  WITH CHECK (user_id = public.shop_owner_id() AND public.shop_can('money'));
CREATE POLICY "shop money profit box" ON public.profit_box_entries FOR ALL TO authenticated
  USING (user_id = public.shop_owner_id() AND public.shop_can('money'))
  WITH CHECK (user_id = public.shop_owner_id() AND public.shop_can('money')
    AND (venture_id IS NULL OR EXISTS (SELECT 1 FROM public.ventures v WHERE v.id = venture_id AND v.user_id = public.shop_owner_id())));
CREATE INDEX profit_box_entries_user_idx ON public.profit_box_entries(user_id, entry_date);