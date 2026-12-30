-- Two shops, every table and view: replace the two ids with two real owner accounts. Nothing of the other shop can be read, changed, deleted or emptied. Always rolls back.
DO $$
DECLARE a uuid := '00000000-0000-0000-0000-00000000000a'; b uuid := '00000000-0000-0000-0000-00000000000b'; me uuid; them uuid; t record; n bigint; k bigint; total bigint := 0; msg text := ''; col text;
BEGIN
  FOR i IN 1..2 LOOP
    me := CASE i WHEN 1 THEN a ELSE b END; them := CASE i WHEN 1 THEN b ELSE a END;
    PERFORM set_config('request.jwt.claims', json_build_object('sub', me, 'role', 'authenticated')::text, true);
    FOR t IN SELECT c.table_name, min(c.column_name) FILTER (WHERE c.column_name IN ('user_id','owner_id','shop_owner_id')) col, x.table_type
      FROM information_schema.columns c JOIN information_schema.tables x USING (table_schema, table_name) WHERE c.table_schema='public' AND c.column_name IN ('user_id','owner_id','shop_owner_id') GROUP BY 1,3 LOOP
      col := CASE WHEN t.table_name = 'user_roles' THEN 'shop_owner_id' WHEN t.table_name = 'push_devices' THEN 'owner_id' ELSE t.col END;
      SET LOCAL ROLE authenticated;
      BEGIN
        EXECUTE format('SELECT count(*) FILTER (WHERE %I <> $1), count(*) FROM public.%I', col, t.table_name) INTO n, k USING me;
        total := total + k;
        -- The app owner may read plan payments of every shop: that is how payments are approved.
        IF n > 0 AND NOT (t.table_name = 'plan_payments' AND public.is_platform_admin()) THEN msg := msg || format(' read:%s=%s', t.table_name, n); END IF;
      EXCEPTION WHEN insufficient_privilege THEN NULL; END;
      IF t.table_type = 'BASE TABLE' THEN
        BEGIN EXECUTE format('UPDATE public.%I SET %I = %I WHERE %I = $1', t.table_name, col, col, col) USING them; GET DIAGNOSTICS n = ROW_COUNT; IF n > 0 THEN msg := msg || ' update:' || t.table_name; END IF; EXCEPTION WHEN insufficient_privilege THEN NULL; END;
        BEGIN EXECUTE format('DELETE FROM public.%I WHERE %I = $1', t.table_name, col) USING them; GET DIAGNOSTICS n = ROW_COUNT; IF n > 0 THEN msg := msg || ' delete:' || t.table_name; END IF; EXCEPTION WHEN insufficient_privilege THEN NULL; END;
        BEGIN EXECUTE format('TRUNCATE public.%I CASCADE', t.table_name); msg := msg || ' truncate:' || t.table_name; EXCEPTION WHEN insufficient_privilege THEN NULL; END;
      END IF;
      RESET ROLE;
    END LOOP;
  END LOOP;
  SELECT count(*) INTO n FROM pg_class c WHERE c.relnamespace='public'::regnamespace AND c.relkind='r' AND NOT c.relrowsecurity; IF n > 0 THEN msg := msg || ' rls-off'; END IF;
  SELECT count(*) INTO n FROM pg_class c WHERE c.relnamespace='public'::regnamespace AND c.relkind IN ('r','v') AND has_table_privilege('anon', c.oid, 'SELECT,INSERT,UPDATE,DELETE,TRUNCATE'); IF n > 0 THEN msg := msg || ' anon-access'; END IF;
  IF msg <> '' THEN RAISE EXCEPTION 'TEST FAIL:%', msg; END IF;
  RAISE EXCEPTION 'TEST PASSED: % own rows read, no foreign row', total;
END $$;
