DO $m$ DECLARE d text; BEGIN
 SELECT pg_get_functiondef('public.save_sale(uuid,uuid,date,text,uuid,text,jsonb,uuid)'::regprocedure) INTO d;
 IF position('price:=round((item' IN d)=0 THEN RAISE EXCEPTION 'Expected sale validation missing'; END IF;
 d:=replace(d,'price:=round((item', 'IF (item->>''unit_price'')::numeric<0 OR coalesce((item->>''unit_cost'')::numeric,0)<0 OR coalesce(nullif(item->>''line_total_birr'','''')::numeric,0)<0 THEN RAISE EXCEPTION ''Enter a nonnegative price and amount''; END IF;
  price:=round((item'); EXECUTE d;
 SELECT pg_get_functiondef('public.update_credit_debt_item(uuid,text,numeric)'::regprocedure) INTO d;
 d:=replace(d,'price:=round(p_unit_price,2);','IF p_unit_price::text IN (''NaN'',''Infinity'',''-Infinity'') THEN RAISE EXCEPTION ''Enter a valid price''; END IF;
 price:=round(p_unit_price,2);'); EXECUTE d;
END $m$;