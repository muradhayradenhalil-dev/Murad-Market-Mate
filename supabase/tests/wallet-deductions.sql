-- Integration test: fixed expenses and Equb entries linked to a wallet move its balance;
-- editing an expense or deleting an Equb entry updates the wallet. Always rolls back.
DO $$
DECLARE a uuid; e uuid; q uuid; g uuid; fx uuid; net numeric;
BEGIN
  PERFORM set_config('request.jwt.claims', json_build_object('sub', gen_random_uuid(), 'role', 'authenticated')::text, true);
  SET LOCAL ROLE authenticated;
  INSERT INTO money_accounts (name, kind, opening_balance) VALUES ('Test CBE', 'bank', 10000) RETURNING id INTO a;
  INSERT INTO fixed_expenses (name, category, amount, frequency, account_id) VALUES ('Rent', 'rent', 3000, 'monthly', a) RETURNING id INTO fx;
  INSERT INTO expenses (category, description, amount, account_id, fixed_expense_id) VALUES ('rent', 'Rent', 3000, a, fx) RETURNING id INTO e;
  INSERT INTO equb_groups (name, contribution, frequency, members) VALUES ('Daily Equb', 200, 'daily', 10) RETURNING id INTO g;
  INSERT INTO equb_entries (group_id, kind, amount, account_id) VALUES (g, 'contribution', 200, a) RETURNING id INTO q;
  INSERT INTO equb_entries (group_id, kind, amount, account_id) VALUES (g, 'payout', 2000, a);
  SELECT sum(CASE WHEN direction='in' THEN amount ELSE -amount END) INTO net FROM account_transactions WHERE account_id = a;
  IF net <> -1200 THEN RAISE EXCEPTION 'FAIL: wallet moves % (expected -1200)', net; END IF;
  UPDATE expenses SET amount = 2500 WHERE id = e;
  DELETE FROM equb_entries WHERE id = q;
  SELECT sum(CASE WHEN direction='in' THEN amount ELSE -amount END) INTO net FROM account_transactions WHERE account_id = a;
  IF net <> -500 THEN RAISE EXCEPTION 'FAIL: after edit/delete % (expected -500)', net; END IF;
  RAISE EXCEPTION 'TEST PASSED';
END $$;
