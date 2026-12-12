ALTER TABLE public.sales ADD COLUMN recorded_by uuid, ADD COLUMN recorded_by_name text;
CREATE OR REPLACE FUNCTION public.stamp_sale_recorder() RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
BEGIN
  NEW.recorded_by := auth.uid();
  IF NEW.recorded_by IS NOT NULL AND NEW.recorded_by <> NEW.user_id THEN
    SELECT COALESCE(NULLIF(display_name,''), email) INTO NEW.recorded_by_name FROM shop_members WHERE member_id = NEW.recorded_by LIMIT 1;
  ELSE
    NEW.recorded_by_name := NULL;
  END IF;
  RETURN NEW;
END $$;
REVOKE EXECUTE ON FUNCTION public.stamp_sale_recorder() FROM public, anon, authenticated;
CREATE TRIGGER sales_stamp_recorder BEFORE INSERT ON public.sales FOR EACH ROW EXECUTE FUNCTION public.stamp_sale_recorder();