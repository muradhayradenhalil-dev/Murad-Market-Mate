CREATE TABLE public.suppliers (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id uuid NOT NULL DEFAULT auth.uid(),
  name text NOT NULL,
  phone text,
  note text,
  created_at timestamptz NOT NULL DEFAULT now()
);
GRANT SELECT, INSERT, UPDATE, DELETE ON public.suppliers TO authenticated;
GRANT ALL ON public.suppliers TO service_role;
ALTER TABLE public.suppliers ENABLE ROW LEVEL SECURITY;
CREATE POLICY "Owners manage their suppliers" ON public.suppliers FOR ALL TO authenticated
  USING (user_id = auth.uid()) WITH CHECK (user_id = auth.uid());

CREATE TABLE public.supplier_entries (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id uuid NOT NULL DEFAULT auth.uid(),
  supplier_id uuid NOT NULL REFERENCES public.suppliers(id) ON DELETE CASCADE,
  kind text NOT NULL CHECK (kind IN ('delivery','payment')),
  amount numeric NOT NULL CHECK (amount >= 0),
  method text,
  product_id uuid REFERENCES public.products(id) ON DELETE SET NULL,
  quantity numeric,
  entry_date date NOT NULL DEFAULT CURRENT_DATE,
  note text,
  created_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX supplier_entries_supplier_idx ON public.supplier_entries(supplier_id);
CREATE INDEX supplier_entries_product_idx ON public.supplier_entries(product_id);
GRANT SELECT, INSERT, UPDATE, DELETE ON public.supplier_entries TO authenticated;
GRANT ALL ON public.supplier_entries TO service_role;
ALTER TABLE public.supplier_entries ENABLE ROW LEVEL SECURITY;
CREATE POLICY "Owners manage their supplier entries" ON public.supplier_entries FOR ALL TO authenticated
  USING (user_id = auth.uid())
  WITH CHECK (user_id = auth.uid() AND EXISTS (SELECT 1 FROM public.suppliers s WHERE s.id = supplier_id AND s.user_id = auth.uid()));