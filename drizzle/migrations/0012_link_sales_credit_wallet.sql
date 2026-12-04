ALTER TABLE public.expenses ADD COLUMN account_id uuid REFERENCES public.money_accounts(id) ON DELETE SET NULL;
ALTER TABLE public.equb_entries ADD COLUMN account_id uuid REFERENCES public.money_accounts(id) ON DELETE SET NULL;
ALTER TABLE public.account_transactions ADD COLUMN expense_id uuid REFERENCES public.expenses(id) ON DELETE CASCADE;
ALTER TABLE public.account_transactions ADD COLUMN equb_entry_id uuid REFERENCES public.equb_entries(id) ON DELETE CASCADE;
CREATE INDEX ON public.account_transactions(expense_id);
CREATE INDEX ON public.account_transactions(equb_entry_id);

CREATE OR REPLACE FUNCTION public.sync_wallet_link() RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path TO 'public' AS $$
BEGIN
  IF NEW.account_id IS NOT NULL AND NOT EXISTS (SELECT 1 FROM money_accounts a WHERE a.id = NEW.account_id AND a.user_id = NEW.user_id) THEN
    RAISE EXCEPTION 'Account not found';
  END IF;
  IF TG_TABLE_NAME = 'expenses' THEN
    DELETE FROM account_transactions WHERE expense_id = NEW.id;
    IF NEW.account_id IS NOT NULL THEN
      INSERT INTO account_transactions (user_id, account_id, direction, amount, txn_date, description, expense_id)
      VALUES (NEW.user_id, NEW.account_id, 'out', NEW.amount, NEW.expense_date, COALESCE(NEW.description, NEW.category), NEW.id);
    END IF;
  ELSE
    DELETE FROM account_transactions WHERE equb_entry_id = NEW.id;
    IF NEW.account_id IS NOT NULL THEN
      INSERT INTO account_transactions (user_id, account_id, direction, amount, txn_date, description, equb_entry_id)
      VALUES (NEW.user_id, NEW.account_id, CASE WHEN NEW.kind = 'payout' THEN 'in' ELSE 'out' END, NEW.amount, NEW.entry_date, 'Equb ' || NEW.kind, NEW.id);
    END IF;
  END IF;
  RETURN NEW;
END $$;
REVOKE EXECUTE ON FUNCTION public.sync_wallet_link() FROM public, anon, authenticated;
CREATE TRIGGER expenses_wallet AFTER INSERT OR UPDATE ON public.expenses FOR EACH ROW EXECUTE FUNCTION public.sync_wallet_link();
CREATE TRIGGER equb_entries_wallet AFTER INSERT OR UPDATE ON public.equb_entries FOR EACH ROW EXECUTE FUNCTION public.sync_wallet_link();

CREATE OR REPLACE FUNCTION public.create_sale(p_sale_date date, p_payment_method text, p_customer_id uuid, p_note text, p_items jsonb)
 RETURNS uuid LANGUAGE plpgsql SET search_path TO 'public'
AS $function$
DECLARE
  v_sale_id uuid; v_item jsonb; v_pid uuid; v_qty numeric;
  v_limit numeric; v_total numeric; v_balance numeric;
BEGIN
  IF p_items IS NULL OR jsonb_array_length(p_items) = 0 THEN
    RAISE EXCEPTION 'A sale needs at least one item';
  END IF;
  IF p_payment_method = 'credit' THEN
    IF p_customer_id IS NULL THEN RAISE EXCEPTION 'A credit sale needs a customer'; END IF;
    SELECT credit_limit INTO v_limit FROM customers WHERE id = p_customer_id FOR UPDATE;
    IF NOT FOUND THEN RAISE EXCEPTION 'Customer not found'; END IF;
    IF v_limit IS NOT NULL THEN
      SELECT COALESCE(SUM((i->>'quantity')::numeric * (i->>'unit_price')::numeric), 0) INTO v_total FROM jsonb_array_elements(p_items) i;
      SELECT COALESCE((SELECT SUM(si.quantity * si.unit_price) FROM sales s JOIN sale_items si ON si.sale_id = s.id
                        WHERE s.customer_id = p_customer_id AND s.payment_method = 'credit'), 0)
           - COALESCE((SELECT SUM(amount) FROM debt_payments WHERE customer_id = p_customer_id), 0) INTO v_balance;
      IF v_balance + v_total > v_limit THEN
        RAISE EXCEPTION 'Credit limit exceeded: % Br remaining', round(GREATEST(v_limit - v_balance, 0), 2);
      END IF;
    END IF;
  END IF;

  INSERT INTO public.sales (sale_date, payment_method, customer_id, note)
  VALUES (COALESCE(p_sale_date, current_date), p_payment_method,
          CASE WHEN p_payment_method = 'credit' THEN p_customer_id ELSE NULL END, p_note)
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