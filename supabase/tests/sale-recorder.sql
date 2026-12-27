-- Isolated authenticated owner/staff test; final exception rolls everything back.
DO $$
DECLARE owner uuid := gen_random_uuid(); staff uuid := gen_random_uuid(); sid uuid; recorder uuid; recorder_name text;
BEGIN
  PERFORM set_config('request.jwt.claims', json_build_object('sub', owner, 'role', 'authenticated')::text, true);
  PERFORM set_config('request.jwt.claim.sub', owner::text, true);
  SET LOCAL ROLE authenticated;
  INSERT INTO shop_members(owner_id,member_id,email,display_name,role)
  VALUES(owner,staff,staff::text||'@example.com','Recorder test cashier','cashier');
  RESET ROLE; UPDATE shop_members m SET member_id=staff WHERE m.owner_id=owner; SET LOCAL ROLE authenticated;
  sid := create_sale(current_date,'cash',null,null,'[{"item_name":"Test","quantity":1,"unit_price":100,"unit_cost":50}]'::jsonb);
  SELECT recorded_by, recorded_by_name INTO recorder, recorder_name FROM sales WHERE id=sid;
  IF recorder IS DISTINCT FROM owner OR recorder_name IS NOT NULL THEN RAISE EXCEPTION 'FAIL: owner recorder'; END IF;
  PERFORM set_config('request.jwt.claims', json_build_object('sub', staff, 'role', 'authenticated')::text, true);
  PERFORM set_config('request.jwt.claim.sub', staff::text, true);
  sid := create_sale(current_date,'cash',null,null,'[{"item_name":"Test","quantity":1,"unit_price":100,"unit_cost":50}]'::jsonb);
  SELECT recorded_by, recorded_by_name INTO recorder, recorder_name FROM sales WHERE id=sid;
  IF recorder IS DISTINCT FROM staff OR recorder_name IS DISTINCT FROM 'Recorder test cashier' THEN RAISE EXCEPTION 'FAIL: staff recorder'; END IF;
  RAISE EXCEPTION 'TEST PASSED';
END $$;
