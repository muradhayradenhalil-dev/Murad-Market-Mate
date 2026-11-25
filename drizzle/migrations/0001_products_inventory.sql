CREATE TABLE public.products (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id uuid NOT NULL DEFAULT auth.uid(),
  name text NOT NULL,
  unit text NOT NULL DEFAULT 'piece' CHECK (unit IN ('kg','g','piece','liter')),
  unit_price numeric(12,2) NOT NULL DEFAULT 0 CHECK (unit_price >= 0),
  unit_cost numeric(12,2) NOT NULL DEFAULT 0 CHECK (unit_cost >= 0),
  stock numeric(12,3) NOT NULL DEFAULT 0,
  low_stock_alert numeric(12,3) NOT NULL DEFAULT 0 CHECK (low_stock_alert >= 0),
  created_at timestamptz NOT NULL DEFAULT now()
);
GRANT SELECT, INSERT, UPDATE, DELETE ON public.products TO authenticated;
GRANT ALL ON public.products TO service_role;
ALTER TABLE public.products ENABLE ROW LEVEL SECURITY;
CREATE POLICY "Owners manage their products" ON public.products FOR ALL TO authenticated
  USING (user_id = auth.uid()) WITH CHECK (user_id = auth.uid());
CREATE INDEX products_user_idx ON public.products(user_id);

CREATE TABLE public.stock_movements (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id uuid NOT NULL DEFAULT auth.uid(),
  product_id uuid NOT NULL REFERENCES public.products(id) ON DELETE CASCADE,
  kind text NOT NULL CHECK (kind IN ('in','sale','adjust')),
  quantity numeric(12,3) NOT NULL,
  unit_cost numeric(12,2),
  sale_id uuid REFERENCES public.sales(id) ON DELETE SET NULL,
  note text,
  moved_on date NOT NULL DEFAULT current_date,
  created_at timestamptz NOT NULL DEFAULT now()
);
GRANT SELECT, INSERT, UPDATE, DELETE ON public.stock_movements TO authenticated;
GRANT ALL ON public.stock_movements TO service_role;
ALTER TABLE public.stock_movements ENABLE ROW LEVEL SECURITY;
CREATE POLICY "Owners manage their stock movements" ON public.stock_movements FOR ALL TO authenticated
  USING (user_id = auth.uid())
  WITH CHECK (user_id = auth.uid() AND EXISTS (SELECT 1 FROM public.products p WHERE p.id = product_id AND p.user_id = auth.uid()));
CREATE INDEX stock_movements_product_idx ON public.stock_movements(product_id);
CREATE INDEX stock_movements_sale_idx ON public.stock_movements(sale_id);

ALTER TABLE public.sale_items ADD COLUMN product_id uuid REFERENCES public.products(id) ON DELETE SET NULL;
ALTER TABLE public.sale_items ADD COLUMN unit text;
CREATE INDEX sale_items_product_idx ON public.sale_items(product_id);

-- Keep product stock in sync with movements
CREATE OR REPLACE FUNCTION public.apply_stock_movement() RETURNS trigger
LANGUAGE plpgsql SECURITY INVOKER SET search_path = public AS $$
BEGIN
  IF TG_OP = 'INSERT' THEN
    UPDATE public.products SET stock = stock + NEW.quantity WHERE id = NEW.product_id;
    RETURN NEW;
  ELSIF TG_OP = 'DELETE' THEN
    UPDATE public.products SET stock = stock - OLD.quantity WHERE id = OLD.product_id;
    RETURN OLD;
  END IF;
  RETURN NULL;
END;
$$;
CREATE TRIGGER stock_movements_apply AFTER INSERT OR DELETE ON public.stock_movements
  FOR EACH ROW EXECUTE FUNCTION public.apply_stock_movement();

-- Deleting a sale returns its stock
CREATE OR REPLACE FUNCTION public.restore_stock_on_sale_delete() RETURNS trigger
LANGUAGE plpgsql SECURITY INVOKER SET search_path = public AS $$
BEGIN
  DELETE FROM public.stock_movements WHERE sale_id = OLD.id AND kind = 'sale';
  RETURN OLD;
END;
$$;
CREATE TRIGGER sales_restore_stock BEFORE DELETE ON public.sales
  FOR EACH ROW EXECUTE FUNCTION public.restore_stock_on_sale_delete();

CREATE OR REPLACE FUNCTION public.create_sale(
  p_sale_date date, p_payment_method text, p_customer_id uuid, p_note text, p_items jsonb
) RETURNS uuid
LANGUAGE plpgsql SECURITY INVOKER SET search_path = public AS $$
DECLARE
  v_sale_id uuid;
  v_item jsonb;
  v_pid uuid;
  v_qty numeric;
BEGIN
  IF p_items IS NULL OR jsonb_array_length(p_items) = 0 THEN
    RAISE EXCEPTION 'A sale needs at least one item';
  END IF;

  INSERT INTO public.sales (sale_date, payment_method, customer_id, note)
  VALUES (COALESCE(p_sale_date, current_date), p_payment_method,
          CASE WHEN p_payment_method = 'credit' THEN p_customer_id ELSE NULL END, p_note)
  RETURNING id INTO v_sale_id;

  FOR v_item IN SELECT * FROM jsonb_array_elements(p_items) LOOP
    v_pid := NULLIF(v_item->>'product_id', '')::uuid;
    v_qty := (v_item->>'quantity')::numeric;
    INSERT INTO public.sale_items (sale_id, item_name, quantity, unit_price, unit_cost, product_id, unit)
    VALUES (v_sale_id, v_item->>'item_name', v_qty, (v_item->>'unit_price')::numeric,
            COALESCE((v_item->>'unit_cost')::numeric, 0), v_pid, NULLIF(v_item->>'unit', ''));
    IF v_pid IS NOT NULL THEN
      INSERT INTO public.stock_movements (product_id, kind, quantity, sale_id, moved_on)
      VALUES (v_pid, 'sale', -v_qty, v_sale_id, COALESCE(p_sale_date, current_date));
    END IF;
  END LOOP;

  RETURN v_sale_id;
END;
$$;