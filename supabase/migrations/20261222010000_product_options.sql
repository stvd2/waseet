ALTER TABLE public.store_products
  ADD COLUMN IF NOT EXISTS colors jsonb NOT NULL DEFAULT '[]'::jsonb,
  ADD COLUMN IF NOT EXISTS designs jsonb NOT NULL DEFAULT '[]'::jsonb;
