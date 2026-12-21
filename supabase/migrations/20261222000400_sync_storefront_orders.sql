-- Link the merchant workspace order to the real storefront order.
-- Nullable keeps manually-created merchant orders compatible.
alter table public.merchant_orders
  add column if not exists source_order_id bigint;

create unique index if not exists merchant_orders_source_order_unique
  on public.merchant_orders(source_order_id)
  where source_order_id is not null;
