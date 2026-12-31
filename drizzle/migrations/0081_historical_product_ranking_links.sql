CREATE TABLE public.product_ranking_links (id uuid PRIMARY KEY DEFAULT gen_random_uuid(), user_id uuid NOT NULL DEFAULT public.shop_owner_id(), sale_item_id uuid NOT NULL UNIQUE REFERENCES public.sale_items(id) ON DELETE CASCADE, product_id uuid NOT NULL REFERENCES public.products(id) ON DELETE CASCADE, created_at timestamptz NOT NULL DEFAULT now());
CREATE INDEX product_ranking_links_owner ON public.product_ranking_links(user_id);
CREATE INDEX product_ranking_links_product ON public.product_ranking_links(product_id);
GRANT SELECT,INSERT ON public.product_ranking_links TO authenticated;
GRANT ALL ON public.product_ranking_links TO service_role;
ALTER TABLE public.product_ranking_links ENABLE ROW LEVEL SECURITY;
CREATE POLICY "Profit readers see own historical links" ON public.product_ranking_links FOR SELECT TO authenticated USING (user_id=(SELECT public.shop_owner_id()) AND (SELECT public.shop_can('profit')));
CREATE POLICY "Owner confirms own historical links" ON public.product_ranking_links FOR INSERT TO authenticated WITH CHECK (user_id=(SELECT auth.uid()) AND user_id=(SELECT public.shop_owner_id()) AND EXISTS (SELECT 1 FROM public.sale_items i WHERE i.id=sale_item_id AND i.user_id=auth.uid() AND i.product_id IS NULL) AND EXISTS (SELECT 1 FROM public.products_read p WHERE p.id=product_id AND p.user_id=auth.uid()));
CREATE TRIGGER audit_product_ranking_links AFTER INSERT ON public.product_ranking_links FOR EACH ROW EXECUTE FUNCTION public.log_managed_change('sale_item','sale_item_id,product_id');
COMMENT ON TABLE public.product_ranking_links IS 'Owner-confirmed historical reporting attribution only: never changes sale money, stock movements or customer balances.';
CREATE OR REPLACE FUNCTION public.product_profit_totals(p_from date,p_to date)
RETURNS TABLE(product_id uuid,name text,unit text,unit_price numeric,stock numeric,created_on date,first_sold_on date,last_sold_on date,line_count bigint,quantity numeric,revenue numeric,cost numeric,loss numeric)
LANGUAGE sql STABLE SET search_path TO public AS $$
WITH lines AS (
 SELECT coalesce(i.product_id,l.product_id) AS pid,s.sale_date AS d,coalesce(i.quantity_precise,i.quantity) AS q,coalesce(i.line_total_birr,round(coalesce(i.quantity_precise,i.quantity)*i.unit_price,2)) AS r,coalesce(i.quantity_precise,i.quantity)*i.unit_cost AS c
 FROM sale_items_read i JOIN sales s ON s.id=i.sale_id LEFT JOIN product_ranking_links l ON l.sale_item_id=i.id WHERE (SELECT shop_can('profit'))
), agg AS (
 SELECT pid,min(d) AS first_d,max(d) AS last_d,count(*) FILTER (WHERE d BETWEEN p_from AND p_to) AS n,coalesce(sum(q) FILTER (WHERE d BETWEEN p_from AND p_to),0) AS q,coalesce(sum(r) FILTER (WHERE d BETWEEN p_from AND p_to),0) AS r,coalesce(sum(c) FILTER (WHERE d BETWEEN p_from AND p_to),0) AS c,coalesce(sum(c-r) FILTER (WHERE d BETWEEN p_from AND p_to AND round(c-r,2)>0),0) AS l FROM lines GROUP BY pid
)
SELECT p.id,p.name,p.unit,p.unit_price,p.stock,((p.created_at AT TIME ZONE 'UTC')+interval '3 hours')::date,a.first_d,a.last_d,coalesce(a.n,0),coalesce(a.q,0),coalesce(a.r,0),coalesce(a.c,0),coalesce(a.l,0) FROM products_read p LEFT JOIN agg a ON a.pid=p.id WHERE (SELECT shop_can('profit'))
UNION ALL SELECT NULL,NULL,NULL,NULL,NULL,NULL,a.first_d,a.last_d,a.n,a.q,a.r,a.c,a.l FROM agg a WHERE a.pid IS NULL $$;
CREATE OR REPLACE FUNCTION public.product_daily_sales(p_product uuid,p_from date,p_to date)
RETURNS TABLE(sale_date date,quantity numeric,revenue numeric,cost numeric)
LANGUAGE sql STABLE SET search_path TO public AS $$
SELECT s.sale_date,sum(coalesce(i.quantity_precise,i.quantity)),sum(coalesce(i.line_total_birr,round(coalesce(i.quantity_precise,i.quantity)*i.unit_price,2))),sum(coalesce(i.quantity_precise,i.quantity)*i.unit_cost)
FROM sale_items_read i JOIN sales s ON s.id=i.sale_id LEFT JOIN product_ranking_links l ON l.sale_item_id=i.id
WHERE coalesce(i.product_id,l.product_id)=p_product AND s.sale_date BETWEEN p_from AND p_to AND (SELECT shop_can('profit')) GROUP BY s.sale_date $$;
CREATE FUNCTION public.unlinked_product_sales(p_from date,p_to date,p_offset integer DEFAULT 0)
RETURNS TABLE(id uuid,item_name text,sale_date date,revenue numeric,cost numeric,total_count bigint)
LANGUAGE sql STABLE SET search_path TO public AS $$
SELECT i.id,i.item_name,s.sale_date,coalesce(i.line_total_birr,round(coalesce(i.quantity_precise,i.quantity)*i.unit_price,2)),coalesce(i.quantity_precise,i.quantity)*i.unit_cost,count(*) OVER ()
FROM sale_items_read i JOIN sales s ON s.id=i.sale_id
WHERE i.product_id IS NULL AND s.sale_date BETWEEN p_from AND p_to AND auth.uid()=shop_owner_id() AND NOT EXISTS(SELECT 1 FROM product_ranking_links l WHERE l.sale_item_id=i.id)
ORDER BY s.sale_date,i.id LIMIT 25 OFFSET greatest(0,p_offset) $$;
REVOKE ALL ON FUNCTION public.unlinked_product_sales(date,date,integer) FROM PUBLIC,anon;
GRANT EXECUTE ON FUNCTION public.unlinked_product_sales(date,date,integer) TO authenticated,service_role;