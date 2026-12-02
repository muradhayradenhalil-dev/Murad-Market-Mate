CREATE TABLE public.personal_loans (
 id uuid PRIMARY KEY DEFAULT gen_random_uuid(), user_id uuid NOT NULL DEFAULT public.shop_owner_id(), borrower_name text NOT NULL CHECK (length(trim(borrower_name)) > 0), phone text, amount numeric(14,2) NOT NULL CHECK (amount > 0), lent_on date NOT NULL DEFAULT CURRENT_DATE, due_on date, note text, created_at timestamptz NOT NULL DEFAULT now(), CHECK (due_on IS NULL OR due_on >= lent_on)
);
GRANT SELECT, INSERT, UPDATE, DELETE ON public.personal_loans TO authenticated;
GRANT ALL ON public.personal_loans TO service_role;
ALTER TABLE public.personal_loans ENABLE ROW LEVEL SECURITY;
CREATE POLICY "Shop money loans" ON public.personal_loans FOR ALL TO authenticated USING (user_id = public.shop_owner_id() AND public.shop_can('money')) WITH CHECK (user_id = public.shop_owner_id() AND public.shop_can('money'));
CREATE TABLE public.loan_repayments (
 id uuid PRIMARY KEY DEFAULT gen_random_uuid(), user_id uuid NOT NULL DEFAULT public.shop_owner_id(), loan_id uuid NOT NULL REFERENCES public.personal_loans(id) ON DELETE CASCADE, amount numeric(14,2) NOT NULL CHECK (amount > 0), paid_on date NOT NULL DEFAULT CURRENT_DATE, method text NOT NULL DEFAULT 'cash' CHECK (method IN ('cash','telebirr','bank')), note text, created_at timestamptz NOT NULL DEFAULT now()
);
GRANT SELECT, INSERT, UPDATE, DELETE ON public.loan_repayments TO authenticated;
GRANT ALL ON public.loan_repayments TO service_role;
ALTER TABLE public.loan_repayments ENABLE ROW LEVEL SECURITY;
CREATE POLICY "Shop money repayments" ON public.loan_repayments FOR ALL TO authenticated USING (user_id = public.shop_owner_id() AND public.shop_can('money')) WITH CHECK (user_id = public.shop_owner_id() AND public.shop_can('money') AND EXISTS (SELECT 1 FROM public.personal_loans l WHERE l.id = loan_id AND l.user_id = public.shop_owner_id()));
CREATE INDEX ON public.loan_repayments(loan_id);
CREATE FUNCTION public.validate_loan_repayment() RETURNS trigger LANGUAGE plpgsql SET search_path = public AS $$
DECLARE principal numeric; lent date; paid numeric;
BEGIN
 SELECT amount, lent_on INTO principal, lent FROM public.personal_loans WHERE id = NEW.loan_id FOR UPDATE;
 IF principal IS NULL THEN RAISE EXCEPTION 'Loan not found'; END IF;
 SELECT coalesce(sum(amount),0) INTO paid FROM public.loan_repayments WHERE loan_id = NEW.loan_id AND id <> NEW.id;
 IF NEW.amount + paid > principal THEN RAISE EXCEPTION 'Repayment exceeds remaining loan balance'; END IF;
 IF NEW.paid_on < lent THEN RAISE EXCEPTION 'Repayment date cannot precede lending date'; END IF;
 RETURN NEW;
END $$;
CREATE TRIGGER validate_loan_repayment BEFORE INSERT OR UPDATE ON public.loan_repayments FOR EACH ROW EXECUTE FUNCTION public.validate_loan_repayment();