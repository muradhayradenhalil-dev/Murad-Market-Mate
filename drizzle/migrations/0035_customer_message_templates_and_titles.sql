ALTER TABLE public.customers ADD COLUMN title text CHECK (title IS NULL OR title IN ('ato', 'weyzero'));

ALTER TABLE public.shop_profile
  ADD COLUMN large_balance_threshold numeric NOT NULL DEFAULT 1000 CHECK (large_balance_threshold >= 0),
  ADD COLUMN sms_template text CHECK (sms_template IS NULL OR char_length(sms_template) <= 400),
  ADD COLUMN chat_template text CHECK (chat_template IS NULL OR char_length(chat_template) <= 1500),
  ADD COLUMN message_shop_name text CHECK (message_shop_name IS NULL OR char_length(message_shop_name) <= 60),
  ADD COLUMN statement_payment_details text CHECK (statement_payment_details IS NULL OR char_length(statement_payment_details) <= 600);

UPDATE public.shop_profile p
SET statement_payment_details = d.details
FROM (
  SELECT a.user_id,
         string_agg((CASE a.kind WHEN 'telebirr' THEN 'ቴሌብር' ELSE 'ባንክ' END) || '፦ ' || a.name, E'\n' ORDER BY (a.kind = 'telebirr') DESC, a.name) AS details
  FROM public.money_accounts a
  WHERE a.kind IN ('bank', 'telebirr')
  GROUP BY a.user_id
) d
WHERE d.user_id = p.owner_id;