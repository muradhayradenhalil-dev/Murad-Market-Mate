ALTER TABLE public.supplier_entries ADD COLUMN account_id uuid REFERENCES public.money_accounts(id) ON DELETE SET NULL;
ALTER TABLE public.account_transactions ADD COLUMN supplier_entry_id uuid REFERENCES public.supplier_entries(id) ON DELETE CASCADE;
CREATE INDEX IF NOT EXISTS supplier_entries_account_idx ON public.supplier_entries(account_id);
CREATE INDEX IF NOT EXISTS account_transactions_supplier_entry_idx ON public.account_transactions(supplier_entry_id);
CREATE OR REPLACE FUNCTION public.sync_supplier_payment_wallet() RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path TO 'public' AS $$
BEGIN
  IF NEW.account_id IS NOT NULL AND NOT EXISTS (SELECT 1 FROM money_accounts a WHERE a.id = NEW.account_id AND a.user_id = NEW.user_id) THEN
    RAISE EXCEPTION 'Account not found';
  END IF;
  DELETE FROM account_transactions WHERE supplier_entry_id = NEW.id;
  IF NEW.account_id IS NOT NULL AND NEW.kind = 'payment' THEN
    INSERT INTO account_transactions (user_id, account_id, direction, amount, txn_date, description, supplier_entry_id)
    VALUES (NEW.user_id, NEW.account_id, 'out', NEW.amount, NEW.entry_date, 'Supplier payment', NEW.id);
  END IF;
  RETURN NEW;
END $$;
REVOKE EXECUTE ON FUNCTION public.sync_supplier_payment_wallet() FROM public, anon, authenticated;
CREATE TRIGGER supplier_entries_wallet AFTER INSERT OR UPDATE ON public.supplier_entries FOR EACH ROW EXECUTE FUNCTION public.sync_supplier_payment_wallet();