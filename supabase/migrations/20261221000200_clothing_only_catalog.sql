-- Nasj is a clothing and textile store. Keep legacy rows for order history,
-- but expose only apparel products and clothing-focused categories.
update public.store_categories
set name = case id
  when 0 then 'ملابس رجالية'
  when 1 then 'ملابس نسائية'
  when 2 then 'ملابس أطفال'
  when 3 then 'أقمشة وخامات'
  when 4 then 'قمصان وبلوزات'
  when 5 then 'فساتين وأطقم'
  when 6 then 'معاطف وجاكيتات'
  when 7 then 'ملابس رياضية'
  when 8 then 'ملابس منزلية'
  when 9 then 'مستلزمات الخياطة'
  when 10 then 'عروض نَسْج'
  when 11 then 'تفصيل حسب الطلب'
  else name
end,
updated_at = now()
where id in (select id from public.store_categories order by id limit 100);

update public.store_products
set visible = false, updated_at = now()
where id not in (7, 11, 20, 23, 31, 34, 40, 41, 42, 43, 44, 45, 46, 47, 48, 49, 50, 51)
  and id in (select id from public.store_products order by id limit 200);

update public.store_products
set category_id = case
  when id in (7, 20, 31, 43, 51) then 0
  when id in (11, 23, 34, 40, 41, 42, 44, 47, 48, 49, 50) then 1
  when id in (45, 46) then 2
  else category_id
end,
visible = true,
updated_at = now()
where id in (select id from public.store_products where id in (7, 11, 20, 23, 31, 34, 40, 41, 42, 43, 44, 45, 46, 47, 48, 49, 50, 51) limit 200);
