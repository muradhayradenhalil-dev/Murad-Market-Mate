CREATE VIEW public.sale_products WITH (security_invoker = true) AS
SELECT p.*, coalesce(c.n, 0) AS sold_count
FROM public.products_read p
LEFT JOIN (
  SELECT i.product_id, count(*) AS n
  FROM public.sale_items_read i JOIN public.sales s ON s.id = i.sale_id
  WHERE i.product_id IS NOT NULL
    AND s.sale_date > (now() AT TIME ZONE 'Africa/Addis_Ababa')::date - 90
  GROUP BY i.product_id
) c ON c.product_id = p.id;
REVOKE ALL ON public.sale_products FROM PUBLIC, anon, authenticated;
GRANT SELECT ON public.sale_products TO authenticated;
GRANT SELECT ON public.sale_products TO service_role;