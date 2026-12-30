-- A manager's loan moves no money until the owner confirms it, and the manager cannot confirm it. Always rolls back.
DO $$
DECLARE o uuid := gen_random_uuid(); m uuid := gen_random_uuid(); acc uuid; ln uuid; csh uuid; msg text := ''; today date := (now() AT TIME ZONE 'Africa/Addis_Ababa')::date;
  own text := json_build_object('sub', o, 'role', 'authenticated')::text; mgr text := json_build_object('sub', m, 'role', 'authenticated')::text;
BEGIN
  INSERT INTO public.user_roles(user_id, shop_owner_id, role) VALUES (m, o, 'manager');
  PERFORM set_config('request.jwt.claims', own, true); SET LOCAL ROLE authenticated;
  INSERT INTO public.money_accounts(name, kind, opening_balance) VALUES ('B', 'bank', 1000) RETURNING id INTO acc;
  PERFORM set_config('request.jwt.claims', mgr, true);
  INSERT INTO public.personal_loans(borrower_name, amount, lent_on, account_id, needs_check) VALUES ('L', 500, today, acc, false) RETURNING id INTO ln;
  INSERT INTO public.personal_loans(borrower_name, amount, lent_on) VALUES ('C', 70, today) RETURNING id INTO csh;
  UPDATE public.personal_loans SET needs_check = false WHERE id IN (ln, csh);
  IF (SELECT count(*) FROM public.personal_loans WHERE needs_check) <> 2 THEN msg := msg || ' forged'; END IF;
  IF EXISTS (SELECT 1 FROM public.account_transactions WHERE loan_id = ln) THEN msg := msg || ' money-moved'; END IF;
  BEGIN INSERT INTO public.loan_repayments(loan_id, amount, paid_on, method, account_id) VALUES (ln, 10, today, 'bank', acc); msg := msg || ' repaid'; EXCEPTION WHEN raise_exception THEN NULL; END;
  RESET ROLE; IF (public.day_cash_totals(o, today, today)->'out'->>'loans')::numeric <> 0 THEN msg := msg || ' drawer'; END IF; SET LOCAL ROLE authenticated;
  PERFORM set_config('request.jwt.claims', own, true);
  UPDATE public.personal_loans SET needs_check = false WHERE id IN (ln, csh);
  IF (SELECT sum(amount) FROM public.account_transactions WHERE loan_id = ln AND direction = 'out') IS DISTINCT FROM 500 THEN msg := msg || ' not-posted'; END IF;
  IF NOT EXISTS (SELECT 1 FROM public.record_history WHERE record_id = ln AND action = 'edited' AND changed_by = o AND old_row->'changes' ? 'needs_check') THEN msg := msg || ' audit'; END IF;
  RESET ROLE; IF (public.day_cash_totals(o, today, today)->'out'->>'loans')::numeric <> 70 THEN msg := msg || ' drawer-after'; END IF; SET LOCAL ROLE authenticated;
  -- Raising a confirmed loan takes it back out until it is confirmed again; a new note does not.
  PERFORM set_config('request.jwt.claims', mgr, true);
  UPDATE public.personal_loans SET note = 'n' WHERE id = csh;
  UPDATE public.personal_loans SET amount = 900 WHERE id = ln;
  IF (SELECT needs_check FROM public.personal_loans WHERE id = csh) OR NOT (SELECT needs_check FROM public.personal_loans WHERE id = ln) OR EXISTS (SELECT 1 FROM public.account_transactions WHERE loan_id = ln) THEN msg := msg || ' edit'; END IF;
  PERFORM set_config('request.jwt.claims', own, true);
  INSERT INTO public.personal_loans(borrower_name, amount, lent_on, account_id) VALUES ('O', 5, today, acc) RETURNING id INTO csh;
  IF NOT EXISTS (SELECT 1 FROM public.account_transactions WHERE loan_id = csh) THEN msg := msg || ' owner'; END IF;
  RAISE EXCEPTION 'RESULT: %', coalesce(nullif(msg, ''), 'TEST PASSED');
END $$;
