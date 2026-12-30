-- Transfers change both accounts and are undone whole; monthly rules need the owner's permission, spread their cost and can be deleted once. Always rolls back.
DO $$
DECLARE o uuid := gen_random_uuid(); m uuid := gen_random_uuid(); a uuid; b uuid; tid uuid; rid uuid; ev recurring_payment_events; x public.expenses; n numeric; msg text := '';
BEGIN
  INSERT INTO public.user_roles(user_id, shop_owner_id, role) VALUES (m, o, 'manager');
  PERFORM set_config('request.jwt.claims', json_build_object('sub', o, 'role', 'authenticated')::text, true); SET LOCAL ROLE authenticated;
  INSERT INTO public.money_accounts(name, kind) VALUES ('1', 'telebirr') RETURNING id INTO a;
  INSERT INTO public.money_accounts(name, kind) VALUES ('2', 'bank') RETURNING id INTO b;
  INSERT INTO public.account_transfers(from_account_id, to_account_id, amount, transfer_date) VALUES (a, b, 400, '2026-12-30') RETURNING id INTO tid;
  SELECT sum(CASE direction WHEN 'in' THEN amount ELSE -amount END) INTO n FROM public.account_transactions WHERE account_id = b; IF n <> 400 THEN msg := msg || ' transfer'; END IF;
  BEGIN DELETE FROM public.account_transactions WHERE transfer_id = tid AND direction = 'in'; msg := msg || ' half-delete'; EXCEPTION WHEN raise_exception THEN NULL; END;
  DELETE FROM public.account_transfers WHERE id = tid;
  SELECT count(*) INTO n FROM public.account_transactions; IF n <> 0 THEN msg := msg || ' left-over'; END IF;
  INSERT INTO public.recurring_rules(name, category, amount, frequency, start_on) VALUES ('Rent', 'rent', 20000, 'monthly', '2026-11-17') RETURNING id INTO rid;
  PERFORM public.run_my_recurring_payments();
  SELECT count(*) INTO n FROM public.expenses; IF n <> 0 THEN msg := msg || ' ran-without-permission'; END IF;
  UPDATE public.recurring_rules SET enabled = true, authorized = true WHERE id = rid;
  PERFORM public.run_my_recurring_payments();
  SELECT * INTO x FROM public.expenses WHERE expense_date = '2026-12-17'; IF x.spread_days IS DISTINCT FROM 31 THEN msg := msg || ' spread'; END IF;
  SELECT * INTO ev FROM public.recurring_payment_events WHERE due_on = '2026-12-17';
  PERFORM set_config('request.jwt.claims', json_build_object('sub', m, 'role', 'authenticated')::text, true);
  BEGIN PERFORM public.delete_recurring_event(ev.id); msg := msg || ' manager-deletes'; EXCEPTION WHEN raise_exception THEN NULL; END;
  PERFORM set_config('request.jwt.claims', json_build_object('sub', o, 'role', 'authenticated')::text, true);
  PERFORM public.delete_recurring_event(ev.id);
  PERFORM public.run_my_recurring_payments();
  -- A restarted schedule skips the deleted date too.
  UPDATE public.recurring_rules SET start_on = '2026-10-17', enabled = true, authorized = true WHERE id = rid;
  UPDATE public.recurring_rules SET enabled = true, authorized = true WHERE id = rid;
  PERFORM public.run_my_recurring_payments();
  IF NOT EXISTS (SELECT 1 FROM public.expenses WHERE expense_date = '2026-10-17') THEN msg := msg || ' not-restarted'; END IF;
  IF EXISTS (SELECT 1 FROM public.expenses WHERE expense_date = '2026-12-17') THEN msg := msg || ' recorded-again'; END IF;
  IF msg <> '' THEN RAISE EXCEPTION 'TEST FAIL:%', msg; END IF;
  RAISE EXCEPTION 'TEST PASSED';
END $$;
