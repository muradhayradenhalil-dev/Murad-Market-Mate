CREATE TABLE public.account_transfers (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id uuid NOT NULL DEFAULT public.shop_owner_id(),
  from_account_id uuid NOT NULL REFERENCES public.money_accounts(id) ON DELETE CASCADE,
  to_account_id uuid NOT NULL REFERENCES public.money_accounts(id) ON DELETE CASCADE,
  amount numeric NOT NULL CHECK (amount > 0 AND amount < 1000000000),
  transfer_date date NOT NULL,
  note text CHECK (length(note) <= 500),
  created_at timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT account_transfers_two_accounts CHECK (from_account_id <> to_account_id)
);
CREATE INDEX account_transfers_user_date_idx ON public.account_transfers (user_id, transfer_date);
CREATE INDEX account_transfers_from_idx ON public.account_transfers (from_account_id);
CREATE INDEX account_transfers_to_idx ON public.account_transfers (to_account_id);
REVOKE ALL ON public.account_transfers FROM anon, authenticated;
GRANT SELECT, INSERT, DELETE ON public.account_transfers TO authenticated;
GRANT ALL ON public.account_transfers TO service_role;
ALTER TABLE public.account_transfers ENABLE ROW LEVEL SECURITY;
CREATE POLICY "Shop money transfers read" ON public.account_transfers FOR SELECT TO authenticated
  USING (user_id = (SELECT public.shop_owner_id()) AND (SELECT public.shop_can('money')));
CREATE POLICY "Shop money transfers insert" ON public.account_transfers FOR INSERT TO authenticated
  WITH CHECK (user_id = (SELECT public.shop_owner_id()) AND (SELECT public.shop_can('money')) AND (SELECT public.shop_can_write()));
CREATE POLICY "Shop money transfers delete" ON public.account_transfers FOR DELETE TO authenticated
  USING (user_id = (SELECT public.shop_owner_id()) AND (SELECT public.shop_can('money')) AND (SELECT public.shop_can_delete()));

CREATE TABLE public.account_checks (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id uuid NOT NULL DEFAULT public.shop_owner_id(),
  account_id uuid NOT NULL REFERENCES public.money_accounts(id) ON DELETE CASCADE,
  check_date date NOT NULL,
  real_balance numeric NOT NULL CHECK (abs(real_balance) < 1000000000),
  created_at timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT account_checks_one_per_day UNIQUE (account_id, check_date)
);
CREATE INDEX account_checks_user_date_idx ON public.account_checks (user_id, check_date);
REVOKE ALL ON public.account_checks FROM anon, authenticated;
GRANT SELECT, INSERT, UPDATE ON public.account_checks TO authenticated;
GRANT ALL ON public.account_checks TO service_role;
ALTER TABLE public.account_checks ENABLE ROW LEVEL SECURITY;
CREATE POLICY "Shop money checks read" ON public.account_checks FOR SELECT TO authenticated
  USING (user_id = (SELECT public.shop_owner_id()) AND (SELECT public.shop_can('money')));
CREATE POLICY "Shop money checks insert" ON public.account_checks FOR INSERT TO authenticated
  WITH CHECK (user_id = (SELECT public.shop_owner_id()) AND (SELECT public.shop_can('money')) AND (SELECT public.shop_can_write())
    AND account_id IN (SELECT a.id FROM public.money_accounts a WHERE a.user_id = (SELECT public.shop_owner_id())));
CREATE POLICY "Shop money checks update" ON public.account_checks FOR UPDATE TO authenticated
  USING (user_id = (SELECT public.shop_owner_id()) AND (SELECT public.shop_can('money')) AND (SELECT public.shop_can_write()))
  WITH CHECK (user_id = (SELECT public.shop_owner_id()) AND (SELECT public.shop_can('money')) AND (SELECT public.shop_can_write())
    AND account_id IN (SELECT a.id FROM public.money_accounts a WHERE a.user_id = (SELECT public.shop_owner_id())));

