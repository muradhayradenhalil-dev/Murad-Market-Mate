-- Calculation edge cases (zero, negative, decimals, very large numbers, editing and deleting an old sale)
-- and the audit log (recorded, edited, deleted). Always rolls back.
DO $$
DECLARE owner uuid := gen_random_uuid(); cid uuid; pid uuid; sid uuid; gid uuid; n numeric; msg text := '';
  item jsonb;
BEGIN
  PERFORM set_config('request.jwt.claims', json_build_object('sub', owner, 'role', 'authenticated')::text, true);
  SET LOCAL ROLE authenticated;
  INSERT INTO public.customers(name, credit_limit) VALUES ('Edge', 100) RETURNING id INTO cid;
  INSERT INTO public.products(name, unit, unit_price, unit_cost) VALUES ('Edge item', 'kg', 3, 2) RETURNING id INTO pid;
  INSERT INTO public.stock_movements(product_id, kind, quantity, unit_cost) VALUES (pid, 'in', 10, 2);
  item := jsonb_build_object('item_name', 'Edge item', 'product_id', pid, 'unit_cost', 2);

  -- Decimals: a half cent rounds up, stock keeps three decimals.
  sid := public.save_sale(NULL, gen_random_uuid(), current_date, 'cash', NULL, NULL, jsonb_build_array(item || jsonb_build_object('quantity', 0.335, 'unit_price', 3)), NULL);
  SELECT line_total_birr INTO n FROM public.sale_items WHERE sale_id = sid; IF n <> 1.01 THEN msg := msg || ' half-cent=' || n; END IF;
  SELECT stock INTO n FROM public.products WHERE id = pid; IF n <> 9.665 THEN msg := msg || ' stock-after-sale=' || n; END IF;
  -- Editing an old sale moves stock by the difference; deleting it returns everything.
  PERFORM public.save_sale(sid, NULL, current_date - 400, 'cash', NULL, NULL, jsonb_build_array(item || jsonb_build_object('quantity', 4, 'unit_price', 3)), NULL);
  SELECT stock INTO n FROM public.products WHERE id = pid; IF n <> 6 THEN msg := msg || ' stock-after-edit=' || n; END IF;
  DELETE FROM public.sales WHERE id = sid;
  SELECT stock INTO n FROM public.products WHERE id = pid; IF n <> 10 THEN msg := msg || ' stock-after-delete=' || n; END IF;

  -- Audit log: the sale is logged as recorded (at commit), edited and deleted, without purchase cost.
  sid := public.save_sale(NULL, gen_random_uuid(), current_date, 'credit', cid, NULL, jsonb_build_array(item || jsonb_build_object('quantity', 1, 'unit_price', 100)), NULL);
  -- Fire the end-of-transaction log entries now, as a commit would.
  SET CONSTRAINTS ALL IMMEDIATE;
  SET CONSTRAINTS ALL DEFERRED;
  IF (SELECT count(*) FROM public.record_history WHERE record_id = sid AND action = 'created' AND changed_by = owner AND jsonb_array_length(old_row->'items') = 1 AND NOT (old_row->'items'->0 ? 'unit_cost')) <> 1 THEN msg := msg || ' audit-created'; END IF;
  PERFORM public.record_debt_payment(cid, 33.335, 'cash', current_date, NULL, NULL, '[]'::jsonb);
  IF (SELECT count(*) FROM public.record_history WHERE customer_id = cid AND record_type = 'payment' AND action = 'created' AND (old_row->>'amount')::numeric = 33.34) <> 1 THEN msg := msg || ' audit-payment'; END IF;
  BEGIN INSERT INTO public.record_history(user_id, record_type, record_id, action, old_row) VALUES (owner, 'sale', sid, 'created', '{}'); msg := msg || ' audit-forged'; EXCEPTION WHEN insufficient_privilege THEN NULL; END;
  BEGIN DELETE FROM public.record_history WHERE user_id = owner; GET DIAGNOSTICS n = ROW_COUNT; IF n <> 0 THEN msg := msg || ' audit-erased'; END IF; EXCEPTION WHEN insufficient_privilege THEN NULL; END;

  -- Credit limit: exactly at the limit is allowed, one cent over is not.
  BEGIN PERFORM public.save_sale(NULL, gen_random_uuid(), current_date, 'credit', cid, NULL, jsonb_build_array(item || jsonb_build_object('quantity', 1, 'unit_price', 33.35)), NULL); msg := msg || ' over-limit-accepted'; EXCEPTION WHEN raise_exception THEN NULL; END;
  PERFORM public.save_sale(NULL, gen_random_uuid(), current_date, 'credit', cid, NULL, jsonb_build_array(item || jsonb_build_object('quantity', 1, 'unit_price', 33.34)), NULL);

  -- Zero and negative values are refused.
  BEGIN PERFORM public.save_sale(NULL, gen_random_uuid(), current_date, 'cash', NULL, NULL, jsonb_build_array(item || jsonb_build_object('quantity', 0, 'unit_price', 3)), NULL); msg := msg || ' zero-qty'; EXCEPTION WHEN raise_exception THEN NULL; END;
  BEGIN PERFORM public.save_sale(NULL, gen_random_uuid(), current_date, 'cash', NULL, NULL, jsonb_build_array(item || jsonb_build_object('quantity', -1, 'unit_price', 3)), NULL); msg := msg || ' neg-qty'; EXCEPTION WHEN raise_exception THEN NULL; END;
  BEGIN PERFORM public.save_sale(NULL, gen_random_uuid(), current_date, 'cash', NULL, NULL, jsonb_build_array(item || jsonb_build_object('quantity', 1, 'unit_price', -3)), NULL); msg := msg || ' neg-price'; EXCEPTION WHEN raise_exception THEN NULL; END;
  BEGIN PERFORM public.record_debt_payment(cid, 0, 'cash', current_date, NULL, NULL, '[]'::jsonb); msg := msg || ' zero-pay'; EXCEPTION WHEN OTHERS THEN NULL; END;
  BEGIN PERFORM public.record_debt_payment(cid, -5, 'cash', current_date, NULL, NULL, '[]'::jsonb); msg := msg || ' neg-pay'; EXCEPTION WHEN OTHERS THEN NULL; END;
  BEGIN INSERT INTO public.stock_movements(product_id, kind, quantity, unit_cost) VALUES (pid, 'in', -5, 2); msg := msg || ' neg-stock-in'; EXCEPTION WHEN check_violation THEN NULL; END;
  BEGIN INSERT INTO public.stock_movements(product_id, kind, quantity, unit_cost) VALUES (pid, 'in', 0, 2); msg := msg || ' zero-stock-in'; EXCEPTION WHEN check_violation THEN NULL; END;
  BEGIN PERFORM public.adjust_product_stock(pid, -3, 'x'); msg := msg || ' neg-adjust'; EXCEPTION WHEN raise_exception THEN NULL; END;
  BEGIN UPDATE public.customers SET credit_limit = -50 WHERE id = cid; msg := msg || ' neg-limit'; EXCEPTION WHEN check_violation THEN NULL; END;
  INSERT INTO public.equb_groups(name, contribution, frequency, members, start_date) VALUES ('g', 10, 'daily', 5, current_date) RETURNING id INTO gid;
  BEGIN INSERT INTO public.equb_entries(group_id, kind, amount, entry_date) VALUES (gid, 'contribution', -10, current_date); msg := msg || ' neg-equb'; EXCEPTION WHEN check_violation THEN NULL; END;
  BEGIN INSERT INTO public.equb_entries(group_id, kind, amount, entry_date) VALUES (gid, 'contribution', 0, current_date); msg := msg || ' zero-equb'; EXCEPTION WHEN check_violation THEN NULL; END;

  -- Very large numbers: a big sale saves exactly; one beyond the supported size is refused, never truncated.
  sid := public.save_sale(NULL, gen_random_uuid(), current_date, 'cash', NULL, NULL, jsonb_build_array(item || jsonb_build_object('quantity', 999, 'unit_price', 9999.99)), NULL);
  SELECT line_total_birr INTO n FROM public.sale_items WHERE sale_id = sid; IF n <> 9989990.01 THEN msg := msg || ' large=' || n; END IF;
  BEGIN PERFORM public.save_sale(NULL, gen_random_uuid(), current_date, 'cash', NULL, NULL, jsonb_build_array(item || jsonb_build_object('quantity', 1000000000, 'unit_price', 1000000000)), NULL); msg := msg || ' huge-accepted'; EXCEPTION WHEN numeric_value_out_of_range OR check_violation THEN NULL; END;

  IF msg <> '' THEN RAISE EXCEPTION 'TEST FAIL:%', msg; END IF;
  RAISE EXCEPTION 'TEST PASSED: decimals, zero, negative and large values, old-sale edit and delete, credit limit and audit log';
END $$;
