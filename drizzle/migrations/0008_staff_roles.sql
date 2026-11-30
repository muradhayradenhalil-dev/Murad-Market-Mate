CREATE TABLE public.shop_members (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  owner_id uuid NOT NULL DEFAULT auth.uid(),
  member_id uuid UNIQUE,
  email text NOT NULL,
  display_name text,
  role text NOT NULL DEFAULT 'cashier' CHECK (role IN ('manager','cashier','stock')),
  created_at timestamptz NOT NULL DEFAULT now()
);
CREATE UNIQUE INDEX shop_members_email_idx ON public.shop_members (lower(email));
GRANT SELECT, INSERT, UPDATE, DELETE ON public.shop_members TO authenticated;
GRANT ALL ON public.shop_members TO service_role;
ALTER TABLE public.shop_members ENABLE ROW LEVEL SECURITY;

CREATE OR REPLACE FUNCTION public.shop_owner_id() RETURNS uuid
LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public AS $$
  SELECT COALESCE((SELECT owner_id FROM public.shop_members WHERE member_id = auth.uid() LIMIT 1), auth.uid())
$$;

CREATE OR REPLACE FUNCTION public.shop_role() RETURNS text
LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public AS $$
  SELECT COALESCE((SELECT role FROM public.shop_members WHERE member_id = auth.uid() LIMIT 1), 'owner')
$$;

-- area: sales | credit | stock | money | admin
CREATE OR REPLACE FUNCTION public.shop_can(area text) RETURNS boolean
LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public AS $$
  SELECT CASE public.shop_role()
    WHEN 'owner' THEN true
    WHEN 'manager' THEN area <> 'admin'
    WHEN 'cashier' THEN area IN ('sales','credit')
    WHEN 'stock' THEN area = 'stock'
    ELSE false END
$$;

CREATE OR REPLACE FUNCTION public.claim_staff_invite() RETURNS text
LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
BEGIN
  UPDATE public.shop_members SET member_id = auth.uid()
  WHERE member_id IS NULL AND lower(email) = lower(auth.email()) AND owner_id <> auth.uid()
    AND NOT EXISTS (SELECT 1 FROM public.shop_members m WHERE m.member_id = auth.uid());
  RETURN public.shop_role();
END;
$$;
REVOKE ALL ON FUNCTION public.shop_owner_id(), public.shop_role(), public.shop_can(text), public.claim_staff_invite() FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.shop_owner_id(), public.shop_role(), public.shop_can(text), public.claim_staff_invite() TO authenticated;

CREATE POLICY "Owner manages staff" ON public.shop_members FOR ALL TO authenticated
  USING (owner_id = auth.uid()) WITH CHECK (owner_id = auth.uid() AND public.shop_role() = 'owner');
CREATE POLICY "Staff see own membership" ON public.shop_members FOR SELECT TO authenticated
  USING (member_id = auth.uid());

-- Stock triggers run as definer so a cashier's sale can update stock
ALTER FUNCTION public.apply_stock_movement() SECURITY DEFINER;
ALTER FUNCTION public.restore_stock_on_sale_delete() SECURITY DEFINER;

ALTER TABLE public.customers ALTER COLUMN user_id SET DEFAULT public.shop_owner_id();
ALTER TABLE public.sales ALTER COLUMN user_id SET DEFAULT public.shop_owner_id();
ALTER TABLE public.sale_items ALTER COLUMN user_id SET DEFAULT public.shop_owner_id();
ALTER TABLE public.debt_payments ALTER COLUMN user_id SET DEFAULT public.shop_owner_id();
ALTER TABLE public.expenses ALTER COLUMN user_id SET DEFAULT public.shop_owner_id();
ALTER TABLE public.products ALTER COLUMN user_id SET DEFAULT public.shop_owner_id();
ALTER TABLE public.stock_movements ALTER COLUMN user_id SET DEFAULT public.shop_owner_id();
ALTER TABLE public.money_accounts ALTER COLUMN user_id SET DEFAULT public.shop_owner_id();
ALTER TABLE public.account_transactions ALTER COLUMN user_id SET DEFAULT public.shop_owner_id();
ALTER TABLE public.suppliers ALTER COLUMN user_id SET DEFAULT public.shop_owner_id();
ALTER TABLE public.supplier_entries ALTER COLUMN user_id SET DEFAULT public.shop_owner_id();

DROP POLICY "Owners manage their customers" ON public.customers;
CREATE POLICY "Shop credit access" ON public.customers FOR ALL TO authenticated
  USING (user_id = public.shop_owner_id() AND public.shop_can('credit'))
  WITH CHECK (user_id = public.shop_owner_id() AND public.shop_can('credit'));

DROP POLICY "Owners manage their debt payments" ON public.debt_payments;
CREATE POLICY "Shop credit access" ON public.debt_payments FOR ALL TO authenticated
  USING (user_id = public.shop_owner_id() AND public.shop_can('credit'))
  WITH CHECK (user_id = public.shop_owner_id() AND public.shop_can('credit')
    AND EXISTS (SELECT 1 FROM public.customers c WHERE c.id = customer_id AND c.user_id = public.shop_owner_id()));

