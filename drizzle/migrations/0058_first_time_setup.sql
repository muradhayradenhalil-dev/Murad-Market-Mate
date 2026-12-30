ALTER TABLE public.shop_profile ADD COLUMN business_type_chosen boolean NOT NULL DEFAULT false, ADD COLUMN setup_finished_at timestamptz;
UPDATE public.shop_profile SET business_type_chosen = true, setup_finished_at = now();
-- The app's built-in message name was this shop's own; keep it for this shop now that others use the app.
UPDATE public.shop_profile SET message_shop_name = 'ሙራድ ሾፕ' WHERE store_name = 'Murad Shop' AND message_shop_name IS NULL;
ALTER TABLE public.shop_profile DROP CONSTRAINT shop_profile_business_type_check;
ALTER TABLE public.shop_profile ADD CONSTRAINT shop_profile_business_type_check CHECK (business_type IN ('retail','pharmacy','cafe','restaurant'));

CREATE TABLE public.demo_records (
  record_id uuid PRIMARY KEY,
  user_id uuid NOT NULL,
  table_name text NOT NULL CHECK (table_name IN ('products','customers','sales','debt_payments','expenses')),
  created_at timestamptz NOT NULL DEFAULT now()
);
GRANT SELECT ON public.demo_records TO authenticated;
GRANT ALL ON public.demo_records TO service_role;
ALTER TABLE public.demo_records ENABLE ROW LEVEL SECURITY;
CREATE POLICY "Shop reads its sample list" ON public.demo_records FOR SELECT TO authenticated USING (user_id = (SELECT public.shop_owner_id()));
CREATE INDEX demo_records_user_idx ON public.demo_records(user_id, table_name);

CREATE OR REPLACE FUNCTION public.claim_staff_invite()
 RETURNS text LANGUAGE plpgsql SECURITY DEFINER SET search_path TO 'public'
AS $function$
DECLARE uid uuid := auth.uid();
BEGIN
  IF uid IS NOT NULL
     AND NOT EXISTS (SELECT 1 FROM public.user_roles r WHERE r.user_id = uid)
     AND EXISTS (SELECT 1 FROM auth.users u WHERE u.id = uid AND u.email_confirmed_at IS NOT NULL AND lower(u.email) = lower(auth.email()))
     -- The sign-in provider itself must have verified this address.
     AND EXISTS (SELECT 1 FROM auth.identities i WHERE i.user_id = uid AND lower(i.identity_data->>'email') = lower(auth.email()) AND (i.identity_data->>'email_verified') = 'true')
     -- An account that already runs its own shop is never moved into another shop. Only skipping the guided setup does not make a shop.
     AND NOT EXISTS (SELECT 1 FROM public.shop_profile p WHERE p.owner_id = uid
       AND NOT (p.setup_finished_at IS NOT NULL AND NOT p.business_type_chosen AND coalesce(p.store_name, p.logo_path, p.address, p.phone, p.tin) IS NULL))
     AND NOT EXISTS (SELECT 1 FROM public.shop_members m WHERE m.owner_id = uid)
     AND NOT EXISTS (SELECT 1 FROM public.sales s WHERE s.user_id = uid)
     AND NOT EXISTS (SELECT 1 FROM public.customers c WHERE c.user_id = uid)
     AND NOT EXISTS (SELECT 1 FROM public.money_accounts a WHERE a.user_id = uid)
     AND NOT EXISTS (SELECT 1 FROM public.expenses e WHERE e.user_id = uid)
     AND NOT EXISTS (SELECT 1 FROM public.suppliers s WHERE s.user_id = uid)
     AND NOT EXISTS (SELECT 1 FROM public.products p WHERE p.user_id = uid) THEN
    UPDATE public.shop_members SET member_id = uid
    WHERE id = (SELECT m.id FROM public.shop_members m
                WHERE m.member_id IS NULL AND lower(m.email) = lower(auth.email()) AND m.owner_id <> uid
                ORDER BY m.created_at, m.id LIMIT 1);
  END IF;
  RETURN public.shop_role();
END $function$;

