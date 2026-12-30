ALTER TABLE public.money_accounts ADD COLUMN show_on_statement boolean NOT NULL DEFAULT true;
COMMENT ON COLUMN public.shop_profile.statement_payment_details IS 'DEPRECATED: replaced by money_accounts.show_on_statement, read through statement_accounts()';

DROP TRIGGER money_accounts_audit ON public.money_accounts;
CREATE TRIGGER money_accounts_audit AFTER INSERT OR UPDATE OR DELETE ON public.money_accounts FOR EACH ROW EXECUTE FUNCTION public.log_managed_change('account', 'name,nickname,kind,opening_balance,show_on_statement');

-- Staff who send statements may not open the Money page, so this returns only what a customer may read.
CREATE FUNCTION public.statement_accounts() RETURNS TABLE(kind text, nickname text, number text)
LANGUAGE sql STABLE SECURITY DEFINER SET search_path TO '' AS $$
  SELECT a.kind, a.nickname, a.name FROM public.money_accounts a
  WHERE a.user_id = (SELECT public.shop_owner_id()) AND (SELECT public.shop_can('credit'))
    AND a.show_on_statement AND a.kind IN ('bank', 'telebirr')
  ORDER BY a.created_at, a.id
$$;
REVOKE ALL ON FUNCTION public.statement_accounts() FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.statement_accounts() TO authenticated;

ALTER TABLE public.shop_profile DROP CONSTRAINT shop_profile_business_type_check;
ALTER TABLE public.shop_profile ADD CONSTRAINT shop_profile_business_type_check CHECK (business_type IN ('retail','pharmacy','cafe','restaurant','other'));

DO $$
DECLARE def text := pg_get_functiondef('public.load_demo_data(text)'::regprocedure); line text := 'shop_kind := coalesce((SELECT business_type FROM shop_profile WHERE owner_id = owner), ''retail'');';
BEGIN
  IF position(line IN def) = 0 THEN RAISE EXCEPTION 'load_demo_data has changed'; END IF;
  EXECUTE replace(def, line, 'shop_kind := coalesce((SELECT nullif(business_type, ''other'') FROM shop_profile WHERE owner_id = owner), ''retail'');');
END $$;