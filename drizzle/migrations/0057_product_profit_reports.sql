CREATE OR REPLACE FUNCTION public.shop_can(area text)
 RETURNS boolean
 LANGUAGE sql
 STABLE SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
 SELECT CASE WHEN auth.uid() IS NULL THEN false WHEN public.shop_role()='owner' THEN true
 WHEN area='admin' THEN false
 -- Cost and profit are for the owner and, when switched on, managers. No other role can be given them.
 WHEN area='profit' THEN public.shop_role()='manager' AND coalesce((SELECT see_profit FROM shop_role_permissions WHERE owner_id=public.shop_owner_id() AND role=public.shop_role()),false)
 WHEN area='credit' THEN public.shop_role() IN ('manager','cashier','viewer') AND coalesce((SELECT see_credit FROM shop_role_permissions WHERE owner_id=public.shop_owner_id() AND role=public.shop_role()),true)
 -- Employees (cashiers) reach Sales and Credit only: the stock switch never applies to them.
 WHEN area='stock' THEN public.shop_role() NOT IN ('viewer','cashier') AND coalesce((SELECT edit_stock FROM shop_role_permissions WHERE owner_id=public.shop_owner_id() AND role=public.shop_role()), public.shop_role() IN ('manager','stock'))
 ELSE CASE public.shop_role() WHEN 'manager' THEN true WHEN 'viewer' THEN true WHEN 'cashier' THEN area='sales' ELSE false END END
$function$;

-- One row per product (sold or not) for the period, plus one row without a product for sale lines not linked to stock.
-- Cost is the unit cost saved on each sale line, never the product's current cost.
CREATE FUNCTION public.product_profit_totals(p_from date, p_to date)
RETURNS TABLE(product_id uuid, name text, unit text, unit_price numeric, stock numeric, created_on date, first_sold_on date, last_sold_on date, line_count bigint, quantity numeric, revenue numeric, cost numeric, loss numeric)
LANGUAGE sql STABLE SECURITY INVOKER SET search_path TO 'public'
AS $function$
 WITH lines AS (
  SELECT i.product_id AS pid, s.sale_date AS d, coalesce(i.quantity_precise,i.quantity) AS q,
   coalesce(i.line_total_birr, round(coalesce(i.quantity_precise,i.quantity)*i.unit_price,2)) AS r,
   coalesce(i.quantity_precise,i.quantity)*i.unit_cost AS c
  FROM sale_items_read i JOIN sales s ON s.id=i.sale_id
  WHERE (SELECT shop_can('profit'))
 ), agg AS (
  SELECT pid, min(d) AS first_d, max(d) AS last_d,
   count(*) FILTER (WHERE d BETWEEN p_from AND p_to) AS n,
   coalesce(sum(q) FILTER (WHERE d BETWEEN p_from AND p_to),0) AS q,
   coalesce(sum(r) FILTER (WHERE d BETWEEN p_from AND p_to),0) AS r,
   coalesce(sum(c) FILTER (WHERE d BETWEEN p_from AND p_to),0) AS c,
   coalesce(sum(c-r) FILTER (WHERE d BETWEEN p_from AND p_to AND round(c-r,2)>0),0) AS l
  FROM lines GROUP BY pid
 )
 SELECT p.id, p.name, p.unit, p.unit_price, p.stock, ((p.created_at AT TIME ZONE 'UTC') + interval '3 hours')::date,
  a.first_d, a.last_d, coalesce(a.n,0), coalesce(a.q,0), coalesce(a.r,0), coalesce(a.c,0), coalesce(a.l,0)
 FROM products_read p LEFT JOIN agg a ON a.pid=p.id
 WHERE (SELECT shop_can('profit'))
 UNION ALL
 SELECT NULL, NULL, NULL, NULL, NULL, NULL, a.first_d, a.last_d, a.n, a.q, a.r, a.c, a.l FROM agg a WHERE a.pid IS NULL
$function$;

CREATE FUNCTION public.product_daily_sales(p_product uuid, p_from date, p_to date)
RETURNS TABLE(sale_date date, quantity numeric, revenue numeric, cost numeric)
LANGUAGE sql STABLE SECURITY INVOKER SET search_path TO 'public'
AS $function$
 SELECT s.sale_date, sum(coalesce(i.quantity_precise,i.quantity)),
  sum(coalesce(i.line_total_birr, round(coalesce(i.quantity_precise,i.quantity)*i.unit_price,2))),
  sum(coalesce(i.quantity_precise,i.quantity)*i.unit_cost)
 FROM sale_items_read i JOIN sales s ON s.id=i.sale_id
 WHERE i.product_id=p_product AND s.sale_date BETWEEN p_from AND p_to AND (SELECT shop_can('profit'))
 GROUP BY s.sale_date
$function$;

REVOKE ALL ON FUNCTION public.product_profit_totals(date,date) FROM PUBLIC, anon;
REVOKE ALL ON FUNCTION public.product_daily_sales(uuid,date,date) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.product_profit_totals(date,date) TO authenticated;
GRANT EXECUTE ON FUNCTION public.product_daily_sales(uuid,date,date) TO authenticated;