DO $$
DECLARE o uuid := gen_random_uuid(); acc uuid; f uuid; n int; bal numeric;
BEGIN
  INSERT INTO money_accounts (user_id, name, kind, opening_balance) VALUES (o, 'T', 'bank', 10000) RETURNING id INTO acc;
  INSERT INTO fixed_expenses (user_id, name, category, amount, frequency, method, account_id, last_recorded_on)
  VALUES (o, 'Rent', 'rent', 3000, 'monthly', 'bank', acc, '2026-10-05') RETURNING id INTO f;
  PERFORM set_config('request.jwt.claims', json_build_object('sub',o,'role','authenticated')::text,true);
  UPDATE recurring_rules SET authorized=true WHERE fixed_expense_id=f;
  n := public.auto_record_fixed_expenses('2026-12-05');
  IF (SELECT count(*) FROM expenses WHERE fixed_expense_id = f) <> 2 THEN RAISE EXCEPTION 'FAIL: expected 2 rent expenses (Nov 5, Dec 5)'; END IF;
  SELECT sum(amount) INTO bal FROM account_transactions WHERE account_id = acc AND direction = 'out';
  IF bal <> 6000 THEN RAISE EXCEPTION 'FAIL: wallet out %', bal; END IF;
  PERFORM public.auto_record_fixed_expenses('2026-12-05');
  IF (SELECT count(*) FROM expenses WHERE fixed_expense_id = f) <> 2 THEN RAISE EXCEPTION 'FAIL: rerun duplicated'; END IF;
  IF (SELECT last_recorded_on FROM fixed_expenses WHERE id = f) <> '2026-12-05' THEN RAISE EXCEPTION 'FAIL: date'; END IF;
  RAISE EXCEPTION 'TEST PASSED';
END $$;
