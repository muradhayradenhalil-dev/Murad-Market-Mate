-- Integration test: the database's create_sale blocks credit sales over a customer's limit
-- and allows sales within it. Runs as a freshly made shop owner (JWT claims set for this
-- transaction only). It always ends by raising 'TEST PASSED' or 'FAIL: ...', which rolls
-- back every row it created, so nothing is ever saved.
DO $$
DECLARE c uuid; nolimit uuid; blocked boolean; msg text;
BEGIN
  PERFORM set_config('request.jwt.claims', json_build_object('sub', gen_random_uuid(), 'role', 'authenticated')::text, true);
  PERFORM set_config('request.jwt.claim.sub', (current_setting('request.jwt.claims')::json->>'sub'), true);
  SET LOCAL ROLE authenticated;  -- run under the app's real permissions (row security on)
  IF public.shop_owner_id() IS NULL OR public.shop_role() <> 'owner' THEN RAISE EXCEPTION 'FAIL: test shop owner not set up'; END IF;

  INSERT INTO customers (name, credit_limit) VALUES ('Test Limit 1000', 1000) RETURNING id INTO c;
  INSERT INTO customers (name, credit_limit) VALUES ('Test No Limit', 0) RETURNING id INTO nolimit;

  -- within limit: 900 of 1000
  PERFORM create_sale(current_date, 'credit', c, null, '[{"item_name":"Sugar","quantity":9,"unit_price":100}]');

  -- 900 + 150 = 1050 > 1000: blocked
  blocked := false;
  BEGIN
    PERFORM create_sale(current_date, 'credit', c, null, '[{"item_name":"Oil","quantity":1,"unit_price":150}]');
  EXCEPTION WHEN raise_exception THEN blocked := SQLERRM LIKE 'Credit limit exceeded: 100.00 Br remaining%'; msg := SQLERRM;
  END;
  IF NOT blocked THEN RAISE EXCEPTION 'FAIL: over-limit sale not blocked (%)', coalesce(msg, 'it was saved'); END IF;

  -- exactly reaching the limit is allowed
  PERFORM create_sale(current_date, 'credit', c, null, '[{"item_name":"Tea","quantity":1,"unit_price":100}]');

  -- repayment of 300 frees room: 250 fits, then 51 more does not (700+250+51 = 1001)
  INSERT INTO debt_payments (customer_id, amount) VALUES (c, 300);
  PERFORM create_sale(current_date, 'credit', c, null, '[{"item_name":"Rice","quantity":1,"unit_price":250}]');
  blocked := false;
  BEGIN
    PERFORM create_sale(current_date, 'credit', c, null, '[{"item_name":"Salt","quantity":1,"unit_price":51}]');
  EXCEPTION WHEN raise_exception THEN blocked := true;
  END;
  IF NOT blocked THEN RAISE EXCEPTION 'FAIL: sale over limit after repayment not blocked'; END IF;

  -- cash sales ignore the limit; limit 0 means no limit
  PERFORM create_sale(current_date, 'cash', c, null, '[{"item_name":"Cash","quantity":1,"unit_price":5000}]');
  PERFORM create_sale(current_date, 'credit', nolimit, null, '[{"item_name":"Bulk","quantity":1,"unit_price":30304.44}]');

  -- blocked sales left nothing behind
  IF (SELECT count(*) FROM sales WHERE customer_id = c) <> 3 THEN RAISE EXCEPTION 'FAIL: blocked sale was partly saved'; END IF;

  RAISE EXCEPTION 'TEST PASSED (all test rows rolled back)';
END $$;
