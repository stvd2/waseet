alter table public.merchant_products
  add column if not exists price numeric(10, 2);

comment on column public.merchant_products.price is 'Merchant-specific override price; null falls back to store_products.price';
