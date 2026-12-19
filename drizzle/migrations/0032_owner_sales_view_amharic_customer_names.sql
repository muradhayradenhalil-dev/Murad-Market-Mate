ALTER TABLE public.sale_items ADD COLUMN IF NOT EXISTS item_name_am text;
CREATE OR REPLACE VIEW public.owner_sales_lines WITH (security_invoker = true) AS
SELECT s.id AS sale_id, i.id AS item_id, s.user_id, s.sale_date, s.created_at AS recorded_at,
s.customer_id, c.name AS customer_name, i.item_name, i.item_name_am,
COALESCE(i.quantity_precise,i.quantity) AS quantity, i.unit, i.unit_price, i.unit_cost,
COALESCE(i.line_total_birr,round(COALESCE(i.quantity_precise,i.quantity)*i.unit_price,2)) AS selling_total,
round(COALESCE(i.quantity_precise,i.quantity)*i.unit_cost,2) AS cost_total,
COALESCE(i.line_total_birr,round(COALESCE(i.quantity_precise,i.quantity)*i.unit_price,2))-round(COALESCE(i.quantity_precise,i.quantity)*i.unit_cost,2) AS profit,
s.payment_method,s.recorded_by,s.recorded_by_name
FROM public.sales s JOIN public.sale_items i ON i.sale_id=s.id AND i.user_id=s.user_id
LEFT JOIN public.customers c ON c.id=s.customer_id AND c.user_id=s.user_id
WHERE s.user_id=(select auth.uid()) AND (select public.shop_role())='owner';
GRANT SELECT ON public.owner_sales_lines TO authenticated,service_role;
REVOKE ALL ON public.owner_sales_lines FROM anon;
COMMENT ON VIEW public.owner_sales_lines IS 'Owner-only projection of existing sales and sale_items; never a second stored sales ledger.';