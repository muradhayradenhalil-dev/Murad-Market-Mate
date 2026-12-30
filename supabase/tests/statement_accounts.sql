-- Statement accounts: only chosen bank/Telebirr accounts, own shop only, readable by a cashier who sees credit; "other" business type gets sample data. Always rolls back.
DO $$
DECLARE o uuid := gen_random_uuid(); c uuid := gen_random_uuid(); x uuid := gen_random_uuid(); n int; got text; msg text := '';
BEGIN
  PERFORM set_config('request.jwt.claims', json_build_object('sub', o, 'role', 'authenticated')::text, true);
  SET LOCAL ROLE authenticated;
  INSERT INTO public.shop_profile(owner_id, business_type) VALUES (o, 'other');
  PERFORM public.load_demo_data('en');
  SELECT count(*) INTO n FROM public.products_read WHERE user_id = o; IF n <> 6 THEN msg := msg || ' other-sample:' || n; END IF;
  INSERT INTO public.money_accounts(name, nickname, kind) VALUES ('1000111', 'CBE', 'bank'), ('0911', NULL, 'telebirr'), ('Till', NULL, 'cash');
  INSERT INTO public.money_accounts(name, kind, show_on_statement) VALUES ('999', 'bank', false);
  SELECT string_agg(number, ',' ORDER BY number) INTO got FROM public.statement_accounts(); IF got IS DISTINCT FROM '0911,1000111' THEN msg := msg || ' owner:' || coalesce(got, '-'); END IF;
  RESET ROLE;
  INSERT INTO public.user_roles(user_id, shop_owner_id, role) VALUES (c, o, 'cashier');
  SET LOCAL ROLE authenticated;
  PERFORM set_config('request.jwt.claims', json_build_object('sub', c, 'role', 'authenticated')::text, true);
  SELECT count(*) INTO n FROM public.statement_accounts(); IF n <> 2 THEN msg := msg || ' cashier:' || n; END IF;
  SELECT count(*) INTO n FROM public.money_accounts; IF n <> 0 THEN msg := msg || ' cashier-balances'; END IF;
  PERFORM set_config('request.jwt.claims', json_build_object('sub', x, 'role', 'authenticated')::text, true);
  SELECT count(*) INTO n FROM public.statement_accounts(); IF n <> 0 THEN msg := msg || ' other-shop'; END IF;
  RESET ROLE; SET LOCAL ROLE anon;
  BEGIN PERFORM public.statement_accounts(); msg := msg || ' anon'; EXCEPTION WHEN insufficient_privilege THEN NULL; END;
  IF msg <> '' THEN RAISE EXCEPTION 'TEST FAIL:%', msg; END IF;
  RAISE EXCEPTION 'TEST PASSED';
END $$;
