ALTER TABLE public.products ADD COLUMN IF NOT EXISTS barcode text;
CREATE INDEX IF NOT EXISTS products_user_barcode_idx ON public.products (user_id, barcode);