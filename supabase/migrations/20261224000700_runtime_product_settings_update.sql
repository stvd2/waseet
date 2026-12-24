-- The merchant runtime may update only fields used by PATCH /product-settings,
-- and only for products assigned to the current merchant.
grant update(price, visible, updated_at, compare_at_price)
  on public.store_products to nasj_store_runtime;

drop policy if exists nasj_runtime_update_owned_products on public.store_products;
create policy nasj_runtime_update_owned_products
  on public.store_products
  for update
  to nasj_store_runtime
  using (exists (
    select 1 from nasj_ops.listings l
    where l.product = store_products.id
      and l.merchant = nullif(current_setting('nasj.vendor', true), '')::uuid
  ))
  with check (exists (
    select 1 from nasj_ops.listings l
    where l.product = store_products.id
      and l.merchant = nullif(current_setting('nasj.vendor', true), '')::uuid
  ));
