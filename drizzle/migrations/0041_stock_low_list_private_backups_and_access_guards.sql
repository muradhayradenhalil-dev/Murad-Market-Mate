CREATE VIEW public.low_stock_products WITH (security_invoker=true) AS SELECT * FROM public.products WHERE stock<=greatest(low_stock_alert,0);
GRANT SELECT ON public.low_stock_products TO authenticated;
CREATE TABLE public.shop_backups(id uuid PRIMARY KEY DEFAULT gen_random_uuid(),user_id uuid NOT NULL,backup_date date NOT NULL,folder text NOT NULL,status text NOT NULL DEFAULT 'running',manifest_path text,created_at timestamptz NOT NULL DEFAULT now(),completed_at timestamptz,UNIQUE(user_id,backup_date));
CREATE INDEX shop_backups_owner_date ON public.shop_backups(user_id,created_at DESC);
GRANT SELECT ON public.shop_backups TO authenticated; GRANT ALL ON public.shop_backups TO service_role;
ALTER TABLE public.shop_backups ENABLE ROW LEVEL SECURITY;
CREATE POLICY backups_owner_read ON public.shop_backups FOR SELECT TO authenticated USING(user_id=(select auth.uid()) AND (select public.shop_role())='owner');
CREATE POLICY private_backup_read ON storage.objects FOR SELECT TO authenticated USING(bucket_id='shop-backups' AND (storage.foldername(name))[1]=(select auth.uid())::text AND (select public.shop_role())='owner');
ALTER POLICY "Shop sales access read" ON public.sales USING(user_id=(select public.shop_owner_id()) AND (select public.shop_can('sales')) AND (payment_method<>'credit' OR (select public.shop_can('credit'))));
ALTER POLICY "Shop sales access read" ON public.sale_items USING(user_id=(select public.shop_owner_id()) AND (select public.shop_can('sales')) AND EXISTS(SELECT 1 FROM public.sales s WHERE s.id=sale_items.sale_id));
CREATE OR REPLACE FUNCTION public.guard_stock_movement_source() RETURNS trigger LANGUAGE plpgsql SET search_path=public AS $$ BEGIN
 IF pg_trigger_depth()=1 AND ((TG_OP<>'INSERT' AND OLD.kind='sale') OR (TG_OP<>'DELETE' AND NEW.kind='sale')) THEN RAISE EXCEPTION 'Correct the source sale, not its stock movement'; END IF;
 IF TG_OP='DELETE' THEN RETURN OLD; END IF; RETURN NEW; END $$;
CREATE TRIGGER stock_source_guard BEFORE INSERT OR UPDATE OR DELETE ON public.stock_movements FOR EACH ROW EXECUTE FUNCTION public.guard_stock_movement_source();
CREATE OR REPLACE FUNCTION public.validate_customer_loan() RETURNS trigger LANGUAGE plpgsql SET search_path=public AS $$ BEGIN
 IF NEW.customer_id IS NOT NULL AND NOT EXISTS(SELECT 1 FROM customers WHERE id=NEW.customer_id AND user_id=NEW.user_id) THEN RAISE EXCEPTION 'Customer belongs to another shop'; END IF; RETURN NEW; END $$;
CREATE TRIGGER personal_loans_customer_guard BEFORE INSERT OR UPDATE ON public.personal_loans FOR EACH ROW EXECUTE FUNCTION public.validate_customer_loan();
CREATE OR REPLACE FUNCTION public.guard_read_only_staff() RETURNS trigger LANGUAGE plpgsql SET search_path=public AS $$ BEGIN
 IF auth.uid() IS NOT NULL AND public.shop_role()='viewer' AND pg_trigger_depth()=1 THEN RAISE EXCEPTION 'Viewer is read-only'; END IF;
 IF TG_OP='DELETE' THEN RETURN OLD; END IF; RETURN NEW; END $$;
DO $$ DECLARE t text; BEGIN FOR t IN SELECT tablename FROM pg_tables WHERE schemaname='public' AND tablename NOT IN ('shop_members','shop_profile','shop_role_permissions','push_devices') LOOP EXECUTE format('CREATE TRIGGER viewer_read_only BEFORE INSERT OR UPDATE OR DELETE ON public.%I FOR EACH ROW EXECUTE FUNCTION public.guard_read_only_staff()',t); END LOOP; END $$;