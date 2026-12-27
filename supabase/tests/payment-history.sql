-- Integration test: a payment and its chosen items save together, payments are stamped with who
-- recorded them, and every edit or delete of a sale, item or payment keeps the original in
-- record_history (without purchase cost) that nobody can change. Always rolls back.
DO $$
DECLARE me uuid := gen_random_uuid(); cust uuid; sid uuid; i1 uuid; i2 uuid; pid uuid; n int; j jsonb; ok boolean;
BEGIN
  PERFORM set_config('request.jwt.claims', json_build_object('sub', me, 'role', 'authenticated')::text, true);
  PERFORM set_config('request.jwt.claim.sub', me::text, true);
  SET LOCAL ROLE authenticated;
  INSERT INTO customers (name) VALUES ('አበበ') RETURNING id INTO cust;
  sid := create_sale(current_date, 'credit', cust, null, json_build_array(
    json_build_object('item_name', 'ስኳር', 'quantity', 2, 'unit_price', 500, 'unit_cost', 400),
    json_build_object('item_name', 'ዘይት', 'quantity', 1, 'unit_price', 2000, 'unit_cost', 1700))::jsonb);
  SELECT id INTO i1 FROM sale_items WHERE sale_id = sid AND item_name = 'ስኳር';
  SELECT id INTO i2 FROM sale_items WHERE sale_id = sid AND item_name = 'ዘይት';

  pid := record_debt_payment(cust, 2500, 'cash', current_date, '', null, json_build_array(json_build_object('item_id', i2, 'amount', 2000))::jsonb);
  SELECT count(*) INTO n FROM payment_allocations WHERE payment_id = pid AND sale_item_id = i2 AND amount = 2000;
  IF n <> 1 THEN RAISE EXCEPTION 'FAIL: allocation not saved'; END IF;
  IF (SELECT recorded_by FROM debt_payments WHERE id = pid) IS DISTINCT FROM me THEN RAISE EXCEPTION 'FAIL: payment not stamped'; END IF;

  ok := false;
  BEGIN PERFORM record_debt_payment(cust, 100, 'cash', current_date, '', null, json_build_array(json_build_object('item_id', i2, 'amount', 100))::jsonb);
  EXCEPTION WHEN OTHERS THEN ok := true; END;
  IF NOT ok THEN RAISE EXCEPTION 'FAIL: item paid twice'; END IF;
  ok := false;
  BEGIN PERFORM record_debt_payment(cust, 100, 'cash', current_date, '', null, json_build_array(json_build_object('item_id', i1, 'amount', 500))::jsonb);
  EXCEPTION WHEN OTHERS THEN ok := true; END;
  IF NOT ok THEN RAISE EXCEPTION 'FAIL: chosen items exceed payment'; END IF;
  IF (SELECT count(*) FROM debt_payments WHERE customer_id = cust) <> 1 THEN RAISE EXCEPTION 'FAIL: rejected payment was kept'; END IF;

  -- Writing straight to the table is held to the same rules.
  ok := false;
  BEGIN INSERT INTO payment_allocations (payment_id, sale_item_id, amount) VALUES (pid, i1, 600); EXCEPTION WHEN OTHERS THEN ok := true; END;
  IF NOT ok THEN RAISE EXCEPTION 'FAIL: direct allocation beyond the payment'; END IF;
  ok := false;
  BEGIN UPDATE payment_allocations SET amount = 2400 WHERE payment_id = pid; EXCEPTION WHEN OTHERS THEN ok := true; END;
  IF NOT ok THEN RAISE EXCEPTION 'FAIL: allocation raised beyond the item price'; END IF;

  PERFORM update_credit_debt_item(i1, 'ስኳር', 450);
  SELECT old_row INTO j FROM record_history WHERE record_id = i1 AND action = 'edited';
  IF j IS NULL OR (j->>'unit_price')::numeric <> 500 OR j ? 'unit_cost' THEN RAISE EXCEPTION 'FAIL: item edit history %', j; END IF;
  IF (SELECT changed_by FROM record_history WHERE record_id = i1) IS DISTINCT FROM me THEN RAISE EXCEPTION 'FAIL: editor not stamped'; END IF;

  DELETE FROM debt_payments WHERE id = pid;
  SELECT old_row INTO j FROM record_history WHERE record_id = pid AND action = 'deleted' AND record_type = 'payment';
  IF j IS NULL OR (j->>'amount')::numeric <> 2500 THEN RAISE EXCEPTION 'FAIL: payment delete history'; END IF;
  IF EXISTS (SELECT 1 FROM payment_allocations WHERE payment_id = pid) THEN RAISE EXCEPTION 'FAIL: allocation outlived payment'; END IF;

  DELETE FROM sales WHERE id = sid;
  SELECT old_row INTO j FROM record_history WHERE record_id = sid AND action = 'deleted' AND record_type = 'sale';
  IF j IS NULL OR jsonb_array_length(j->'items') <> 2 OR j::text LIKE '%unit_cost%' THEN RAISE EXCEPTION 'FAIL: sale delete history %', j; END IF;
  IF (SELECT count(*) FROM record_history WHERE customer_id = cust AND action <> 'created') <> 3 THEN RAISE EXCEPTION 'FAIL: expected 3 history rows, got %', (SELECT count(*) FROM record_history WHERE customer_id = cust AND action <> 'created'); END IF;

  ok := false;
  BEGIN DELETE FROM record_history WHERE customer_id = cust; EXCEPTION WHEN insufficient_privilege THEN ok := true; END;
  IF NOT ok THEN RAISE EXCEPTION 'FAIL: history could be deleted'; END IF;
  ok := false;
  BEGIN UPDATE record_history SET action = 'edited' WHERE customer_id = cust; EXCEPTION WHEN insufficient_privilege THEN ok := true; END;
  IF NOT ok THEN RAISE EXCEPTION 'FAIL: history could be edited'; END IF;

  -- Another shop sees none of it.
  PERFORM set_config('request.jwt.claims', json_build_object('sub', gen_random_uuid(), 'role', 'authenticated')::text, true);
  PERFORM set_config('request.jwt.claim.sub', (current_setting('request.jwt.claims')::json->>'sub'), true);
  IF EXISTS (SELECT 1 FROM record_history WHERE customer_id = cust) THEN RAISE EXCEPTION 'FAIL: history leaked to another shop'; END IF;

  RAISE EXCEPTION 'TEST PASSED';
END $$;
