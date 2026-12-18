CREATE OR REPLACE FUNCTION public.protect_customer_credit_history() RETURNS trigger LANGUAGE plpgsql SET search_path TO public AS $$
BEGIN
 IF OLD.balance_adjustment<>0 OR OLD.balance_adjusted_on IS NOT NULL OR EXISTS(SELECT 1 FROM public.sales s WHERE s.customer_id=OLD.id) OR EXISTS(SELECT 1 FROM public.debt_payments dp WHERE dp.customer_id=OLD.id) THEN
  RAISE EXCEPTION 'Archive this customer to preserve their credit history';
 END IF;
 RETURN OLD;
END $$;
REVOKE EXECUTE ON FUNCTION public.protect_customer_credit_history() FROM public,anon,authenticated;
CREATE TRIGGER customers_protect_credit_history BEFORE DELETE ON public.customers FOR EACH ROW EXECUTE FUNCTION public.protect_customer_credit_history();