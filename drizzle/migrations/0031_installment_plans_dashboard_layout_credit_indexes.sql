ALTER TABLE public.customers
  ADD COLUMN installment_amount numeric CHECK (installment_amount IS NULL OR installment_amount > 0),
  ADD COLUMN installment_frequency text CHECK (installment_frequency IS NULL OR installment_frequency IN ('weekly','biweekly','monthly')),
  ADD COLUMN installment_start date;

ALTER TABLE public.shop_profile
  ADD COLUMN dashboard_hidden text[] NOT NULL DEFAULT '{}';

CREATE INDEX IF NOT EXISTS sales_credit_customer_idx ON public.sales (user_id, customer_id, sale_date) WHERE payment_method = 'credit';
CREATE INDEX IF NOT EXISTS debt_payments_customer_date_idx ON public.debt_payments (customer_id, paid_on);