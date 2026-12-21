begin;
create schema if not exists nasj_ops;
revoke all on schema nasj_ops from public, anon, authenticated;
grant usage on schema nasj_ops to nasj_store_runtime;
create table nasj_ops.accounts (
 id uuid primary key default gen_random_uuid(),
 login text unique not null,
 name text not null unique,
 password_hash text not null,
 active boolean default true not null,
 session_hash text, expires timestamptz,
 created_at timestamptz not null default now()
);

create table nasj_ops.coupons (
 code text primary key check(code ~ '^[A-Z0-9_-]{3,24}$'),
 percent integer not null check(percent between 1 and 95),
 active boolean not null, until_date date not null
);
create table nasj_ops.terms (
 topic text primary key, sections jsonb not null, updated timestamptz not null default now()
);
create table nasj_ops.listings (
 product integer primary key references public.store_products(id),
 merchant uuid not null references nasj_ops.accounts(id)
);
create index on nasj_ops.listings(merchant);
grant select, insert, update on nasj_ops.accounts,nasj_ops.coupons,nasj_ops.terms to nasj_store_runtime;
grant select,insert on nasj_ops.listings to nasj_store_runtime;
create table nasj_ops.photos (id uuid primary key default gen_random_uuid(),mime text not null,content bytea not null);
grant select,insert on nasj_ops.photos to nasj_store_runtime;
grant select(id,items,city,amount,created_at,issue,step), update(step) on public.nasj_orders to nasj_store_runtime;
create policy nasj_manage_read on public.nasj_orders for select to nasj_store_runtime using(true);
create policy nasj_manage_step on public.nasj_orders for update to nasj_store_runtime using(true) with check(step between 0 and 7);
create table public.nasj_support (
 order_id bigint primary key references public.nasj_orders(id),
 issue text not null, response text not null check(length(response) between 1 and 1500),
 resolved boolean not null default false, updated_at timestamptz not null default now()
);
alter table public.nasj_support enable row level security;
revoke all on public.nasj_support from public, anon, authenticated;
grant select on public.nasj_support to authenticated;
grant select,insert,update on public.nasj_support to nasj_store_runtime;
create policy nasj_customer_response on public.nasj_support for select to authenticated
 using(exists(select 1 from public.nasj_orders o where o.id=order_id and o.owner_id=(select auth.uid()) and o.issue=nasj_support.issue));
create policy nasj_manage_support on public.nasj_support for all to nasj_store_runtime using(true) with check(true);

-- Sandbox only. Guest identities come from Supabase Auth, never the submitted body.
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
 allowed_sizes text[];
begin
 if uid_ is null or p_request is null then raise exception 'AUTH_REQUIRED'; end if;
 perform pg_advisory_xact_lock(hashtextextended(uid_::text,0));
 select * into receipt from public.nasj_orders where owner_id=uid_ and request_id=p_request;
 if found then return receipt; end if;
 if p_items is null or jsonb_typeof(p_items)<>'array' or jsonb_array_length(p_items) not between 1 and 150
   or p_city is null or length(trim(p_city)) not between 1 and 55
   or p_method is null or p_method not in ('مدى','Apple Pay','Visa') then
   raise exception 'INVALID_CART';
 end if;
 for item in select value from jsonb_array_elements(p_items) loop
   select prod.* into p from public.store_products prod
   join public.store_categories c on c.id=prod.category_id
   where prod.id=(item->>'id')::integer and prod.visible and c.visible for share of prod,c;
   qty := (item->>'qty')::integer;
   allowed_sizes := case
     when p.category_id=11 then array['2–3','4–5','6–7','8–9']
     when p.id=52 then array['26','27','28','29','30']
     when p.category_id=2 and p.id in (25,53) then array['36','37','38','39','40']
     when p.category_id=2 then array['40','41','42','43','44','45']
     when p.category_id in (7,10) then array['XS','S','M','L','XL','2XL','3XL']
     else array[''] end;
   if p.id is null or qty is null or qty not between 1 and 10 or item->>'size' is null
      or not ((item->>'size')=any(allowed_sizes)) or
      lines @> jsonb_build_array(jsonb_build_object('id',p.id,'size',item->>'size')) then
     raise exception 'INVALID_ITEM';
   end if;
   lines := lines || jsonb_build_object('id',p.id,'size',item->>'size','qty',qty,'price',p.price,'title',p.title,'seller',p.seller);
   goods := goods + p.price * qty;
   if not p.seller=any(sellers) then sellers:=array_append(sellers,p.seller); end if;
 end loop;
 ship:=cardinality(sellers)*25;
 select percent into rate from nasj_ops.coupons where code=p_code and active
   and until_date >= (now() at time zone 'Asia/Riyadh')::date for share;
 if not found then raise exception 'PRICE_CHANGED'; end if;
 discount:=round(goods*rate/100,2);
 if p_total is distinct from goods - discount + ship + fee then raise exception 'PRICE_CHANGED'; end if;
 insert into public.nasj_orders(owner_id,request_id,city,method,items,amount)
   values(uid_,p_request,p_city,p_method,lines,jsonb_build_object(
    'goods',goods,'ship',ship,'fee',fee,'discount',discount,'coupon',p_code,'total',goods-discount+ship+fee,'simulation',true,
    'payment','DEMO-'||p_request::text,'parcels',cardinality(sellers)))
   returning * into receipt;
 update public.nasj_baskets set cart='[]'::jsonb where owner_id=uid_ and cart=p_items;
 return receipt;
end;
$fn$;
revoke all on function public.nasj_coupon_checkout(uuid,jsonb,text,text,boolean,numeric,text) from public, anon, authenticated;
grant execute on function public.nasj_coupon_checkout(uuid,jsonb,text,text,boolean,numeric,text) to authenticated;

alter table nasj_ops.accounts enable row level security;
create policy runtime_access on nasj_ops.accounts for all to nasj_store_runtime using(true) with check(true);
alter table nasj_ops.coupons enable row level security;
create policy runtime_access on nasj_ops.coupons for all to nasj_store_runtime using(true) with check(true);
alter table nasj_ops.terms enable row level security;
create policy runtime_access on nasj_ops.terms for all to nasj_store_runtime using(true) with check(true);
alter table nasj_ops.listings enable row level security;
create policy runtime_access on nasj_ops.listings for all to nasj_store_runtime using(true) with check(true);
alter table nasj_ops.photos enable row level security;
create policy runtime_access on nasj_ops.photos for all to nasj_store_runtime using(true) with check(true);
notify pgrst, 'reload schema';
commit;
