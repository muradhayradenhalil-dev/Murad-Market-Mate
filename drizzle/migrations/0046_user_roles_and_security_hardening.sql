CREATE TYPE public.app_role AS ENUM ('manager','cashier','stock','viewer');

CREATE TABLE public.user_roles (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id uuid NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
  shop_owner_id uuid NOT NULL,
  role public.app_role NOT NULL,
  created_at timestamptz NOT NULL DEFAULT now(),
  UNIQUE (user_id)
);
CREATE INDEX user_roles_shop_owner_idx ON public.user_roles (shop_owner_id);
REVOKE ALL ON public.user_roles FROM PUBLIC, anon, authenticated;
GRANT SELECT ON public.user_roles TO authenticated;
GRANT ALL ON public.user_roles TO service_role;
ALTER TABLE public.user_roles ENABLE ROW LEVEL SECURITY;
CREATE POLICY "Own role or own shop roles" ON public.user_roles FOR SELECT TO authenticated
  USING (user_id = (SELECT auth.uid()) OR shop_owner_id = (SELECT auth.uid()));

INSERT INTO public.user_roles (user_id, shop_owner_id, role)
SELECT m.member_id, m.owner_id, m.role::public.app_role
FROM public.shop_members m
WHERE m.member_id IS NOT NULL AND EXISTS (SELECT 1 FROM auth.users u WHERE u.id = m.member_id);

CREATE OR REPLACE FUNCTION public.has_role(_user_id uuid, _role public.app_role)
RETURNS boolean LANGUAGE sql STABLE SECURITY DEFINER SET search_path TO 'public' AS $$
  SELECT EXISTS (SELECT 1 FROM public.user_roles WHERE user_id = _user_id AND role = _role)
$$;
REVOKE EXECUTE ON FUNCTION public.has_role(uuid, public.app_role) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.has_role(uuid, public.app_role) TO authenticated, service_role;

CREATE OR REPLACE FUNCTION public.shop_role()
RETURNS text LANGUAGE sql STABLE SECURITY DEFINER SET search_path TO 'public' AS $$
  SELECT COALESCE((SELECT role::text FROM public.user_roles WHERE user_id = auth.uid()), 'owner')
$$;

CREATE OR REPLACE FUNCTION public.shop_owner_id()
RETURNS uuid LANGUAGE sql STABLE SECURITY DEFINER SET search_path TO 'public' AS $$
  SELECT COALESCE((SELECT shop_owner_id FROM public.user_roles WHERE user_id = auth.uid()), auth.uid())
$$;

-- The staff list keeps invitations; user_roles follows it and cannot be written by clients.
CREATE OR REPLACE FUNCTION public.sync_user_role()
RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path TO 'public' AS $$
BEGIN
  IF TG_OP IN ('UPDATE','DELETE') AND OLD.member_id IS NOT NULL AND (TG_OP = 'DELETE' OR NEW.member_id IS DISTINCT FROM OLD.member_id) THEN
    DELETE FROM public.user_roles WHERE user_id = OLD.member_id AND shop_owner_id = OLD.owner_id;
  END IF;
  IF TG_OP <> 'DELETE' AND NEW.member_id IS NOT NULL THEN
    INSERT INTO public.user_roles (user_id, shop_owner_id, role) VALUES (NEW.member_id, NEW.owner_id, NEW.role::public.app_role)
    ON CONFLICT (user_id) DO UPDATE SET shop_owner_id = EXCLUDED.shop_owner_id, role = EXCLUDED.role;
  END IF;
  IF TG_OP = 'DELETE' THEN RETURN OLD; END IF;
  RETURN NEW;
END $$;
CREATE TRIGGER shop_members_sync_role AFTER INSERT OR UPDATE OR DELETE ON public.shop_members
  FOR EACH ROW EXECUTE FUNCTION public.sync_user_role();

-- A client can never choose which account a staff row is linked to; only the invite claim links it.
CREATE OR REPLACE FUNCTION public.guard_shop_member_link()
RETURNS trigger LANGUAGE plpgsql SET search_path TO 'public' AS $$
BEGIN
  IF current_user IN ('authenticated','anon') THEN
    IF TG_OP = 'INSERT' THEN
      NEW.member_id := NULL;
    ELSE
      NEW.owner_id := OLD.owner_id;
      IF lower(NEW.email) IS DISTINCT FROM lower(OLD.email) THEN NEW.member_id := NULL; ELSE NEW.member_id := OLD.member_id; END IF;
    END IF;
  END IF;
  RETURN NEW;
END $$;
CREATE TRIGGER shop_members_guard_link BEFORE INSERT OR UPDATE ON public.shop_members
  FOR EACH ROW EXECUTE FUNCTION public.guard_shop_member_link();

