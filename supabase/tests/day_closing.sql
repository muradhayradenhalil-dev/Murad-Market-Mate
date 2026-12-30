-- End-of-day closing: database works out the figures, one active closing per day, only the owner reopens, others stay out. Always rolls back.
DO $$
DECLARE owner uuid := gen_random_uuid(); staff uuid := gen_random_uuid(); other uuid := gen_random_uuid(); cid uuid; c record; n int; r text; msg text := '';
BEGIN
  PERFORM set_config('request.jwt.claims', json_build_object('sub', owner, 'role', 'authenticated')::text, true);
  SET LOCAL ROLE authenticated;
  INSERT INTO public.day_closings(closing_date, opening_cash, cash_in, cash_out, counted_cash, taken_out) VALUES (current_date - 1, 100, 510.30, 200.25, 400, 300) RETURNING * INTO c;
  cid := c.id;
  IF (c.expected_cash, c.difference, c.left_cash) IS DISTINCT FROM (410.05::numeric, (-10.05)::numeric, 100::numeric) OR c.closed_by <> owner OR c.user_id <> owner THEN msg := msg || ' figures:' || c::text; END IF;
  BEGIN INSERT INTO public.day_closings(closing_date, opening_cash, cash_in, cash_out, counted_cash) VALUES (current_date - 1, 0, 0, 0, 0); msg := msg || ' second-closing'; EXCEPTION WHEN unique_violation THEN NULL; END;
  BEGIN INSERT INTO public.day_closings(closing_date, opening_cash, cash_in, cash_out, counted_cash) VALUES (current_date + 2, 0, 0, 0, 0); msg := msg || ' future'; EXCEPTION WHEN invalid_parameter_value THEN NULL; END;
  BEGIN INSERT INTO public.day_closings(closing_date, opening_cash, cash_in, cash_out, counted_cash) VALUES (current_date - 5, -1, 0, 0, 0); msg := msg || ' negative'; EXCEPTION WHEN check_violation THEN NULL; END;
  BEGIN INSERT INTO public.day_closings(closing_date, opening_cash, cash_in, cash_out, counted_cash) VALUES (current_date - 5, 'NaN', 0, 0, 0); msg := msg || ' nan'; EXCEPTION WHEN check_violation THEN NULL; END;
  BEGIN INSERT INTO public.day_closings(closing_date, opening_cash, cash_in, cash_out, counted_cash, taken_out) VALUES (current_date - 5, 0, 0, 0, 5, 6); msg := msg || ' took-too-much'; EXCEPTION WHEN check_violation THEN NULL; END;
  BEGIN UPDATE public.day_closings SET counted_cash = 1 WHERE id = cid; msg := msg || ' silent-edit'; EXCEPTION WHEN insufficient_privilege THEN NULL; END;
  BEGIN DELETE FROM public.day_closings WHERE id = cid; msg := msg || ' silent-delete'; EXCEPTION WHEN insufficient_privilege THEN NULL; END;
  INSERT INTO public.shop_members(owner_id, email, role) VALUES (owner, 's@test.invalid', 'manager');
  RESET ROLE;
  UPDATE public.shop_members SET member_id = staff WHERE owner_id = owner;
  FOREACH r IN ARRAY ARRAY['manager', 'cashier', 'viewer', 'stock'] LOOP
    RESET ROLE;
    UPDATE public.shop_members SET role = r WHERE owner_id = owner;
    PERFORM set_config('request.jwt.claims', json_build_object('sub', staff, 'role', 'authenticated')::text, true);
    SET LOCAL ROLE authenticated;
    SELECT count(*) INTO n FROM public.day_closings; IF n <> (CASE WHEN r = 'manager' THEN 1 ELSE 0 END) THEN msg := msg || ' read-' || r || n; END IF;
    UPDATE public.day_closings SET reopened_at = now() WHERE id = cid; GET DIAGNOSTICS n = ROW_COUNT; IF n <> 0 THEN msg := msg || ' reopen-' || r; END IF;
    BEGIN
      INSERT INTO public.day_closings(closing_date, opening_cash, cash_in, cash_out, counted_cash) VALUES (current_date - 3, 0, 0, 0, 0) RETURNING * INTO c;
      IF r <> 'manager' THEN msg := msg || ' insert-' || r; ELSIF c.user_id <> owner OR c.closed_by <> staff OR c.closed_by_name IS NULL THEN msg := msg || ' stamp'; END IF;
    EXCEPTION WHEN insufficient_privilege THEN IF r = 'manager' THEN msg := msg || ' manager-blocked'; END IF; END;
  END LOOP;
  PERFORM set_config('request.jwt.claims', json_build_object('sub', other, 'role', 'authenticated')::text, true);
  SELECT count(*) INTO n FROM public.day_closings; IF n <> 0 THEN msg := msg || ' other-shop'; END IF;
  PERFORM set_config('request.jwt.claims', json_build_object('sub', owner, 'role', 'authenticated')::text, true);
  UPDATE public.day_closings SET reopened_at = now() WHERE id = cid;
  INSERT INTO public.day_closings(closing_date, opening_cash, cash_in, cash_out, counted_cash) VALUES (current_date - 1, 100, 0, 0, 100);
  SELECT count(*) INTO n FROM public.day_closings WHERE closing_date = current_date - 1; IF n <> 2 THEN msg := msg || ' history'; END IF;
  IF msg <> '' THEN RAISE EXCEPTION 'TEST FAIL:%', msg; END IF;
  RAISE EXCEPTION 'TEST PASSED: figures, one active closing, owner-only reopening, history kept, roles limited';
END $$;
