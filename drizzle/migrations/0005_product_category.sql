ALTER TABLE public.products ADD COLUMN category text;
CREATE INDEX IF NOT EXISTS products_user_category_idx ON public.products(user_id, category);
CREATE INDEX IF NOT EXISTS sale_items_product_idx ON public.sale_items(product_id);