CREATE OR REPLACE FUNCTION public.shop_can(area text)
 RETURNS boolean
 LANGUAGE sql
 STABLE SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
 SELECT CASE WHEN auth.uid() IS NULL THEN false WHEN public.shop_role()='owner' THEN true
 WHEN area='admin' THEN false
 WHEN area='profit' THEN coalesce((SELECT see_profit FROM shop_role_permissions WHERE owner_id=public.shop_owner_id() AND role=public.shop_role()),false)
 WHEN area='credit' THEN public.shop_role() IN ('manager','cashier','viewer') AND coalesce((SELECT see_credit FROM shop_role_permissions WHERE owner_id=public.shop_owner_id() AND role=public.shop_role()),true)
 -- Employees (cashiers) reach Sales and Credit only: the stock switch never applies to them.
 WHEN area='stock' THEN public.shop_role() NOT IN ('viewer','cashier') AND coalesce((SELECT edit_stock FROM shop_role_permissions WHERE owner_id=public.shop_owner_id() AND role=public.shop_role()), public.shop_role() IN ('manager','stock'))
 ELSE CASE public.shop_role() WHEN 'manager' THEN true WHEN 'viewer' THEN true WHEN 'cashier' THEN area='sales' ELSE false END END
$function$;