DROP POLICY "Owners manage their sales" ON public.sales;
CREATE POLICY "Shop sales access" ON public.sales FOR ALL TO authenticated
  USING (user_id = public.shop_owner_id() AND public.shop_can('sales'))
  WITH CHECK (user_id = public.shop_owner_id() AND public.shop_can('sales')
    AND (customer_id IS NULL OR EXISTS (SELECT 1 FROM public.customers c WHERE c.id = customer_id AND c.user_id = public.shop_owner_id())));

DROP POLICY "Owners manage their sale items" ON public.sale_items;
CREATE POLICY "Shop sales access" ON public.sale_items FOR ALL TO authenticated
  USING (user_id = public.shop_owner_id() AND public.shop_can('sales'))
  WITH CHECK (user_id = public.shop_owner_id() AND public.shop_can('sales')
    AND EXISTS (SELECT 1 FROM public.sales s WHERE s.id = sale_id AND s.user_id = public.shop_owner_id()));

DROP POLICY "Owners manage their expenses" ON public.expenses;
CREATE POLICY "Shop money access" ON public.expenses FOR ALL TO authenticated
  USING (user_id = public.shop_owner_id() AND public.shop_can('money'))
  WITH CHECK (user_id = public.shop_owner_id() AND public.shop_can('money'));

DROP POLICY "Owners manage their money accounts" ON public.money_accounts;
CREATE POLICY "Shop money access" ON public.money_accounts FOR ALL TO authenticated
  USING (user_id = public.shop_owner_id() AND public.shop_can('money'))
  WITH CHECK (user_id = public.shop_owner_id() AND public.shop_can('money'));

DROP POLICY "Owners manage their account transactions" ON public.account_transactions;
CREATE POLICY "Shop money access" ON public.account_transactions FOR ALL TO authenticated
  USING (user_id = public.shop_owner_id() AND public.shop_can('money'))
  WITH CHECK (user_id = public.shop_owner_id() AND public.shop_can('money')
    AND EXISTS (SELECT 1 FROM public.money_accounts a WHERE a.id = account_id AND a.user_id = public.shop_owner_id()));

DROP POLICY "Owners manage their products" ON public.products;
CREATE POLICY "Shop staff read products" ON public.products FOR SELECT TO authenticated
  USING (user_id = public.shop_owner_id());
CREATE POLICY "Shop stock insert products" ON public.products FOR INSERT TO authenticated
  WITH CHECK (user_id = public.shop_owner_id() AND public.shop_can('stock'));
CREATE POLICY "Shop stock update products" ON public.products FOR UPDATE TO authenticated
  USING (user_id = public.shop_owner_id() AND public.shop_can('stock'))
  WITH CHECK (user_id = public.shop_owner_id() AND public.shop_can('stock'));
CREATE POLICY "Shop stock delete products" ON public.products FOR DELETE TO authenticated
  USING (user_id = public.shop_owner_id() AND public.shop_can('stock'));

DROP POLICY "Owners manage their stock movements" ON public.stock_movements;
CREATE POLICY "Shop read stock movements" ON public.stock_movements FOR SELECT TO authenticated
  USING (user_id = public.shop_owner_id());
CREATE POLICY "Shop insert stock movements" ON public.stock_movements FOR INSERT TO authenticated
  WITH CHECK (user_id = public.shop_owner_id()
    AND (public.shop_can('stock') OR (kind = 'sale' AND public.shop_can('sales')))
    AND EXISTS (SELECT 1 FROM public.products p WHERE p.id = product_id AND p.user_id = public.shop_owner_id()));
CREATE POLICY "Shop delete stock movements" ON public.stock_movements FOR DELETE TO authenticated
  USING (user_id = public.shop_owner_id() AND (public.shop_can('stock') OR (kind = 'sale' AND public.shop_can('sales'))));
CREATE POLICY "Shop update stock movements" ON public.stock_movements FOR UPDATE TO authenticated
  USING (user_id = public.shop_owner_id() AND public.shop_can('stock'))
  WITH CHECK (user_id = public.shop_owner_id() AND public.shop_can('stock'));

DROP POLICY "Owners manage their suppliers" ON public.suppliers;
CREATE POLICY "Shop stock access" ON public.suppliers FOR ALL TO authenticated
  USING (user_id = public.shop_owner_id() AND public.shop_can('stock'))
  WITH CHECK (user_id = public.shop_owner_id() AND public.shop_can('stock'));

DROP POLICY "Owners manage their supplier entries" ON public.supplier_entries;
CREATE POLICY "Shop stock access" ON public.supplier_entries FOR ALL TO authenticated
  USING (user_id = public.shop_owner_id() AND public.shop_can('stock'))
  WITH CHECK (user_id = public.shop_owner_id() AND public.shop_can('stock')
    AND EXISTS (SELECT 1 FROM public.suppliers s WHERE s.id = supplier_id AND s.user_id = public.shop_owner_id()));