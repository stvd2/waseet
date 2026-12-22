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
   or p_method is null or p_method not in ('مدى','Apple Pay','Visa') then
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
       set on_hand=on_hand-qty, updated_at=now()
       where id=variant.id and on_hand-reserved>=qty;
     if not found then raise exception 'OUT_OF_STOCK'; end if;
   end if;
   lines := lines || jsonb_build_object('id',p.id,'size',selected_size,'color',selected_color,'design',selected_design,'qty',qty,'price',p.price,'title',p.title,'seller',p.seller);
   goods := goods + p.price * qty;
   if not p.seller=any(sellers) then sellers:=array_append(sellers,p.seller); end if;
 end loop;
 ship:=cardinality(sellers)*25;
 if p_total is distinct from goods + ship + fee then raise exception 'PRICE_CHANGED'; end if;
 insert into public.nasj_orders(owner_id,request_id,city,method,items,amount)
   values(uid_,p_request,p_city,p_method,lines,jsonb_build_object(
     'goods',goods,'ship',ship,'fee',fee,'total',goods+ship+fee,'simulation',true,
     'payment','DEMO-'||p_request::text,'parcels',cardinality(sellers)))
   returning * into receipt;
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
   or p_method is null or p_method not in ('مدى','Apple Pay','Visa') then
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
     update public.inventory_variants set on_hand=on_hand-qty, updated_at=now() where id=variant.id and on_hand-reserved>=qty;
     if not found then raise exception 'OUT_OF_STOCK'; end if;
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
     'goods',goods,'ship',ship,'fee',fee,'discount',discount,'coupon',p_code,'total',goods-discount+ship+fee,'simulation',true,
     'payment','DEMO-'||p_request::text,'parcels',cardinality(sellers)))
   returning * into receipt;
 update public.nasj_baskets set cart='[]'::jsonb where owner_id=uid_ and cart=p_items;
 return receipt;
end;
$fn$;
revoke all on function public.nasj_coupon_checkout(uuid,jsonb,text,text,boolean,numeric,text) from public, anon, authenticated;
grant execute on function public.nasj_coupon_checkout(uuid,jsonb,text,text,boolean,numeric,text) to authenticated;

-- One variant per product option combination; the seed script and checkout rely on it.
create unique index if not exists inventory_variants_option_key
  on public.inventory_variants (merchant_product_id, size, color, design);
