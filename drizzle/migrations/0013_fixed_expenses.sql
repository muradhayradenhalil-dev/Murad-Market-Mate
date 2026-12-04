CREATE TABLE public.fixed_expenses (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id uuid NOT NULL DEFAULT shop_owner_id(),
  name text NOT NULL,
  category text NOT NULL DEFAULT 'rent',
  amount numeric NOT NULL CHECK (amount > 0),
  frequency text NOT NULL DEFAULT 'monthly' CHECK (frequency IN ('daily','weekly','monthly')),
  method text NOT NULL DEFAULT 'cash',
  account_id uuid REFERENCES public.money_accounts(id) ON DELETE SET NULL,
  last_recorded_on date,
  created_at timestamptz NOT NULL DEFAULT now()
);
GRANT SELECT, INSERT, UPDATE, DELETE ON public.fixed_expenses TO authenticated;
GRANT ALL ON public.fixed_expenses TO service_role;
ALTER TABLE public.fixed_expenses ENABLE ROW LEVEL SECURITY;
CREATE POLICY "Shop money access" ON public.fixed_expenses FOR ALL TO authenticated
  USING (user_id = shop_owner_id() AND shop_can('money'))
  WITH CHECK (user_id = shop_owner_id() AND shop_can('money') AND (account_id IS NULL OR EXISTS (SELECT 1 FROM money_accounts a WHERE a.id = account_id AND a.user_id = shop_owner_id())));
ALTER TABLE public.expenses ADD COLUMN fixed_expense_id uuid REFERENCES public.fixed_expenses(id) ON DELETE SET NULL;