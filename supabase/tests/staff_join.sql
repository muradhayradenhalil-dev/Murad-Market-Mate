-- An invited, verified account joins the shop (also after skipping the setup); an account with its own shop is never moved. Always rolls back.
-- Uses the newest staff account whose sign-in provider verified its email; needs at least one.
DO $$
DECLARE uid uuid; em text; owner uuid := gen_random_uuid(); r text; msg text := '';
BEGIN
 SELECT u.id, u.email INTO uid, em FROM auth.users u JOIN public.user_roles x ON x.user_id = u.id JOIN auth.identities i ON i.user_id = u.id
  WHERE i.identity_data->>'email_verified' = 'true' ORDER BY u.created_at DESC LIMIT 1;
 IF uid IS NULL THEN RAISE EXCEPTION 'TEST SKIPPED: no verified staff account'; END IF;
 DELETE FROM public.shop_members WHERE member_id = uid;
 PERFORM set_config('request.jwt.claims', json_build_object('sub', uid, 'email', em, 'role', 'authenticated')::text, true);
 INSERT INTO public.shop_profile(owner_id, setup_finished_at) VALUES (uid, now());
 INSERT INTO public.shop_members(owner_id, email, role) VALUES (owner, em, 'cashier');
 SET LOCAL ROLE authenticated;
 r := public.claim_staff_invite(); IF r <> 'cashier' OR public.shop_owner_id() <> owner THEN msg := msg || ' not-joined:' || r; END IF;
 RESET ROLE; DELETE FROM public.shop_members WHERE owner_id = owner;
 UPDATE public.shop_profile SET store_name = 'Own shop' WHERE owner_id = uid;
 INSERT INTO public.shop_members(owner_id, email, role) VALUES (owner, em, 'cashier'); SET LOCAL ROLE authenticated;
 r := public.claim_staff_invite(); IF r <> 'owner' THEN msg := msg || ' own-shop-moved:' || r; END IF;
 IF msg <> '' THEN RAISE EXCEPTION 'TEST FAIL:%', msg; END IF;
 RAISE EXCEPTION 'TEST PASSED: invited account joins; own shop is never moved';
END $$;
