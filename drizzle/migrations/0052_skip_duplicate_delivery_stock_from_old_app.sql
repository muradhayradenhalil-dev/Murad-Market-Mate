CREATE OR REPLACE FUNCTION public.skip_duplicate_delivery_stock()
RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path TO 'public' AS $$ BEGIN
 -- Transitional: app versions before the delivery trigger insert the stock row themselves right after the delivery.
 IF pg_trigger_depth()=1 AND NEW.kind='in' AND NEW.supplier_entry_id IS NULL AND EXISTS (
   SELECT 1 FROM stock_movements m WHERE m.supplier_entry_id IS NOT NULL AND m.product_id = NEW.product_id
     AND m.quantity = NEW.quantity AND m.created_at > now() - interval '15 seconds') THEN
   RETURN NULL;
 END IF;
 RETURN NEW; END $$;
REVOKE ALL ON FUNCTION public.skip_duplicate_delivery_stock() FROM PUBLIC, anon, authenticated;
DROP TRIGGER IF EXISTS stock_movements_skip_duplicate_delivery ON public.stock_movements;
CREATE TRIGGER stock_movements_skip_duplicate_delivery BEFORE INSERT ON public.stock_movements FOR EACH ROW EXECUTE FUNCTION public.skip_duplicate_delivery_stock();