CREATE FUNCTION public.import_products(p_rows jsonb) RETURNS jsonb
LANGUAGE plpgsql SET search_path TO 'public'
AS $function$
DECLARE r jsonb; pid uuid; nm text; code text; u text; price numeric; cost numeric; qty numeric; added int := 0; skipped text[] := '{}';
BEGIN
 IF auth.uid() IS NULL OR NOT shop_can('stock') OR NOT shop_can_write() THEN RAISE EXCEPTION 'Stock access required'; END IF;
 IF p_rows IS NULL OR jsonb_typeof(p_rows) <> 'array' OR jsonb_array_length(p_rows) NOT BETWEEN 1 AND 500 THEN RAISE EXCEPTION 'Import between 1 and 500 products at a time'; END IF;
 PERFORM pg_advisory_xact_lock(hashtextextended(shop_owner_id()::text || 'import_products', 0));
 FOR r IN SELECT * FROM jsonb_array_elements(p_rows) LOOP
  nm := btrim(coalesce(r->>'name', '')); code := nullif(btrim(coalesce(r->>'barcode', '')), ''); u := coalesce(r->>'unit', 'piece');
  price := round((r->>'unit_price')::numeric, 2); cost := round(coalesce((r->>'unit_cost')::numeric, 0), 2); qty := round(coalesce((r->>'quantity')::numeric, 0), 3);
  IF nm = '' OR u NOT IN ('kg','g','piece','liter') OR price IS NULL OR price <= 0 OR cost < 0 OR qty < 0
     OR 'NaN' IN (price::text, cost::text, qty::text) OR 'Infinity' IN (price::text, cost::text, qty::text) THEN
   RAISE EXCEPTION 'Check the name, unit, price and quantity of "%"', left(nm, 60);
  END IF;
  IF EXISTS (SELECT 1 FROM products p WHERE p.user_id = shop_owner_id() AND (lower(btrim(p.name)) = lower(nm) OR (code IS NOT NULL AND p.barcode = code))) THEN
   skipped := array_append(skipped, nm); CONTINUE;
  END IF;
  INSERT INTO products(name, unit, unit_price, unit_cost, barcode) VALUES (nm, u, price, cost, code) RETURNING id INTO pid;
  IF qty > 0 THEN INSERT INTO stock_movements(product_id, kind, quantity, unit_cost, note) VALUES (pid, 'in', qty, cost, 'New product'); END IF;
  added := added + 1;
 END LOOP;
 RETURN jsonb_build_object('added', added, 'skipped', to_jsonb(skipped));
END $function$;

-- Records that go away with the sample data: the samples, plus sales and payments made with a sample product or customer.
CREATE FUNCTION public.demo_data_status() RETURNS jsonb
LANGUAGE sql STABLE SET search_path TO 'public'
AS $function$
 WITH d AS (SELECT record_id, table_name FROM demo_records WHERE user_id = shop_owner_id())
 SELECT jsonb_build_object(
  'loaded', EXISTS (SELECT 1 FROM d),
  'can_load', shop_role() = 'owner' AND NOT EXISTS (SELECT 1 FROM d)
    AND NOT EXISTS (SELECT 1 FROM sales WHERE user_id = shop_owner_id())
    AND NOT EXISTS (SELECT 1 FROM customers WHERE user_id = shop_owner_id())
    AND NOT EXISTS (SELECT 1 FROM expenses WHERE user_id = shop_owner_id()),
  'own_records', CASE WHEN EXISTS (SELECT 1 FROM d) THEN
    (SELECT count(*) FROM sales s WHERE s.user_id = shop_owner_id() AND s.id NOT IN (SELECT record_id FROM d)
      AND (s.customer_id IN (SELECT record_id FROM d) OR EXISTS (SELECT 1 FROM sale_items i WHERE i.sale_id = s.id AND i.product_id IN (SELECT record_id FROM d))))
    + (SELECT count(*) FROM debt_payments p WHERE p.user_id = shop_owner_id() AND p.id NOT IN (SELECT record_id FROM d) AND p.customer_id IN (SELECT record_id FROM d))
    ELSE 0 END)
$function$;