ALTER TABLE public.personal_loans ADD COLUMN account_id uuid REFERENCES public.money_accounts(id) ON DELETE SET NULL;
ALTER TABLE public.loan_repayments ADD COLUMN account_id uuid REFERENCES public.money_accounts(id) ON DELETE SET NULL;
CREATE INDEX personal_loans_account_id_idx ON public.personal_loans (account_id);
CREATE INDEX loan_repayments_account_id_idx ON public.loan_repayments (account_id);

ALTER TABLE public.account_transactions
  ADD COLUMN transfer_id uuid REFERENCES public.account_transfers(id) ON DELETE CASCADE,
  ADD COLUMN loan_id uuid REFERENCES public.personal_loans(id) ON DELETE CASCADE,
  ADD COLUMN loan_repayment_id uuid REFERENCES public.loan_repayments(id) ON DELETE CASCADE;
CREATE INDEX account_transactions_transfer_id_idx ON public.account_transactions (transfer_id);
CREATE INDEX account_transactions_loan_id_idx ON public.account_transactions (loan_id);
CREATE INDEX account_transactions_loan_repayment_id_idx ON public.account_transactions (loan_repayment_id);

CREATE OR REPLACE FUNCTION public.sync_transfer_wallet() RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path TO 'public' AS $$
BEGIN
  IF (SELECT count(*) FROM money_accounts a WHERE a.id IN (NEW.from_account_id, NEW.to_account_id) AND a.user_id = NEW.user_id) <> 2 THEN
    RAISE EXCEPTION 'Account not found';
  END IF;
  INSERT INTO account_transactions (user_id, account_id, direction, amount, txn_date, description, transfer_id)
  VALUES (NEW.user_id, NEW.from_account_id, 'out', NEW.amount, NEW.transfer_date, 'Transfer', NEW.id),
         (NEW.user_id, NEW.to_account_id, 'in', NEW.amount, NEW.transfer_date, 'Transfer', NEW.id);
  RETURN NEW;
END $$;
CREATE TRIGGER account_transfers_wallet AFTER INSERT ON public.account_transfers FOR EACH ROW EXECUTE FUNCTION public.sync_transfer_wallet();
CREATE TRIGGER viewer_read_only BEFORE INSERT OR DELETE OR UPDATE ON public.account_transfers FOR EACH ROW EXECUTE FUNCTION public.guard_read_only_staff();
CREATE TRIGGER viewer_read_only BEFORE INSERT OR DELETE OR UPDATE ON public.account_checks FOR EACH ROW EXECUTE FUNCTION public.guard_read_only_staff();

CREATE OR REPLACE FUNCTION public.sync_loan_wallet() RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path TO 'public' AS $$
BEGIN
  IF NEW.account_id IS NOT NULL THEN
    IF NOT EXISTS (SELECT 1 FROM money_accounts a WHERE a.id = NEW.account_id AND a.user_id = NEW.user_id) THEN RAISE EXCEPTION 'Account not found'; END IF;
    IF auth.uid() IS NOT NULL AND NOT public.shop_can('money') AND (TG_OP = 'INSERT' OR NEW.account_id IS DISTINCT FROM OLD.account_id) THEN
      RAISE EXCEPTION 'You are not allowed to use shop accounts';
    END IF;
  END IF;
  IF TG_TABLE_NAME = 'personal_loans' THEN
    DELETE FROM account_transactions WHERE loan_id = NEW.id;
    IF NEW.account_id IS NOT NULL THEN
      INSERT INTO account_transactions (user_id, account_id, direction, amount, txn_date, description, loan_id)
      VALUES (NEW.user_id, NEW.account_id, 'out', NEW.amount, NEW.lent_on, 'Loan', NEW.id);
    END IF;
  ELSE
    DELETE FROM account_transactions WHERE loan_repayment_id = NEW.id;
    IF NEW.account_id IS NOT NULL THEN
      INSERT INTO account_transactions (user_id, account_id, direction, amount, txn_date, description, loan_repayment_id)
      VALUES (NEW.user_id, NEW.account_id, 'in', NEW.amount, NEW.paid_on, 'Loan repayment', NEW.id);
    END IF;
  END IF;
  RETURN NEW;
