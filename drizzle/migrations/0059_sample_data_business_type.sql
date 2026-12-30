CREATE OR REPLACE FUNCTION public.load_demo_data(p_lang text DEFAULT 'en') RETURNS void
LANGUAGE plpgsql SECURITY DEFINER SET search_path TO 'public'
AS $function$
DECLARE
 owner uuid := auth.uid(); shop_kind text; tag text; note_text text; today date := (now() AT TIME ZONE 'Africa/Addis_Ababa')::date;
 x record; pids uuid[] := '{}'; cids uuid[] := '{}'; nid uuid; sid uuid; first_credit uuid; m text; d date; i int; a int; b int; items jsonb; owed numeric;
BEGIN
 IF owner IS NULL OR shop_role() <> 'owner' THEN RAISE EXCEPTION 'Only the shop owner can add sample data'; END IF;
 PERFORM pg_advisory_xact_lock(hashtextextended(owner::text || 'demo_data', 0));
 IF EXISTS (SELECT 1 FROM demo_records WHERE user_id = owner) THEN RAISE EXCEPTION 'Sample data is already added'; END IF;
 IF EXISTS (SELECT 1 FROM sales WHERE user_id = owner) OR EXISTS (SELECT 1 FROM customers WHERE user_id = owner) OR EXISTS (SELECT 1 FROM expenses WHERE user_id = owner) THEN
  RAISE EXCEPTION 'Sample data is only for a new shop without its own records';
 END IF;
 shop_kind := coalesce((SELECT business_type FROM shop_profile WHERE owner_id = owner), 'retail');
 tag := CASE WHEN p_lang = 'am' THEN ' (ናሙና)' ELSE ' (sample)' END;
 note_text := CASE WHEN p_lang = 'am' THEN 'የናሙና መረጃ' ELSE 'Sample data' END;
 FOR x IN SELECT * FROM (VALUES
  ('retail',1,'Sugar','ስኳር','kg',95,110,60,10),('retail',2,'Cooking oil','የምግብ ዘይት','liter',210,240,40,10),('retail',3,'Bar soap','የገላ ሳሙና','piece',28,35,80,15),
  ('retail',4,'Pasta','ፓስታ','piece',48,60,50,10),('retail',5,'Bottled water','የታሸገ ውሃ','piece',14,20,100,20),('retail',6,'Tea leaves','የሻይ ቅጠል','piece',32,40,12,15),
  ('pharmacy',1,'Face mask','የፊት ጭንብል','piece',5,10,200,30),('pharmacy',2,'Hand sanitizer','የእጅ ሳኒታይዘር','piece',60,85,40,10),('pharmacy',3,'Bandage roll','ፋሻ','piece',25,40,60,10),
  ('pharmacy',4,'Cotton wool','ጥጥ','piece',35,50,45,10),('pharmacy',5,'Baby diapers pack','የሕፃን ዳይፐር','piece',320,380,30,5),('pharmacy',6,'Thermometer','ቴርሞሜትር','piece',150,220,8,10),
  ('cafe',1,'Macchiato','ማኪያቶ','piece',18,40,150,20),('cafe',2,'Tea','ሻይ','piece',6,15,200,20),('cafe',3,'Croissant','ክሮሳንት','piece',25,45,60,10),
  ('cafe',4,'Slice of cake','ኬክ','piece',45,80,50,10),('cafe',5,'Orange juice','የብርቱካን ጁስ','piece',40,75,40,10),('cafe',6,'Bottled water','የታሸገ ውሃ','piece',14,25,12,20),
  ('restaurant',1,'Shiro','ሽሮ','piece',70,130,60,10),('restaurant',2,'Tibs','ጥብስ','piece',220,350,50,10),('restaurant',3,'Fasting platter','የጾም በያይነቱ','piece',90,170,60,10),
  ('restaurant',4,'Fresh juice','ጁስ','piece',40,80,50,10),('restaurant',5,'Soft drink','ለስላሳ መጠጥ','piece',22,40,120,20),('restaurant',6,'Bottled water','የታሸገ ውሃ','piece',14,30,12,20)
 ) AS v(biz, ord, en, am, unit, cost, price, qty, low) WHERE v.biz = shop_kind ORDER BY ord LOOP
  INSERT INTO products(user_id, name, unit, unit_cost, unit_price, low_stock_alert, created_at)
   VALUES (owner, CASE WHEN p_lang = 'am' THEN x.am ELSE x.en END || tag, x.unit, x.cost, x.price, x.low, now() - interval '14 days') RETURNING id INTO nid;
  INSERT INTO stock_movements(user_id, product_id, kind, quantity, unit_cost, note, moved_on) VALUES (owner, nid, 'in', x.qty, x.cost, note_text, today - 14);
  pids := pids || nid;
  INSERT INTO demo_records(record_id, user_id, table_name) VALUES (nid, owner, 'products');
 END LOOP;
 FOR x IN SELECT * FROM (VALUES (1,'Abebe','አበበ'),(2,'Tigist','ትዕግስት'),(3,'Hassan','ሐሰን')) AS v(ord, en, am) ORDER BY ord LOOP
  INSERT INTO customers(user_id, name, note) VALUES (owner, CASE WHEN p_lang = 'am' THEN x.am ELSE x.en END || tag, note_text) RETURNING id INTO nid;
  cids := cids || nid;
  INSERT INTO demo_records(record_id, user_id, table_name) VALUES (nid, owner, 'customers');
 END LOOP;
 -- Fourteen ordinary sales over thirteen days, through the same save function as every other sale.
 FOR i IN 0..13 LOOP
  d := today - greatest(12 - i, 0); m := (ARRAY['cash','telebirr','cash','credit','bank'])[1 + i % 5];
  a := 1 + i % 6; b := 1 + (i + 2) % 6;
  SELECT jsonb_agg(jsonb_build_object('item_name', p.name, 'product_id', p.id, 'unit', p.unit, 'quantity', CASE WHEN p.id = pids[a] THEN 1 + i % 3 ELSE 1 END, 'unit_price', p.unit_price, 'unit_cost', p.unit_cost))
   INTO items FROM products p WHERE p.id IN (pids[a], pids[b]);
  sid := save_sale(NULL, gen_random_uuid(), d, m, CASE WHEN m = 'credit' THEN cids[1 + i / 5] END, note_text, items, NULL);
  IF m = 'credit' AND first_credit IS NULL THEN first_credit := sid; END IF;
  INSERT INTO demo_records(record_id, user_id, table_name) VALUES (sid, owner, 'sales');
 END LOOP;
 SELECT round(sum(line_total_birr) / 2, 2) INTO owed FROM sale_items WHERE sale_id = first_credit;
 INSERT INTO debt_payments(user_id, customer_id, amount, method, paid_on, note) VALUES (owner, cids[1], owed, 'cash', today - 1, note_text) RETURNING id INTO nid;
 INSERT INTO demo_records(record_id, user_id, table_name) VALUES (nid, owner, 'debt_payments');
 FOR i IN 1..2 LOOP
  INSERT INTO expenses(user_id, expense_date, category, description, amount, method) VALUES (owner, today - i * 3, (ARRAY['transport','other'])[i], note_text, (ARRAY[120, 80])[i], 'cash') RETURNING id INTO nid;
  INSERT INTO demo_records(record_id, user_id, table_name) VALUES (nid, owner, 'expenses');
 END LOOP;
END $function$;

