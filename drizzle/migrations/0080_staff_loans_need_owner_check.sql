ALTER TABLE public.personal_loans ADD COLUMN needs_check boolean NOT NULL DEFAULT false;
COMMENT ON COLUMN public.personal_loans.needs_check IS 'Recorded or changed by someone other than the owner and not yet confirmed; moves no money until confirmed';

CREATE FUNCTION public.guard_loan_check() RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path TO 'public' AS $$
BEGIN
  -- Decided from the saved role, never taken from the caller. Background jobs have no user.
  IF auth.uid() IS NULL THEN RETURN NEW; END IF;
  IF public.shop_role() = 'owner' THEN
    IF TG_OP = 'INSERT' THEN NEW.needs_check := false; END IF;
    RETURN NEW;
  END IF;
  NEW.needs_check := CASE WHEN TG_OP = 'INSERT' THEN true
    ELSE OLD.needs_check OR ROW(NEW.amount, NEW.lent_on, NEW.account_id, NEW.customer_id, NEW.borrower_name) IS DISTINCT FROM ROW(OLD.amount, OLD.lent_on, OLD.account_id, OLD.customer_id, OLD.borrower_name) END;
  RETURN NEW;
END $$;
REVOKE ALL ON FUNCTION public.guard_loan_check() FROM PUBLIC, anon, authenticated;
CREATE TRIGGER personal_loans_needs_check BEFORE INSERT OR UPDATE ON public.personal_loans FOR EACH ROW EXECUTE FUNCTION public.guard_loan_check();

DROP TRIGGER personal_loans_audit ON public.personal_loans;
CREATE TRIGGER personal_loans_audit AFTER INSERT OR UPDATE OR DELETE ON public.personal_loans FOR EACH ROW EXECUTE FUNCTION public.log_managed_change('loan', 'amount,lent_on,due_on,phone,note,needs_check');

DO $$ DECLARE d text; b text; BEGIN
  d := pg_get_functiondef('public.sync_loan_wallet()'::regprocedure); b := d;
  d := replace(d, 'DELETE FROM account_transactions WHERE loan_id = NEW.id;
    IF NEW.account_id IS NOT NULL THEN', 'DELETE FROM account_transactions WHERE loan_id = NEW.id;
    -- Money leaves the account only once the owner confirmed the loan.
    IF NEW.account_id IS NOT NULL AND NOT NEW.needs_check THEN');
  IF d = b THEN RAISE EXCEPTION 'sync_loan_wallet'; END IF; EXECUTE d;
  d := pg_get_functiondef('public.day_cash_totals(uuid,date,date)'::regprocedure); b := d;
  d := replace(d, 'FROM personal_loans WHERE user_id = p_owner AND', 'FROM personal_loans WHERE user_id = p_owner AND NOT needs_check AND');
  IF d = b THEN RAISE EXCEPTION 'day_cash_totals'; END IF; EXECUTE d;
  d := pg_get_functiondef('public.validate_loan_repayment()'::regprocedure); b := d;
  d := replace(d, ' SELECT coalesce(sum(amount),0) INTO paid', ' IF (TG_OP = ''INSERT'' OR NEW.loan_id IS DISTINCT FROM OLD.loan_id) AND EXISTS (SELECT 1 FROM public.personal_loans WHERE id = NEW.loan_id AND needs_check) THEN RAISE EXCEPTION ''The owner must confirm this loan first''; END IF;
 SELECT coalesce(sum(amount),0) INTO paid');
  IF d = b THEN RAISE EXCEPTION 'validate_loan_repayment'; END IF; EXECUTE d;
END $$;