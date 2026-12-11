-- Integration test: Telebirr/bank sales and debt repayments linked to an account add money to it,
-- stock still drops per item, deleting the sale removes the money and returns stock. Always rolls back.
DO $$
DECLARE acct uuid; bank_acct uuid; bank_sale uuid; p uuid; sid uuid; cust uuid; dp uuid; bal numeric; st numeric;
BEGIN
  PERFORM set_config('request.jwt.claims', json_build_object('sub', gen_random_uuid(), 'role', 'authenticated')::text, true);
  PERFORM set_config('request.jwt.claim.sub', (current_setting('request.jwt.claims')::json->>'sub'), true);
  SET LOCAL ROLE authenticated;
  INSERT INTO money_accounts (name, kind, opening_balance) VALUES ('Telebirr', 'telebirr', 0) RETURNING id INTO acct;
  INSERT INTO products (name, unit, unit_price, unit_cost) VALUES ('ሱካር', 'kg', 120, 100) RETURNING id INTO p;
  INSERT INTO stock_movements (product_id, kind, quantity) VALUES (p, 'in', 10);

  sid := create_sale(current_date, 'telebirr', null, null, json_build_array(json_build_object('product_id', p, 'item_name', 'ሱካር', 'quantity', 3, 'unit_price', 120, 'unit_cost', 100))::jsonb, acct);
  SELECT COALESCE(SUM(amount),0) INTO bal FROM account_transactions WHERE account_id = acct AND direction = 'in';
  SELECT stock INTO st FROM products WHERE id = p;
  IF bal <> 360 OR st <> 7 THEN RAISE EXCEPTION 'FAIL: after sale wallet=% stock=%', bal, st; END IF;

  PERFORM create_sale(current_date, 'cash', null, null, json_build_array(json_build_object('product_id', p, 'item_name', 'ሱካር', 'quantity', 1, 'unit_price', 120))::jsonb, acct);
  SELECT COALESCE(SUM(amount),0) INTO bal FROM account_transactions WHERE account_id = acct;
  IF bal <> 360 THEN RAISE EXCEPTION 'FAIL: cash sale touched wallet %', bal; END IF;

  INSERT INTO customers (name) VALUES ('Abebe') RETURNING id INTO cust;
  INSERT INTO debt_payments (customer_id, amount, method, paid_on, account_id) VALUES (cust, 50, 'telebirr', current_date, acct) RETURNING id INTO dp;
  SELECT COALESCE(SUM(amount),0) INTO bal FROM account_transactions WHERE account_id = acct;
  IF bal <> 410 THEN RAISE EXCEPTION 'FAIL: repayment wallet %', bal; END IF;

  DELETE FROM sales WHERE id = sid;
  SELECT COALESCE(SUM(amount),0) INTO bal FROM account_transactions WHERE account_id = acct;
  SELECT stock INTO st FROM products WHERE id = p;
  IF bal <> 50 OR st <> 9 THEN RAISE EXCEPTION 'FAIL: after delete wallet=% stock=%', bal, st; END IF;
  INSERT INTO money_accounts (name, kind, opening_balance) VALUES ('Bank', 'bank', 600) RETURNING id INTO bank_acct;
  bank_sale := create_sale(current_date, 'bank', null, null, json_build_array(json_build_object('product_id', p, 'item_name', 'ሱካር', 'quantity', 2, 'unit_price', 120, 'unit_cost', 100))::jsonb, bank_acct);
  SELECT opening_balance + (SELECT COALESCE(SUM(CASE WHEN direction = 'in' THEN amount ELSE -amount END),0) FROM account_transactions WHERE account_id = bank_acct) INTO bal FROM money_accounts WHERE id = bank_acct;
  SELECT stock INTO st FROM products WHERE id = p;
  IF bal <> 840 OR st <> 7 THEN RAISE EXCEPTION 'FAIL: bank balance=% stock=%', bal, st; END IF;
  SELECT COALESCE(SUM(amount),0) INTO bal FROM account_transactions WHERE account_id = acct;
  IF bal <> 50 THEN RAISE EXCEPTION 'FAIL: bank sale changed Telebirr %', bal; END IF;
  DELETE FROM sales WHERE id = bank_sale;
  SELECT stock INTO st FROM products WHERE id = p;
  IF st <> 9 OR EXISTS(SELECT 1 FROM account_transactions WHERE account_id = bank_acct) THEN RAISE EXCEPTION 'FAIL: bank reversal'; END IF;
  RAISE EXCEPTION 'TEST PASSED';
END $$;

-- Supplier payment from a bank account deducts it; deleting returns it. Always rolls back.
DO $$
DECLARE acct uuid; sup uuid; se uuid; bal numeric;
BEGIN
  PERFORM set_config('request.jwt.claims', json_build_object('sub', gen_random_uuid(), 'role', 'authenticated')::text, true);
  PERFORM set_config('request.jwt.claim.sub', (current_setting('request.jwt.claims')::json->>'sub'), true);
  SET LOCAL ROLE authenticated;
  INSERT INTO money_accounts (name, kind, opening_balance) VALUES ('Bank', 'bank', 1000) RETURNING id INTO acct;
  INSERT INTO suppliers (name) VALUES ('Supplier') RETURNING id INTO sup;
  INSERT INTO supplier_entries (supplier_id, kind, amount, method, entry_date, account_id) VALUES (sup, 'payment', 400, 'bank', current_date, acct) RETURNING id INTO se;
  SELECT 1000 + COALESCE(SUM(CASE WHEN direction='in' THEN amount ELSE -amount END),0) INTO bal FROM account_transactions WHERE account_id = acct;
  IF bal <> 600 THEN RAISE EXCEPTION 'FAIL: supplier payment balance %', bal; END IF;
  DELETE FROM supplier_entries WHERE id = se;
  IF EXISTS (SELECT 1 FROM account_transactions WHERE account_id = acct) THEN RAISE EXCEPTION 'FAIL: supplier reversal'; END IF;
  RAISE EXCEPTION 'TEST PASSED';
END $$;
