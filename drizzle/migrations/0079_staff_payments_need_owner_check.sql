ALTER TABLE public.debt_payments ADD COLUMN needs_check boolean NOT NULL DEFAULT false;
COMMENT ON COLUMN public.debt_payments.needs_check IS 'Recorded or changed by an employee and not yet confirmed by the owner or a manager; does not free credit room';

CREATE FUNCTION public.guard_payment_check() RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path TO 'public' AS $$
BEGIN
  -- Background jobs have no user. The mark is decided here from the saved role, never taken from the caller.
  IF auth.uid() IS NULL THEN RETURN NEW; END IF;
  IF public.shop_role() IN ('owner','manager') THEN
    IF TG_OP = 'INSERT' THEN NEW.needs_check := false; END IF;
    RETURN NEW;
  END IF;
  NEW.needs_check := CASE WHEN TG_OP = 'INSERT' THEN true
    ELSE OLD.needs_check OR NEW.amount IS DISTINCT FROM OLD.amount OR NEW.customer_id IS DISTINCT FROM OLD.customer_id END;
  RETURN NEW;
END $$;
REVOKE ALL ON FUNCTION public.guard_payment_check() FROM PUBLIC, anon, authenticated;
CREATE TRIGGER debt_payments_needs_check BEFORE INSERT OR UPDATE ON public.debt_payments FOR EACH ROW EXECUTE FUNCTION public.guard_payment_check();
CREATE INDEX debt_payments_waiting_check ON public.debt_payments (user_id, customer_id) WHERE needs_check;

DO $$ DECLARE d text; b text; BEGIN
  d := pg_get_functiondef('public.save_sale(uuid,uuid,date,text,uuid,text,jsonb,uuid)'::regprocedure); b := d;
  d := replace(d, 'WHERE dp.customer_id=p_customer_id)', 'WHERE dp.customer_id=p_customer_id AND NOT dp.needs_check)');
  IF d = b THEN RAISE EXCEPTION 'save_sale'; END IF; EXECUTE d;
  d := pg_get_functiondef('public.update_credit_debt_item(uuid,text,numeric)'::regprocedure); b := d;
  d := replace(d, 'WHERE dp.customer_id=cid;', 'WHERE dp.customer_id=cid AND NOT dp.needs_check;');
  IF d = b THEN RAISE EXCEPTION 'update_credit_debt_item'; END IF; EXECUTE d;
  -- Confirming changes no amount, so it also works for a day that is already closed.
  d := pg_get_functiondef('public.guard_closed_day()'::regprocedure); b := d;
  d := replace(d, 'ARRAY[''proof_path'',', 'ARRAY[''needs_check'',''proof_path'',');
  IF d = b THEN RAISE EXCEPTION 'guard_closed_day'; END IF; EXECUTE d;
  d := pg_get_functiondef('public.log_record_change()'::regprocedure); b := d;
  d := replace(d, '  v_owner := (v_old->>''user_id'')::uuid;', '  IF TG_OP = ''UPDATE'' AND v_old->>''needs_check'' = ''true'' AND v_new->>''needs_check'' = ''false'' THEN v_old := v_old || ''{"checked": true}''; END IF;
  v_owner := (v_old->>''user_id'')::uuid;');
  IF d = b THEN RAISE EXCEPTION 'log_record_change'; END IF; EXECUTE d;
END $$;