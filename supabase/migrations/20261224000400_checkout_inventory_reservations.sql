-- Inventory reservations for demo checkout.
-- This migration supersedes the previous checkout functions without editing them.
-- Reservation TTL is read from the DB setting nasj.checkout_reservation_minutes;
-- the safe default is 30 minutes.
create table if not exists public.nasj_inventory_reservations (
  id bigint generated always as identity primary key,
  request_id uuid not null,
  owner_id uuid not null,
  order_id bigint references public.nasj_orders(id) on delete cascade,
  variant_id bigint not null references public.inventory_variants(id) on delete restrict,
  qty integer not null check (qty > 0),
  status text not null default 'reserved' check (status in ('reserved','confirmed','released','expired')),
  expires_at timestamptz not null,
  confirmed_at timestamptz,
  released_at timestamptz,
  created_at timestamptz not null default now(),
  unique (request_id, variant_id)
);
alter table public.nasj_orders
  add column if not exists checkout_status text
  check (checkout_status in ('reserved','confirmed','payment_failed','expired'));
update public.nasj_orders set checkout_status='confirmed' where checkout_status is null;
alter table public.nasj_orders alter column checkout_status set default 'reserved';
alter table public.nasj_orders alter column checkout_status set not null;

create index if not exists nasj_inventory_reservations_expiry
  on public.nasj_inventory_reservations(status, expires_at);
create index if not exists nasj_inventory_reservations_request
  on public.nasj_inventory_reservations(owner_id, request_id);

alter table public.nasj_inventory_reservations enable row level security;
revoke all on public.nasj_inventory_reservations from public, anon, authenticated;

create or replace function public.nasj_checkout_reservation_ttl()
returns interval language plpgsql stable security definer set search_path='' as $fn$
declare minutes integer;
begin
  minutes := coalesce(nullif(current_setting('nasj.checkout_reservation_minutes', true), '')::integer, 30);
  if minutes < 1 or minutes > 1440 then minutes := 30; end if;
  return make_interval(mins => minutes);
exception when invalid_text_representation or numeric_value_out_of_range then
  return interval '30 minutes';
end;
$fn$;

-- Checkout hardening: reset the product row variable before every item lookup
-- so a hidden or missing product never reuses the previous cart line, and
-- add a uniqueness guard for (product, size, color, design) variants.
-- Existing products without inventory variants keep the previous demo behavior.
alter table public.inventory_variants
  add column if not exists design text not null default '';

alter table public.merchant_order_items
  add column if not exists design text not null default '';

create or replace function public.nasj_demo_checkout(
 p_request uuid, p_items jsonb, p_city text, p_method text, p_protect boolean, p_total numeric
) returns public.nasj_orders language plpgsql security definer set search_path='' as $fn$
declare
 uid_ uuid := auth.uid();
 receipt public.nasj_orders;
 p public.store_products;
 item jsonb;
 lines jsonb := '[]';
 sellers text[] := '{}';
 qty integer;
 goods numeric := 0;
 ship integer;
 fee integer := case when p_protect then 5 else 0 end;
 reservation_expires_at timestamptz := now() + public.nasj_checkout_reservation_ttl();
 selected_size text;
 selected_color text;
 selected_design text;
 has_inventory boolean;
 variant public.inventory_variants;
