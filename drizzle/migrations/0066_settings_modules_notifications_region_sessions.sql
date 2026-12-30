ALTER TABLE public.shop_profile
  ADD COLUMN modules jsonb NOT NULL DEFAULT '{}' CHECK (jsonb_typeof(modules) = 'object'),
  ADD COLUMN notifications jsonb NOT NULL DEFAULT '{}' CHECK (jsonb_typeof(notifications) = 'object'),
  ADD COLUMN currency text NOT NULL DEFAULT 'ETB' CHECK (currency IN ('ETB','USD','EUR','KES','SAR','AED')),
  ADD COLUMN date_format text NOT NULL DEFAULT 'text' CHECK (date_format IN ('text','dmy','ymd','ethiopian'));

DROP TRIGGER shop_profile_audit ON public.shop_profile;
CREATE TRIGGER shop_profile_audit AFTER UPDATE ON public.shop_profile FOR EACH ROW EXECUTE FUNCTION public.log_managed_change('settings', 'store_name,phone,address,tin,business_type,receipt_header,receipt_footer,payment_methods,statement_payment_details,default_credit_limit,large_balance_threshold,message_shop_name,sms_template,chat_template,whatsapp_template,backup_frequency,modules,notifications,currency,date_format');

-- One alert per event: the server claims the row before sending. Service role only, so no policies.
CREATE TABLE public.sent_alerts (
  kind text NOT NULL,
  record_id uuid NOT NULL,
  user_id uuid NOT NULL,
  created_at timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (kind, record_id)
);
REVOKE ALL ON public.sent_alerts FROM PUBLIC, anon, authenticated;
GRANT ALL ON public.sent_alerts TO service_role;
ALTER TABLE public.sent_alerts ENABLE ROW LEVEL SECURITY;

CREATE FUNCTION public.my_sessions() RETURNS TABLE(id uuid, signed_in_at timestamptz, last_used_at timestamptz, user_agent text, is_current boolean)
LANGUAGE sql STABLE SECURITY DEFINER SET search_path TO '' AS $$
  SELECT s.id, s.created_at, greatest(s.created_at, s.updated_at, s.refreshed_at AT TIME ZONE 'UTC'), s.user_agent, s.id::text = coalesce(auth.jwt()->>'session_id', '')
  FROM auth.sessions s
  WHERE s.user_id = auth.uid() AND (s.not_after IS NULL OR s.not_after > now())
  ORDER BY 5 DESC, 3 DESC LIMIT 50
$$;
REVOKE ALL ON FUNCTION public.my_sessions() FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.my_sessions() TO authenticated;