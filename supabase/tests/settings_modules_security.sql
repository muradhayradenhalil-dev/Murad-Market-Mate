-- New Settings pages: own sessions only, alert log closed to the app, only the owner changes shop settings, change logged. Always rolls back.
DO $$
DECLARE a uuid; sid uuid; other uuid := gen_random_uuid(); n int; mine int; msg text := '';
BEGIN
  SELECT user_id, id INTO a, sid FROM auth.sessions WHERE not_after IS NULL OR not_after > now() LIMIT 1;
  IF a IS NULL THEN RAISE EXCEPTION 'TEST FAIL: no session to check'; END IF;
  SELECT least(count(*), 50) INTO mine FROM auth.sessions WHERE user_id = a AND (not_after IS NULL OR not_after > now());
  PERFORM set_config('request.jwt.claims', json_build_object('sub', a, 'role', 'authenticated', 'session_id', sid)::text, true);
  SET LOCAL ROLE authenticated;
  SELECT count(*) INTO n FROM public.my_devices(); IF n <> mine THEN msg := msg || ' own-sessions'; END IF;
  PERFORM public.note_device('Chrome · Android');
  SELECT count(*) INTO n FROM public.my_devices() WHERE is_current AND id = sid AND device = 'Chrome · Android'; IF n <> 1 THEN msg := msg || ' device-name'; END IF;
  PERFORM set_config('request.jwt.claims', json_build_object('sub', other, 'role', 'authenticated', 'session_id', sid)::text, true);
  SELECT count(*) INTO n FROM public.my_devices(); IF n <> 0 THEN msg := msg || ' other-sessions'; END IF;
  PERFORM public.note_device('Stolen name');
  BEGIN PERFORM 1 FROM public.sent_alerts; msg := msg || ' alerts-readable'; EXCEPTION WHEN insufficient_privilege THEN NULL; END;
  INSERT INTO public.shop_profile(owner_id) VALUES (other);
  UPDATE public.shop_profile SET modules = '{"equb":false}', currency = 'USD', date_format = 'dmy' WHERE owner_id = other; GET DIAGNOSTICS n = ROW_COUNT; IF n <> 1 THEN msg := msg || ' owner-save'; END IF;
  BEGIN UPDATE public.shop_profile SET currency = 'XXX' WHERE owner_id = other; msg := msg || ' bad-currency'; EXCEPTION WHEN check_violation THEN NULL; END;
  UPDATE public.shop_profile SET modules = '{}' WHERE owner_id <> other; GET DIAGNOSTICS n = ROW_COUNT; IF n <> 0 THEN msg := msg || ' other-shop'; END IF;
  RESET ROLE;
  IF EXISTS (SELECT 1 FROM public.session_devices WHERE device = 'Stolen name') THEN msg := msg || ' named-other-session'; END IF;
  SELECT count(*) INTO n FROM public.record_history WHERE user_id = other AND record_type = 'settings' AND old_row::text LIKE '%currency%'; IF n < 1 THEN msg := msg || ' not-logged'; END IF;
  SET LOCAL ROLE anon;
  BEGIN PERFORM public.my_devices(); msg := msg || ' anon-sessions'; EXCEPTION WHEN insufficient_privilege THEN NULL; END;
  IF msg <> '' THEN RAISE EXCEPTION 'TEST FAIL:%', msg; END IF;
  RAISE EXCEPTION 'TEST PASSED: own sessions only, alert log private, settings owner-only and logged';
END $$;
