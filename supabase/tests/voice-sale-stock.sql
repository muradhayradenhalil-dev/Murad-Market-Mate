-- Integration test: what a confirmed voice sale and expense write (create_sale + expenses insert,
-- exactly as voice-tools.server.ts runs them) lowers product stock per item and saves the expense.
-- Runs as a fresh test owner and always ends by raising, so every row is rolled back.
DO $$
DECLARE sugar uuid; bread uuid; s numeric; b numeric; e uuid; neg boolean := false;
BEGIN
  PERFORM set_config('request.jwt.claims', json_build_object('sub', gen_random_uuid(), 'role', 'authenticated')::text, true);
  PERFORM set_config('request.jwt.claim.sub', (current_setting('request.jwt.claims')::json->>'sub'), true);
  SET LOCAL ROLE authenticated;
  INSERT INTO products (name, unit, unit_price, unit_cost) VALUES ('ሱካር', 'kg', 220, 175) RETURNING id INTO sugar;
  INSERT INTO products (name, unit, unit_price, unit_cost) VALUES ('ዳቦ', 'piece', 15, 13) RETURNING id INTO bread;
  INSERT INTO stock_movements (product_id, kind, quantity) VALUES (sugar, 'in', 111.75), (bread, 'in', 23);

  PERFORM create_sale(current_date, 'cash', null, 'Voice assistant', json_build_array(
    json_build_object('product_id', sugar, 'item_name', 'ሱካር', 'quantity', 3, 'unit_price', 220, 'unit_cost', 175, 'unit', 'kg'),
    json_build_object('product_id', bread, 'item_name', 'ዳቦ', 'quantity', 2, 'unit_price', 15, 'unit_cost', 13, 'unit', 'piece'))::jsonb);
  SELECT stock INTO s FROM products WHERE id = sugar;
  SELECT stock INTO b FROM products WHERE id = bread;
  IF s <> 108.75 OR b <> 21 THEN RAISE EXCEPTION 'FAIL: stock after sale sugar=% bread=%', s, b; END IF;

  INSERT INTO expenses (expense_date, amount, category, description, method) VALUES (current_date, 500, 'transport', 'Voice assistant', 'cash') RETURNING id INTO e;
  IF e IS NULL THEN RAISE EXCEPTION 'FAIL: expense not saved'; END IF;
  SELECT stock INTO s FROM products WHERE id = sugar;
  IF s <> 108.75 THEN RAISE EXCEPTION 'FAIL: expense changed stock'; END IF;

  RAISE EXCEPTION 'TEST PASSED: sale lowered sugar 111.75→108.75 and bread 23→21; expense saved';
END $$;
