ALTER TABLE public.stock_movements ADD COLUMN IF NOT EXISTS supplier_entry_id uuid REFERENCES public.supplier_entries(id) ON DELETE CASCADE;
CREATE INDEX IF NOT EXISTS stock_movements_supplier_entry_idx ON public.stock_movements (supplier_entry_id) WHERE supplier_entry_id IS NOT NULL;

CREATE OR REPLACE FUNCTION public.sync_supplier_delivery_stock()
RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path TO 'public' AS $$
DECLARE v_cost numeric;
BEGIN
  IF NEW.kind = 'delivery' AND NEW.product_id IS NOT NULL AND COALESCE(NEW.quantity, 0) > 0 THEN
    IF NOT EXISTS (SELECT 1 FROM products p WHERE p.id = NEW.product_id AND p.user_id = NEW.user_id) THEN
      RAISE EXCEPTION 'Product not found';
    END IF;
    v_cost := CASE WHEN NEW.amount > 0 THEN round(NEW.amount / NEW.quantity, 2) END;
    INSERT INTO stock_movements (user_id, product_id, kind, quantity, unit_cost, note, moved_on, supplier_entry_id)
    VALUES (NEW.user_id, NEW.product_id, 'in', NEW.quantity, v_cost, NEW.note, NEW.entry_date, NEW.id);
    IF v_cost > 0 THEN UPDATE products SET unit_cost = v_cost WHERE id = NEW.product_id; END IF;
  END IF;
  RETURN NEW;
END $$;
REVOKE ALL ON FUNCTION public.sync_supplier_delivery_stock() FROM PUBLIC, anon, authenticated;
DROP TRIGGER IF EXISTS supplier_entries_delivery_stock ON public.supplier_entries;
CREATE TRIGGER supplier_entries_delivery_stock AFTER INSERT ON public.supplier_entries FOR EACH ROW EXECUTE FUNCTION public.sync_supplier_delivery_stock();

CREATE OR REPLACE FUNCTION public.guard_stock_movement_source()
RETURNS trigger LANGUAGE plpgsql SET search_path TO 'public' AS $$ BEGIN
 IF pg_trigger_depth()=1 AND ((TG_OP<>'INSERT' AND OLD.kind='sale') OR (TG_OP<>'DELETE' AND NEW.kind='sale')) THEN RAISE EXCEPTION 'Correct the source sale, not its stock movement'; END IF;
 IF pg_trigger_depth()=1 AND ((TG_OP<>'INSERT' AND OLD.supplier_entry_id IS NOT NULL) OR (TG_OP<>'DELETE' AND NEW.supplier_entry_id IS NOT NULL)) THEN RAISE EXCEPTION 'Correct the supplier delivery, not its stock movement'; END IF;
 IF TG_OP='DELETE' THEN RETURN OLD; END IF; RETURN NEW; END $$;

CREATE OR REPLACE FUNCTION public.guard_linked_account_txn()
RETURNS trigger LANGUAGE plpgsql SET search_path TO 'public' AS $$ BEGIN
 IF pg_trigger_depth()=1 AND auth.uid() IS NOT NULL AND COALESCE(OLD.sale_id, OLD.expense_id, OLD.equb_entry_id, OLD.debt_payment_id, OLD.supplier_entry_id) IS NOT NULL THEN
   RAISE EXCEPTION 'This movement was recorded by a sale, expense, Equb, customer payment or supplier payment. Change it there.';
 END IF;
 IF TG_OP='DELETE' THEN RETURN OLD; END IF; RETURN NEW; END $$;
DROP TRIGGER IF EXISTS account_txn_linked_guard ON public.account_transactions;
CREATE TRIGGER account_txn_linked_guard BEFORE DELETE OR UPDATE ON public.account_transactions FOR EACH ROW EXECUTE FUNCTION public.guard_linked_account_txn();