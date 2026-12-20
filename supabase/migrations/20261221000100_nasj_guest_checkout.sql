-- Sandbox only. Guest identities come from Supabase Auth, never the submitted body.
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
