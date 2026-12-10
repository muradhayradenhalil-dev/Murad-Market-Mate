-- Integration test: Telebirr/bank sales and debt repayments linked to an account add money to it,
-- stock still drops per item, deleting the sale removes the money and returns stock. Always rolls back.
DO $$
DECLARE acct uuid; p uuid; sid uuid; cust uuid; dp uuid; bal numeric; st numeric;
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
  RAISE EXCEPTION 'TEST PASSED';
END $$;
