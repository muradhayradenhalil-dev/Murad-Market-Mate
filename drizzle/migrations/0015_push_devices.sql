CREATE TABLE public.push_devices (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id uuid NOT NULL DEFAULT auth.uid(),
  owner_id uuid NOT NULL DEFAULT public.shop_owner_id(),
  token text NOT NULL UNIQUE,
  lang text NOT NULL DEFAULT 'en',
  created_at timestamptz NOT NULL DEFAULT now()
);
GRANT SELECT, INSERT, UPDATE, DELETE ON public.push_devices TO authenticated;
GRANT ALL ON public.push_devices TO service_role;
ALTER TABLE public.push_devices ENABLE ROW LEVEL SECURITY;
CREATE POLICY "own devices select" ON public.push_devices FOR SELECT TO authenticated USING (user_id = auth.uid());
CREATE POLICY "own devices insert" ON public.push_devices FOR INSERT TO authenticated WITH CHECK (user_id = auth.uid() AND owner_id = public.shop_owner_id());
CREATE POLICY "own devices update" ON public.push_devices FOR UPDATE TO authenticated USING (user_id = auth.uid()) WITH CHECK (user_id = auth.uid() AND owner_id = public.shop_owner_id());
CREATE POLICY "own devices delete" ON public.push_devices FOR DELETE TO authenticated USING (user_id = auth.uid());