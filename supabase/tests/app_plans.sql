-- App plans: amount set by the database, reference used once, only the app owner approves, paid time never overlaps. Always rolls back.
DO $$
DECLARE shop uuid := gen_random_uuid(); shop2 uuid := gen_random_uuid(); boss uuid := gen_random_uuid(); pid uuid; p2 uuid; d date; n int; a numeric; msg text := ''; today date := (now() AT TIME ZONE 'Africa/Addis_Ababa')::date;
BEGIN
  INSERT INTO public.platform_admins(user_id) VALUES (boss);
  PERFORM set_config('request.jwt.claims', json_build_object('sub', shop, 'role', 'authenticated')::text, true);
  SET LOCAL ROLE authenticated;
  pid := public.submit_plan_payment(3, 'telebirr', 'abc 1234567');
  SELECT amount INTO a FROM public.plan_payments WHERE id = pid AND reference = 'ABC1234567' AND status = 'pending'; IF a IS DISTINCT FROM (SELECT monthly_price * 3 FROM public.plan_settings) THEN msg := msg || ' amount'; END IF;
  BEGIN PERFORM public.submit_plan_payment(1, 'telebirr', 'XYZ1234567'); msg := msg || ' two-waiting'; EXCEPTION WHEN unique_violation THEN NULL; END;
  BEGIN PERFORM public.decide_plan_payment(pid, true); msg := msg || ' self-approve'; EXCEPTION WHEN insufficient_privilege THEN NULL; END;
  BEGIN INSERT INTO public.plan_payments(owner_id, months, amount, method, reference, status) VALUES (shop, 12, 1, 'bank', 'FREE123456', 'approved'); msg := msg || ' direct-insert'; EXCEPTION WHEN insufficient_privilege THEN NULL; END;
  BEGIN UPDATE public.plan_payments SET status = 'approved'; msg := msg || ' direct-approve'; EXCEPTION WHEN insufficient_privilege THEN NULL; END;
  BEGIN INSERT INTO public.platform_admins(user_id) VALUES (shop); msg := msg || ' self-admin'; EXCEPTION WHEN insufficient_privilege THEN NULL; END;
  UPDATE public.plan_settings SET monthly_price = 1 WHERE id; GET DIAGNOSTICS n = ROW_COUNT; IF n <> 0 THEN msg := msg || ' price-edit'; END IF;
  SELECT count(*) INTO n FROM public.plan_shops(); IF n <> 0 THEN msg := msg || ' shop-list'; END IF;
  PERFORM set_config('request.jwt.claims', json_build_object('sub', shop2, 'role', 'authenticated')::text, true);
  SELECT count(*) INTO n FROM public.plan_payments; IF n <> 0 THEN msg := msg || ' other-shop'; END IF;
  BEGIN PERFORM public.submit_plan_payment(1, 'telebirr', 'ABC1234567'); msg := msg || ' reference-reused'; EXCEPTION WHEN unique_violation THEN NULL; END;
  PERFORM set_config('request.jwt.claims', json_build_object('sub', boss, 'role', 'authenticated')::text, true);
  SELECT waiting INTO n FROM public.my_plan(); IF n < 1 THEN msg := msg || ' waiting-count'; END IF;
  d := public.decide_plan_payment(pid, true); IF d <> (today + interval '3 months')::date THEN msg := msg || ' first-until:' || d; END IF;
  BEGIN PERFORM public.decide_plan_payment(pid, false); msg := msg || ' decided-twice'; EXCEPTION WHEN raise_exception THEN NULL; END;
  PERFORM set_config('request.jwt.claims', json_build_object('sub', shop, 'role', 'authenticated')::text, true);
  p2 := public.submit_plan_payment(1, 'bank', 'NEXT123456');
  PERFORM set_config('request.jwt.claims', json_build_object('sub', boss, 'role', 'authenticated')::text, true);
  IF public.decide_plan_payment(p2, true) <> (d + interval '1 month')::date THEN msg := msg || ' overlap'; END IF;
  IF msg <> '' THEN RAISE EXCEPTION 'TEST FAIL:%', msg; END IF;
  RAISE EXCEPTION 'TEST PASSED: amount fixed, reference once, app owner approves, paid time follows on';
END $$;
