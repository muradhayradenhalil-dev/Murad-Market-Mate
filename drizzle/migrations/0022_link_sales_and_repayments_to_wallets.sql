ALTER TABLE public.sales ADD COLUMN account_id uuid REFERENCES public.money_accounts(id) ON DELETE SET NULL;
ALTER TABLE public.debt_payments ADD COLUMN account_id uuid REFERENCES public.money_accounts(id) ON DELETE SET NULL;
ALTER TABLE public.account_transactions ADD COLUMN sale_id uuid REFERENCES public.sales(id) ON DELETE CASCADE;
ALTER TABLE public.account_transactions ADD COLUMN debt_payment_id uuid REFERENCES public.debt_payments(id) ON DELETE CASCADE;
CREATE INDEX ON public.account_transactions(sale_id);
CREATE INDEX ON public.account_transactions(debt_payment_id);
CREATE INDEX ON public.sales(account_id);
CREATE INDEX ON public.debt_payments(account_id);

CREATE OR REPLACE FUNCTION public.sync_sale_wallet() RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path TO 'public' AS $$
DECLARE v_sale public.sales; v_total numeric;
BEGIN
  SELECT * INTO v_sale FROM sales WHERE id = COALESCE(NEW.sale_id, NEW.id);
  IF NOT FOUND THEN RETURN NEW; END IF;
  DELETE FROM account_transactions WHERE sale_id = v_sale.id;
  IF v_sale.account_id IS NOT NULL AND v_sale.payment_method IN ('telebirr','bank') THEN
    SELECT COALESCE(SUM(quantity * unit_price), 0) INTO v_total FROM sale_items WHERE sale_id = v_sale.id;
    IF v_total > 0 THEN
      INSERT INTO account_transactions (user_id, account_id, direction, amount, txn_date, description, sale_id)
      VALUES (v_sale.user_id, v_sale.account_id, 'in', round(v_total, 2), v_sale.sale_date, 'Sale', v_sale.id);
    END IF;
  END IF;
  RETURN NEW;
END $$;
REVOKE EXECUTE ON FUNCTION public.sync_sale_wallet() FROM public, anon, authenticated;
CREATE TRIGGER sale_items_wallet AFTER INSERT OR UPDATE ON public.sale_items FOR EACH ROW EXECUTE FUNCTION public.sync_sale_wallet();

CREATE OR REPLACE FUNCTION public.sync_debt_payment_wallet() RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path TO 'public' AS $$
BEGIN
  IF NEW.account_id IS NOT NULL AND NOT EXISTS (SELECT 1 FROM money_accounts a WHERE a.id = NEW.account_id AND a.user_id = NEW.user_id) THEN
    RAISE EXCEPTION 'Account not found';
  END IF;
  DELETE FROM account_transactions WHERE debt_payment_id = NEW.id;
  IF NEW.account_id IS NOT NULL AND NEW.method IN ('telebirr','bank') THEN
    INSERT INTO account_transactions (user_id, account_id, direction, amount, txn_date, description, debt_payment_id)
    VALUES (NEW.user_id, NEW.account_id, 'in', NEW.amount, NEW.paid_on, 'Debt repayment', NEW.id);
  END IF;
  RETURN NEW;
END $$;
REVOKE EXECUTE ON FUNCTION public.sync_debt_payment_wallet() FROM public, anon, authenticated;
CREATE TRIGGER debt_payments_wallet AFTER INSERT OR UPDATE ON public.debt_payments FOR EACH ROW EXECUTE FUNCTION public.sync_debt_payment_wallet();

CREATE OR REPLACE FUNCTION public.create_sale(p_sale_date date, p_payment_method text, p_customer_id uuid, p_note text, p_items jsonb, p_account_id uuid)
 RETURNS uuid LANGUAGE plpgsql SET search_path TO 'public'
AS $function$
DECLARE
  v_sale_id uuid; v_item jsonb; v_pid uuid; v_qty numeric;
  v_limit numeric; v_total numeric; v_balance numeric; v_acct uuid;
BEGIN
  IF p_items IS NULL OR jsonb_array_length(p_items) = 0 THEN
    RAISE EXCEPTION 'A sale needs at least one item';
  END IF;
  IF p_payment_method = 'credit' THEN
    IF p_customer_id IS NULL THEN RAISE EXCEPTION 'A credit sale needs a customer'; END IF;
    SELECT credit_limit INTO v_limit FROM customers WHERE id = p_customer_id FOR UPDATE;
    IF NOT FOUND THEN RAISE EXCEPTION 'Customer not found'; END IF;
    IF v_limit IS NOT NULL AND v_limit > 0 THEN
      SELECT COALESCE(SUM((i->>'quantity')::numeric * (i->>'unit_price')::numeric), 0) INTO v_total FROM jsonb_array_elements(p_items) i;
      SELECT COALESCE((SELECT SUM(si.quantity * si.unit_price) FROM sales s JOIN sale_items si ON si.sale_id = s.id
                        WHERE s.customer_id = p_customer_id AND s.payment_method = 'credit'), 0)
           - COALESCE((SELECT SUM(amount) FROM debt_payments WHERE customer_id = p_customer_id), 0) INTO v_balance;
      IF v_balance + v_total > v_limit THEN
        RAISE EXCEPTION 'Credit limit exceeded: % Br remaining', round(GREATEST(v_limit - v_balance, 0), 2);
      END IF;
    END IF;
  END IF;
  IF p_payment_method IN ('telebirr','bank') AND p_account_id IS NOT NULL THEN
    SELECT id INTO v_acct FROM money_accounts WHERE id = p_account_id AND user_id = public.shop_owner_id();
    IF v_acct IS NULL THEN RAISE EXCEPTION 'Account not found'; END IF;
  END IF;

  INSERT INTO public.sales (sale_date, payment_method, customer_id, note, account_id)
  VALUES (COALESCE(p_sale_date, current_date), p_payment_method,
          CASE WHEN p_payment_method = 'credit' THEN p_customer_id ELSE NULL END, p_note, v_acct)
  RETURNING id INTO v_sale_id;

  FOR v_item IN SELECT * FROM jsonb_array_elements(p_items) LOOP
    v_pid := NULLIF(v_item->>'product_id', '')::uuid;
    v_qty := (v_item->>'quantity')::numeric;
    INSERT INTO public.sale_items (sale_id, item_name, quantity, unit_price, unit_cost, product_id, unit)
    VALUES (v_sale_id, v_item->>'item_name', v_qty, (v_item->>'unit_price')::numeric,
            COALESCE((v_item->>'unit_cost')::numeric, 0), v_pid, NULLIF(v_item->>'unit', ''));
    IF v_pid IS NOT NULL THEN
      INSERT INTO public.stock_movements (product_id, kind, quantity, sale_id, moved_on)
      VALUES (v_pid, 'sale', -v_qty, v_sale_id, COALESCE(p_sale_date, current_date));
    END IF;
  END LOOP;
  RETURN v_sale_id;
END;
$function$;