CREATE OR REPLACE FUNCTION public.claim_staff_invite()
RETURNS text LANGUAGE plpgsql SECURITY DEFINER SET search_path TO 'public' AS $$
DECLARE uid uuid := auth.uid();
BEGIN
  IF uid IS NOT NULL
     AND NOT EXISTS (SELECT 1 FROM public.user_roles r WHERE r.user_id = uid)
     AND EXISTS (SELECT 1 FROM auth.users u WHERE u.id = uid AND u.email_confirmed_at IS NOT NULL)
     -- An account that already runs its own shop is never moved into another shop.
     AND NOT EXISTS (SELECT 1 FROM public.shop_profile p WHERE p.owner_id = uid)
     AND NOT EXISTS (SELECT 1 FROM public.shop_members m WHERE m.owner_id = uid)
     AND NOT EXISTS (SELECT 1 FROM public.sales s WHERE s.user_id = uid)
     AND NOT EXISTS (SELECT 1 FROM public.customers c WHERE c.user_id = uid)
     AND NOT EXISTS (SELECT 1 FROM public.products p WHERE p.user_id = uid) THEN
    UPDATE public.shop_members SET member_id = uid
    WHERE id = (SELECT m.id FROM public.shop_members m
                WHERE m.member_id IS NULL AND lower(m.email) = lower(auth.email()) AND m.owner_id <> uid
                ORDER BY m.created_at, m.id LIMIT 1);
  END IF;
  RETURN public.shop_role();
END $$;

-- Views are read-only; purchase cost hidden from staff without profit or stock permission.
CREATE VIEW public.products_read WITH (security_barrier = true) AS
  SELECT p.id, p.user_id, p.name, p.unit, p.unit_price,
         (CASE WHEN (SELECT public.shop_can('profit')) OR (SELECT public.shop_can('stock')) THEN p.unit_cost ELSE 0 END)::numeric(12,2) AS unit_cost,
         p.stock, p.low_stock_alert, p.created_at, p.bulk_unit_name, p.units_per_bulk, p.expiry_date, p.category, p.barcode, p.aliases
  FROM public.products p
  WHERE p.user_id = (SELECT public.shop_owner_id());

CREATE OR REPLACE VIEW public.low_stock_products WITH (security_invoker = true) AS
  SELECT id, user_id, name, unit, unit_price, unit_cost, stock, low_stock_alert, created_at, bulk_unit_name, units_per_bulk, expiry_date, category, barcode, aliases
  FROM public.products_read
  WHERE stock <= GREATEST(low_stock_alert, 0::numeric);

REVOKE ALL ON public.products_read, public.low_stock_products, public.sale_items_read, public.owner_sales_lines FROM PUBLIC, anon, authenticated;
GRANT SELECT ON public.products_read, public.low_stock_products, public.sale_items_read, public.owner_sales_lines TO authenticated;
GRANT SELECT ON public.products_read TO service_role;

REVOKE SELECT ON public.products FROM authenticated;
GRANT SELECT (id, user_id, name, unit, unit_price, stock, low_stock_alert, created_at, bulk_unit_name, units_per_bulk, expiry_date, category, barcode, aliases)
  ON public.products TO authenticated;

-- Cashiers: Sales and Credit only.
DROP POLICY "Shop read stock movements" ON public.stock_movements;
CREATE POLICY "Shop read stock movements" ON public.stock_movements FOR SELECT TO authenticated
  USING (user_id = (SELECT public.shop_owner_id()) AND ((SELECT public.shop_can('stock')) OR (SELECT public.shop_role()) IN ('owner','manager','viewer')));

DROP POLICY reorder_read ON public.reorder_items;
CREATE POLICY reorder_read ON public.reorder_items FOR SELECT TO authenticated
  USING (user_id = (SELECT public.shop_owner_id()) AND ((SELECT public.shop_can('stock')) OR (SELECT public.shop_role()) IN ('owner','manager','viewer')));

-- Least privilege.
REVOKE ALL ON ALL TABLES IN SCHEMA public FROM anon;
REVOKE INSERT, UPDATE, DELETE ON public.automation_runs, public.recurring_payment_events, public.shop_backups, public.record_history FROM authenticated;

DO $$
DECLARE f record;
BEGIN
  FOR f IN SELECT p.oid::regprocedure AS sig FROM pg_proc p JOIN pg_namespace n ON n.oid = p.pronamespace
           WHERE n.nspname = 'public' AND p.prorettype = 'trigger'::regtype LOOP
    EXECUTE format('REVOKE EXECUTE ON FUNCTION %s FROM PUBLIC, anon, authenticated', f.sig);
  END LOOP;
END $$;
REVOKE EXECUTE ON FUNCTION public.recurring_date(date, text, integer, integer) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.recurring_date(date, text, integer, integer) TO authenticated, service_role;