begin
 if uid_ is null or p_request is null then raise exception 'AUTH_REQUIRED'; end if;
 perform pg_advisory_xact_lock(hashtextextended(uid_::text,0));
 select * into receipt from public.nasj_orders where owner_id=uid_ and request_id=p_request;
 if found then return receipt; end if;
 if p_items is null or jsonb_typeof(p_items)<>'array' or jsonb_array_length(p_items) not between 1 and 150
   or p_city is null or length(trim(p_city)) not between 1 and 55
   or p_method is null or p_method not in ('الدفع عند الاستلام','مدى','Apple Pay','Visa') then
   raise exception 'INVALID_CART';
 end if;
 for item in select value from jsonb_array_elements(p_items) loop
   -- Reset the row variable: SELECT INTO keeps stale values when no row matches.
   p := null;
   select prod.* into p from public.store_products prod
   join public.store_categories c on c.id=prod.category_id
   where prod.id=(item->>'id')::integer and prod.visible and c.visible for update of prod;
   qty := (item->>'qty')::integer;
   selected_size := coalesce(item->>'size','');
   selected_color := coalesce(item->>'color','');
   selected_design := coalesce(item->>'design','');
   if length(selected_size)>80 or length(selected_color)>80 or length(selected_design)>120 then
     raise exception 'INVALID_ITEM';
   end if;
   if p.id is null or qty is null or qty not between 1 and 10
      or (jsonb_array_length(p.sizes)>0 and not exists (select 1 from jsonb_array_elements_text(p.sizes) s(value) where s.value=selected_size))
      or (jsonb_array_length(p.sizes)=0 and selected_size<>'')
      or lines @> jsonb_build_array(jsonb_build_object('id',p.id,'size',selected_size,'color',selected_color,'design',selected_design)) then
     raise exception 'INVALID_ITEM';
   end if;
   select exists (
     select 1 from public.inventory_variants iv
     join public.merchant_products mp on mp.id=iv.merchant_product_id
     where mp.product_id=p.id and mp.enabled
   ) into has_inventory;
   if has_inventory then
     select iv.* into variant
     from public.inventory_variants iv
     join public.merchant_products mp on mp.id=iv.merchant_product_id
     where mp.product_id=p.id and mp.enabled
       and iv.size=selected_size and iv.color=selected_color and iv.design=selected_design
     order by mp.id, iv.id
     limit 1
     for update of iv;
     if variant.id is null then raise exception 'INVALID_VARIANT'; end if;
     if variant.on_hand - variant.reserved < qty then raise exception 'OUT_OF_STOCK'; end if;
     update public.inventory_variants
       set reserved=reserved+qty, updated_at=now()
       where id=variant.id and on_hand-reserved>=qty;
     if not found then raise exception 'OUT_OF_STOCK'; end if;
     insert into public.nasj_inventory_reservations(request_id,owner_id,variant_id,qty,expires_at)
       values(p_request,uid_,variant.id,qty,reservation_expires_at);
   end if;
   lines := lines || jsonb_build_object('id',p.id,'size',selected_size,'color',selected_color,'design',selected_design,'qty',qty,'price',p.price,'title',p.title,'seller',p.seller);
   goods := goods + p.price * qty;
   if not p.seller=any(sellers) then sellers:=array_append(sellers,p.seller); end if;
 end loop;
 ship:=cardinality(sellers)*25;
 if p_total is distinct from goods + ship + fee then raise exception 'PRICE_CHANGED'; end if;
 insert into public.nasj_orders(owner_id,request_id,city,method,items,amount)
   values(uid_,p_request,p_city,p_method,lines,jsonb_build_object(
     'goods',goods,'ship',ship,'fee',fee,'total',goods+ship+fee,
     'simulation',p_method<>'الدفع عند الاستلام',
     'payment',case when p_method='الدفع عند الاستلام' then 'COD-' else 'DEMO-' end||p_request::text,
     'parcels',cardinality(sellers)))
   returning * into receipt;
 update public.nasj_inventory_reservations set order_id=receipt.id where owner_id=uid_ and request_id=p_request and status='reserved';
 update public.nasj_baskets set cart='[]'::jsonb where owner_id=uid_ and cart=p_items;
 return receipt;
end;
$fn$;
revoke all on function public.nasj_demo_checkout(uuid,jsonb,text,text,boolean,numeric) from public, anon, authenticated;
grant execute on function public.nasj_demo_checkout(uuid,jsonb,text,text,boolean,numeric) to authenticated;

create or replace function public.nasj_coupon_checkout(
 p_request uuid, p_items jsonb, p_city text, p_method text, p_protect boolean, p_total numeric, p_code text
) returns public.nasj_orders language plpgsql security definer set search_path='' as $fn$
declare
 uid_ uuid := auth.uid();
 receipt public.nasj_orders;
 p public.store_products;
 item jsonb;
 lines jsonb := '[]';
 sellers text[] := '{}';
 qty integer;
 discount numeric:=0;
 rate integer;
 goods numeric := 0;
 ship integer;
 fee integer := case when p_protect then 5 else 0 end;
 reservation_expires_at timestamptz := now() + public.nasj_checkout_reservation_ttl();
 selected_size text;
 selected_color text;
 selected_design text;
 has_inventory boolean;
 variant public.inventory_variants;