END $$;
CREATE TRIGGER personal_loans_wallet AFTER INSERT OR UPDATE ON public.personal_loans FOR EACH ROW EXECUTE FUNCTION public.sync_loan_wallet();
CREATE TRIGGER loan_repayments_wallet AFTER INSERT OR UPDATE ON public.loan_repayments FOR EACH ROW EXECUTE FUNCTION public.sync_loan_wallet();
REVOKE EXECUTE ON FUNCTION public.sync_transfer_wallet(), public.sync_loan_wallet() FROM PUBLIC, anon, authenticated;

CREATE OR REPLACE FUNCTION public.guard_linked_account_txn() RETURNS trigger LANGUAGE plpgsql SET search_path TO 'public' AS $$ BEGIN
  -- Only the sync triggers may write a movement that names another record.
  IF TG_OP = 'INSERT' THEN
    IF pg_trigger_depth()=1 AND auth.uid() IS NOT NULL AND current_user IN ('authenticated','anon') AND COALESCE(NEW.sale_id, NEW.expense_id, NEW.equb_entry_id, NEW.debt_payment_id, NEW.supplier_entry_id, NEW.transfer_id, NEW.loan_id, NEW.loan_repayment_id) IS NOT NULL THEN
      RAISE EXCEPTION 'This movement is written by its own record. Add it there.';
    END IF;
    RETURN NEW;
  END IF;
  IF pg_trigger_depth()=1 AND auth.uid() IS NOT NULL AND (COALESCE(OLD.sale_id, OLD.expense_id, OLD.equb_entry_id, OLD.debt_payment_id, OLD.supplier_entry_id, OLD.transfer_id, OLD.loan_id, OLD.loan_repayment_id) IS NOT NULL
     OR (TG_OP = 'UPDATE' AND COALESCE(NEW.sale_id, NEW.expense_id, NEW.equb_entry_id, NEW.debt_payment_id, NEW.supplier_entry_id, NEW.transfer_id, NEW.loan_id, NEW.loan_repayment_id) IS NOT NULL)) THEN
    RAISE EXCEPTION 'This movement was recorded by a sale, expense, Equb, loan, transfer, customer payment or supplier payment. Change it there.';
  END IF;
  IF TG_OP='DELETE' THEN RETURN OLD; END IF; RETURN NEW; END $$;
DROP TRIGGER account_txn_linked_guard ON public.account_transactions;
CREATE TRIGGER account_txn_linked_guard BEFORE INSERT OR DELETE OR UPDATE ON public.account_transactions FOR EACH ROW EXECUTE FUNCTION public.guard_linked_account_txn();

ALTER TABLE public.record_history DROP CONSTRAINT record_history_record_type_check;
ALTER TABLE public.record_history ADD CONSTRAINT record_history_record_type_check CHECK (record_type IN ('sale','sale_item','payment','customer','product','account','staff','permissions','settings','expense','supplier','supplier_entry','stock','account_move','equb_entry','loan','loan_repayment','transfer'));

DO $$
DECLARE d text; b text;
BEGIN
  d := pg_get_functiondef('public.log_managed_change()'::regprocedure);
  b := d;
  d := replace(d, 'r->>''debt_payment_id'') IS NOT NULL', 'r->>''debt_payment_id'', r->>''transfer_id'', r->>''loan_id'', r->>''loan_repayment_id'') IS NOT NULL');
  IF d = b THEN RAISE EXCEPTION 'audit link list not found'; END IF;
  b := d;
  d := replace(d, 'WHEN ''loan'' THEN r->>''borrower_name''', 'WHEN ''transfer'' THEN (SELECT string_agg(coalesce(nullif(a.nickname, ''''), a.name), '' → '' ORDER BY a.id = (r->>''to_account_id'')::uuid) FROM money_accounts a WHERE a.id IN ((r->>''from_account_id'')::uuid, (r->>''to_account_id'')::uuid))
        WHEN ''loan'' THEN r->>''borrower_name''');
  IF d = b THEN RAISE EXCEPTION 'audit label list not found'; END IF;
  EXECUTE d;
END $$;
CREATE TRIGGER account_transfers_audit AFTER INSERT OR DELETE ON public.account_transfers FOR EACH ROW EXECUTE FUNCTION public.log_managed_change('transfer', 'amount,transfer_date,note');