CREATE FUNCTION public.load_demo_data(p_lang text DEFAULT 'en') RETURNS void
LANGUAGE plpgsql SECURITY DEFINER SET search_path TO 'public'
AS $function$
DECLARE
 owner uuid := auth.uid(); biz text; tag text; note_text text; today date := (now() AT TIME ZONE 'Africa/Addis_Ababa')::date;
 x record; pids uuid[] := '{}'; cids uuid[] := '{}'; nid uuid; sid uuid; first_credit uuid; m text; d date; i int; a int; b int; items jsonb; owed numeric;
BEGIN
 IF owner IS NULL OR shop_role() <> 'owner' THEN RAISE EXCEPTION 'Only the shop owner can add sample data'; END IF;
 PERFORM pg_advisory_xact_lock(hashtextextended(owner::text || 'demo_data', 0));
 IF EXISTS (SELECT 1 FROM demo_records WHERE user_id = owner) THEN RAISE EXCEPTION 'Sample data is already added'; END IF;
 IF EXISTS (SELECT 1 FROM sales WHERE user_id = owner) OR EXISTS (SELECT 1 FROM customers WHERE user_id = owner) OR EXISTS (SELECT 1 FROM expenses WHERE user_id = owner) THEN
  RAISE EXCEPTION 'Sample data is only for a new shop without its own records';
 END IF;
 biz := coalesce((SELECT business_type FROM shop_profile WHERE owner_id = owner), 'retail');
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
 ) AS v(biz, ord, en, am, unit, cost, price, qty, low) WHERE v.biz = load_demo_data.biz ORDER BY ord LOOP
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

CREATE FUNCTION public.remove_demo_data() RETURNS void
LANGUAGE plpgsql SECURITY DEFINER SET search_path TO 'public'
AS $function$
DECLARE owner uuid := auth.uid(); seeded uuid[]; prods uuid[]; custs uuid[]; seeded_items uuid[];
BEGIN
 IF owner IS NULL OR shop_role() <> 'owner' THEN RAISE EXCEPTION 'Only the shop owner can remove sample data'; END IF;
 PERFORM pg_advisory_xact_lock(hashtextextended(owner::text || 'demo_data', 0));
 SELECT coalesce(array_agg(record_id), '{}'), coalesce(array_agg(record_id) FILTER (WHERE table_name = 'products'), '{}'), coalesce(array_agg(record_id) FILTER (WHERE table_name = 'customers'), '{}')
  INTO seeded, prods, custs FROM demo_records WHERE user_id = owner;
 SELECT coalesce(array_agg(id), '{}') INTO seeded_items FROM sale_items WHERE user_id = owner AND sale_id = ANY(seeded);
 DELETE FROM debt_payments WHERE user_id = owner AND (id = ANY(seeded) OR customer_id = ANY(custs));
 DELETE FROM sales s WHERE s.user_id = owner AND (s.id = ANY(seeded) OR s.customer_id = ANY(custs) OR EXISTS (SELECT 1 FROM sale_items i WHERE i.sale_id = s.id AND i.product_id = ANY(prods)));
 DELETE FROM expenses WHERE user_id = owner AND id = ANY(seeded);
 DELETE FROM supplier_entries WHERE user_id = owner AND product_id = ANY(prods);
 DELETE FROM personal_loans WHERE user_id = owner AND customer_id = ANY(custs);
 UPDATE customers SET balance_adjustment = 0, balance_adjusted_on = NULL WHERE user_id = owner AND id = ANY(custs);
 DELETE FROM customers WHERE user_id = owner AND id = ANY(custs);
 DELETE FROM products WHERE user_id = owner AND id = ANY(prods);
 -- Only the samples' own log entries go; entries for records the owner made stay in the audit log.
 DELETE FROM record_history WHERE user_id = owner AND (record_id = ANY(seeded) OR record_id = ANY(seeded_items) OR (record_type = 'sale_item' AND (old_row->>'sale_id')::uuid = ANY(seeded)));
 DELETE FROM demo_records WHERE user_id = owner;
END $function$;

REVOKE ALL ON FUNCTION public.import_products(jsonb), public.demo_data_status(), public.load_demo_data(text), public.remove_demo_data() FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.import_products(jsonb), public.demo_data_status(), public.load_demo_data(text), public.remove_demo_data() TO authenticated;