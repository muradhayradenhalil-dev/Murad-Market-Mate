ALTER TABLE public.money_accounts DROP CONSTRAINT IF EXISTS money_accounts_kind_check;
ALTER TABLE public.money_accounts ADD CONSTRAINT money_accounts_kind_check CHECK (kind IN ('bank','telebirr','cash','card'));

CREATE TABLE public.shop_profile (
  owner_id uuid PRIMARY KEY DEFAULT auth.uid(),
  store_name text,
  address text,
  phone text,
  tin text,
  receipt_footer text,
  logo_path text,
  updated_at timestamptz NOT NULL DEFAULT now()
);
GRANT SELECT, INSERT, UPDATE ON public.shop_profile TO authenticated;
GRANT ALL ON public.shop_profile TO service_role;
ALTER TABLE public.shop_profile ENABLE ROW LEVEL SECURITY;
CREATE POLICY "Shop reads profile" ON public.shop_profile FOR SELECT TO authenticated USING (owner_id = public.shop_owner_id());
CREATE POLICY "Owner inserts profile" ON public.shop_profile FOR INSERT TO authenticated WITH CHECK (owner_id = auth.uid() AND public.shop_role() = 'owner');
CREATE POLICY "Owner updates profile" ON public.shop_profile FOR UPDATE TO authenticated USING (owner_id = auth.uid() AND public.shop_role() = 'owner') WITH CHECK (owner_id = auth.uid());

CREATE TABLE public.equb_groups (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id uuid NOT NULL DEFAULT public.shop_owner_id(),
  name text NOT NULL,
  contribution numeric NOT NULL DEFAULT 0,
  frequency text NOT NULL DEFAULT 'weekly' CHECK (frequency IN ('daily','weekly','monthly')),
  members integer NOT NULL DEFAULT 1,
  start_date date NOT NULL DEFAULT CURRENT_DATE,
  note text,
  created_at timestamptz NOT NULL DEFAULT now()
);
GRANT SELECT, INSERT, UPDATE, DELETE ON public.equb_groups TO authenticated;
GRANT ALL ON public.equb_groups TO service_role;
ALTER TABLE public.equb_groups ENABLE ROW LEVEL SECURITY;
CREATE POLICY "Shop money access" ON public.equb_groups FOR ALL TO authenticated
  USING (user_id = public.shop_owner_id() AND public.shop_can('money'))
  WITH CHECK (user_id = public.shop_owner_id() AND public.shop_can('money'));

CREATE TABLE public.equb_entries (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id uuid NOT NULL DEFAULT public.shop_owner_id(),
  group_id uuid NOT NULL REFERENCES public.equb_groups(id) ON DELETE CASCADE,
  kind text NOT NULL CHECK (kind IN ('contribution','payout')),
  amount numeric NOT NULL,
  entry_date date NOT NULL DEFAULT CURRENT_DATE,
  note text,
  created_at timestamptz NOT NULL DEFAULT now()
);
GRANT SELECT, INSERT, UPDATE, DELETE ON public.equb_entries TO authenticated;
GRANT ALL ON public.equb_entries TO service_role;
ALTER TABLE public.equb_entries ENABLE ROW LEVEL SECURITY;
CREATE POLICY "Shop money access" ON public.equb_entries FOR ALL TO authenticated
  USING (user_id = public.shop_owner_id() AND public.shop_can('money'))
  WITH CHECK (user_id = public.shop_owner_id() AND public.shop_can('money')
    AND EXISTS (SELECT 1 FROM public.equb_groups g WHERE g.id = equb_entries.group_id AND g.user_id = public.shop_owner_id()));

CREATE POLICY "Shop reads logo" ON storage.objects FOR SELECT TO authenticated
  USING (bucket_id = 'shop-logos' AND (storage.foldername(name))[1] = public.shop_owner_id()::text);
CREATE POLICY "Owner uploads logo" ON storage.objects FOR INSERT TO authenticated
  WITH CHECK (bucket_id = 'shop-logos' AND (storage.foldername(name))[1] = auth.uid()::text AND public.shop_role() = 'owner');
CREATE POLICY "Owner updates logo" ON storage.objects FOR UPDATE TO authenticated
  USING (bucket_id = 'shop-logos' AND (storage.foldername(name))[1] = auth.uid()::text AND public.shop_role() = 'owner');
CREATE POLICY "Owner deletes logo" ON storage.objects FOR DELETE TO authenticated
  USING (bucket_id = 'shop-logos' AND (storage.foldername(name))[1] = auth.uid()::text AND public.shop_role() = 'owner');