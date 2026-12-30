ALTER TABLE public.expenses ADD COLUMN proof_path text;
ALTER TABLE public.expenses ADD CONSTRAINT expenses_proof_path_own CHECK (proof_path IS NULL OR proof_path LIKE user_id::text || '/expenses/' || id::text || '/%');
ALTER POLICY "Shop reads payment proofs" ON storage.objects USING (
  bucket_id = 'payment-proofs' AND (storage.foldername(name))[1] = (SELECT public.shop_owner_id())::text
  AND CASE WHEN (storage.foldername(name))[2] = 'expenses' THEN (SELECT public.shop_can('money')) ELSE (SELECT public.shop_can('credit')) END);
ALTER POLICY "Shop adds payment proofs" ON storage.objects WITH CHECK (
  bucket_id = 'payment-proofs' AND (storage.foldername(name))[1] = (SELECT public.shop_owner_id())::text
  AND CASE WHEN (storage.foldername(name))[2] = 'expenses' THEN (SELECT public.shop_can('money')) AND (SELECT public.shop_can_write()) ELSE (SELECT public.shop_can('credit')) END);