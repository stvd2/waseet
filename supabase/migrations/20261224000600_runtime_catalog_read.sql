-- Runtime read access required by order synchronization and catalog lookups.
-- Restrict runtime catalog reads to products owned by the current merchant.
grant select(checkout_status) on public.nasj_orders to nasj_store_runtime;

grant select on public.store_products to nasj_store_runtime;
grant select on public.store_categories to nasj_store_runtime;

alter table public.store_products enable row level security;
alter table public.store_categories enable row level security;

drop policy if exists nasj_runtime_visible_products on public.store_products;
create policy nasj_runtime_visible_products
  on public.store_products
  for select
  to nasj_store_runtime
  using (exists (
    select 1 from nasj_ops.listings l
    where l.product = store_products.id
      and l.merchant = nullif(current_setting('nasj.vendor', true), '')::uuid
  ));

drop policy if exists nasj_runtime_visible_categories on public.store_categories;
create policy nasj_runtime_visible_categories
  on public.store_categories
  for select
  to nasj_store_runtime
  using (exists (
    select 1
    from public.store_products p
    join nasj_ops.listings l on l.product = p.id
    where p.category_id = store_categories.id
      and l.merchant = nullif(current_setting('nasj.vendor', true), '')::uuid
  ));
