CREATE FUNCTION public.guard_customer_limits() RETURNS trigger
LANGUAGE plpgsql SECURITY DEFINER SET search_path TO 'public' AS $$
BEGIN
  IF auth.uid() IS NULL OR public.shop_role() IN ('owner','manager') THEN RETURN NEW; END IF;
  IF TG_OP = 'INSERT' THEN
    -- Empty means the shop's default limit, filled in by the next trigger.
    NEW.credit_limit := NULL; NEW.balance_adjustment := 0; NEW.balance_adjusted_on := NULL; NEW.reliability_override := NULL;
  ELSIF coalesce(NEW.credit_limit, 0) <> coalesce(OLD.credit_limit, 0) OR NEW.balance_adjustment IS DISTINCT FROM OLD.balance_adjustment THEN
    RAISE EXCEPTION 'Only the owner or a manager can change a credit limit or correct a balance';
  END IF;
  RETURN NEW;
END $$;
REVOKE ALL ON FUNCTION public.guard_customer_limits() FROM PUBLIC, anon, authenticated;
-- Triggers run in name order: this one before customers_default_limit.
CREATE TRIGGER customers_a_limits BEFORE INSERT OR UPDATE ON public.customers FOR EACH ROW EXECUTE FUNCTION public.guard_customer_limits();

CREATE OR REPLACE FUNCTION public.guard_direct_sale_write() RETURNS trigger
LANGUAGE plpgsql SET search_path TO 'public' AS $$
BEGIN
  IF current_user NOT IN ('authenticated','anon') THEN RETURN NEW; END IF;
  IF TG_OP = 'INSERT' THEN RAISE EXCEPTION 'Record sales through the sale form'; END IF;
  IF TG_TABLE_NAME = 'sales' THEN
    IF ROW(NEW.user_id, NEW.sale_date, NEW.payment_method, NEW.customer_id, NEW.account_id, NEW.recorded_by, NEW.recorded_by_name, NEW.client_request_id, NEW.created_at)
       IS DISTINCT FROM ROW(OLD.user_id, OLD.sale_date, OLD.payment_method, OLD.customer_id, OLD.account_id, OLD.recorded_by, OLD.recorded_by_name, OLD.client_request_id, OLD.created_at) THEN
      RAISE EXCEPTION 'Edit sales through the sale form';
    END IF;
  ELSIF ROW(NEW.user_id, NEW.sale_id, NEW.product_id, NEW.quantity, NEW.quantity_precise, NEW.unit_price, NEW.unit_cost, NEW.line_total_birr, NEW.created_at)
        IS DISTINCT FROM ROW(OLD.user_id, OLD.sale_id, OLD.product_id, OLD.quantity, OLD.quantity_precise, OLD.unit_price, OLD.unit_cost, OLD.line_total_birr, OLD.created_at) THEN
    RAISE EXCEPTION 'Edit sales through the sale form';
  END IF;
  RETURN NEW;
END $$;

ALTER POLICY "Shop read stock movements" ON public.stock_movements USING (user_id = (SELECT public.shop_owner_id()) AND ((SELECT public.shop_can('stock')) OR (SELECT public.shop_can('profit'))));