begin
 if uid_ is null or p_request is null then raise exception 'AUTH_REQUIRED'; end if;
 perform pg_advisory_xact_lock(hashtextextended(uid_::text,0));
 select * into receipt from public.nasj_orders where owner_id=uid_ and request_id=p_request;
 if found then return receipt; end if;
 if p_items is null or jsonb_typeof(p_items)<>'array' or jsonb_array_length(p_items) not between 1 and 150
   or p_city is null or length(trim(p_city)) not between 1 and 55
   or p_method is null or p_method not in ('الدفع عند الاستلام','مدى','Apple Pay','Visa') then
   raise exception 'INVALID_CART';
 end if;
 for item in select value from jsonb_array_elements(p_items) loop
   -- Reset the row variable: SELECT INTO keeps stale values when no row matches.
   p := null;
   select prod.* into p from public.store_products prod
   join public.store_categories c on c.id=prod.category_id
   where prod.id=(item->>'id')::integer and prod.visible and c.visible for update of prod;
   qty := (item->>'qty')::integer;
   selected_size := coalesce(item->>'size','');
   selected_color := coalesce(item->>'color','');
   selected_design := coalesce(item->>'design','');
   if length(selected_size)>80 or length(selected_color)>80 or length(selected_design)>120 then raise exception 'INVALID_ITEM'; end if;
   if p.id is null or qty is null or qty not between 1 and 10
      or (jsonb_array_length(p.sizes)>0 and not exists (select 1 from jsonb_array_elements_text(p.sizes) s(value) where s.value=selected_size))
      or (jsonb_array_length(p.sizes)=0 and selected_size<>'')
      or lines @> jsonb_build_array(jsonb_build_object('id',p.id,'size',selected_size,'color',selected_color,'design',selected_design)) then
     raise exception 'INVALID_ITEM';
   end if;
   select exists (select 1 from public.inventory_variants iv join public.merchant_products mp on mp.id=iv.merchant_product_id where mp.product_id=p.id and mp.enabled) into has_inventory;
   if has_inventory then
     select iv.* into variant from public.inventory_variants iv join public.merchant_products mp on mp.id=iv.merchant_product_id
     where mp.product_id=p.id and mp.enabled and iv.size=selected_size and iv.color=selected_color and iv.design=selected_design
     order by mp.id, iv.id limit 1 for update of iv;
     if variant.id is null then raise exception 'INVALID_VARIANT'; end if;
     if variant.on_hand - variant.reserved < qty then raise exception 'OUT_OF_STOCK'; end if;
     update public.inventory_variants set reserved=reserved+qty, updated_at=now() where id=variant.id and on_hand-reserved>=qty;
     if not found then raise exception 'OUT_OF_STOCK'; end if;
     insert into public.nasj_inventory_reservations(request_id,owner_id,variant_id,qty,expires_at)
       values(p_request,uid_,variant.id,qty,reservation_expires_at);
   end if;
   lines := lines || jsonb_build_object('id',p.id,'size',selected_size,'color',selected_color,'design',selected_design,'qty',qty,'price',p.price,'title',p.title,'seller',p.seller);
   goods := goods + p.price * qty;
   if not p.seller=any(sellers) then sellers:=array_append(sellers,p.seller); end if;
 end loop;
 ship:=cardinality(sellers)*25;
 select percent into rate from nasj_ops.coupons where code=p_code and active and until_date >= (now() at time zone 'Asia/Riyadh')::date for share;
 if not found then raise exception 'PRICE_CHANGED'; end if;
 discount:=round(goods*rate/100,2);
 if p_total is distinct from goods - discount + ship + fee then raise exception 'PRICE_CHANGED'; end if;
 insert into public.nasj_orders(owner_id,request_id,city,method,items,amount)
   values(uid_,p_request,p_city,p_method,lines,jsonb_build_object(
     'goods',goods,'ship',ship,'fee',fee,'discount',discount,'coupon',p_code,'total',goods-discount+ship+fee,
     'simulation',p_method<>'الدفع عند الاستلام',
     'payment',case when p_method='الدفع عند الاستلام' then 'COD-' else 'DEMO-' end||p_request::text,
     'parcels',cardinality(sellers)))
   returning * into receipt;
 update public.nasj_inventory_reservations set order_id=receipt.id where owner_id=uid_ and request_id=p_request and status='reserved';
 update public.nasj_baskets set cart='[]'::jsonb where owner_id=uid_ and cart=p_items;
 return receipt;
end;
$fn$;
revoke all on function public.nasj_coupon_checkout(uuid,jsonb,text,text,boolean,numeric,text) from public, anon, authenticated;
grant execute on function public.nasj_coupon_checkout(uuid,jsonb,text,text,boolean,numeric,text) to authenticated;

-- One variant per product option combination; the seed script and checkout rely on it.
create unique index if not exists inventory_variants_option_key
  on public.inventory_variants (merchant_product_id, size, color, design);


-- Confirmed payment consumes the physical stock and closes the reservation.
create or replace function public.nasj_demo_payment_confirm(p_request uuid)
returns boolean language plpgsql security definer set search_path='' as $fn$
declare
  uid_ uuid := auth.uid();
  r record;
  changed boolean := false;
  has_reservations boolean;
begin
  if uid_ is null or p_request is null then raise exception 'AUTH_REQUIRED'; end if;
  select exists(
    select 1 from public.nasj_inventory_reservations
    where owner_id=uid_ and request_id=p_request
  ) into has_reservations;
  if not has_reservations then
    update public.nasj_orders set checkout_status='confirmed'
      where owner_id=uid_ and request_id=p_request and checkout_status='reserved';
    return true;
  end if;
  for r in
    select * from public.nasj_inventory_reservations
    where owner_id=uid_ and request_id=p_request
    order by id
    for update
  loop
    if r.status <> 'reserved' then continue; end if;
    if r.expires_at <= now() then raise exception 'RESERVATION_EXPIRED'; end if;
    update public.inventory_variants
      set on_hand=on_hand-r.qty, reserved=reserved-r.qty, updated_at=now()
      where id=r.variant_id and reserved>=r.qty and on_hand>=r.qty;
    if not found then raise exception 'INVENTORY_CONFIRM_FAILED'; end if;
    update public.nasj_inventory_reservations
      set status='confirmed', confirmed_at=now()
      where id=r.id;
    update public.nasj_orders set checkout_status='confirmed' where id=r.order_id and checkout_status='reserved';
    changed := true;
  end loop;
  -- A retry after all reservations were confirmed is a successful no-op.
  if changed then return true; end if;
  return exists (
    select 1 from public.nasj_orders
    where owner_id=uid_ and request_id=p_request and checkout_status='confirmed'
  );
end;
$fn$;
revoke all on function public.nasj_demo_payment_confirm(uuid) from public, anon;
grant execute on function public.nasj_demo_payment_confirm(uuid) to authenticated;

-- Failed payment releases only the reservation; physical stock was never consumed.
create or replace function public.nasj_demo_payment_failed(p_request uuid)
returns boolean language plpgsql security definer set search_path='' as $fn$
declare
  uid_ uuid := auth.uid();
  r record;
  changed boolean := false;
begin
  if uid_ is null or p_request is null then raise exception 'AUTH_REQUIRED'; end if;
  for r in
    select * from public.nasj_inventory_reservations
    where owner_id=uid_ and request_id=p_request
    order by id
    for update
  loop
    if r.status <> 'reserved' then continue; end if;
    update public.inventory_variants
      set reserved=reserved-r.qty, updated_at=now()
      where id=r.variant_id and reserved>=r.qty;
    if not found then raise exception 'INVENTORY_RELEASE_FAILED'; end if;
    update public.nasj_inventory_reservations
      set status='released', released_at=now()
      where id=r.id;
    update public.nasj_orders set checkout_status='payment_failed' where id=r.order_id and checkout_status='reserved';
    changed := true;
  end loop;
  return changed;
end;
$fn$;
revoke all on function public.nasj_demo_payment_failed(uuid) from public, anon;
grant execute on function public.nasj_demo_payment_failed(uuid) to authenticated;

-- Expiry is intended for a scheduled/service-role worker and is idempotent.
create or replace function public.nasj_expire_checkout_reservations()
returns integer language plpgsql security definer set search_path='' as $fn$
declare
  r record;
  released integer := 0;
begin
  for r in
    select * from public.nasj_inventory_reservations
    where status='reserved' and expires_at<=now()
    order by id
    for update skip locked
  loop
    update public.inventory_variants
      set reserved=reserved-r.qty, updated_at=now()
      where id=r.variant_id and reserved>=r.qty;
    if not found then raise exception 'INVENTORY_RELEASE_FAILED'; end if;
    update public.nasj_inventory_reservations
      set status='expired', released_at=now()
      where id=r.id and status='reserved';
    if found then
      update public.nasj_orders set checkout_status='expired' where id=r.order_id and checkout_status='reserved';
      released := released + 1;
    end if;
  end loop;
  return released;
end;
$fn$;
revoke all on function public.nasj_expire_checkout_reservations() from public, anon, authenticated;
grant execute on function public.nasj_expire_checkout_reservations() to service_role;
grant execute on function public.nasj_expire_checkout_reservations() to nasj_store_runtime;
