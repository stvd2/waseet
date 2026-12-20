-- Stable product ids match the image assets and existing browser carts.
create table public.nasj_products (
  id integer primary key check (id >= 0),
  title text not null check (length(title) between 1 and 240),
  brand text not null check (length(brand) between 1 and 100),
  seller text not null check (length(seller) between 1 and 100),
  cat smallint not null check (cat between 0 and 11),
  price integer not null check (price between 1 and 1000000),
  was integer not null check (was >= price),
  sizes text[] not null check (cardinality(sizes) > 0)
);
alter table public.nasj_products enable row level security;
revoke all on public.nasj_products from public, anon, authenticated;
grant select on public.nasj_products to anon, authenticated;
create policy nasj_read_catalog on public.nasj_products
  for select to anon, authenticated using (true);

insert into public.nasj_products (id,title,brand,seller,cat,price,was,sizes) values
  (0, 'آيفون 13 برو، 128 جيجابايت، يدعم الجيل الخامس', 'آبل', 'جوّال بلس', 1, 1899, 2599, array['']),
  (1, 'حذاء إير جوردن 1 الرياضي باللونين الأحمر والأسود', 'نايكي', 'خطوة رياضية', 2, 329, 599, array['40','41','42','43','44','45']),
  (2, 'جادور أو دو بارفان للنساء، 100 مل', 'ديور', 'دار العطور', 3, 375, 625, array['']),
  (3, 'حقيبة يد نسائية بتصميم كلاسيكي', 'برادا', 'حقيبة', 4, 2899, 3799, array['']),
  (4, 'سماعات إيربودز ماكس لاسلكية، فضي', 'آبل', 'متجر التقنية', 0, 1549, 2199, array['']),
  (5, 'ساعة يد صبمارينر بإطار دوار', 'رولكس', 'وقت وأناقة', 5, 31999, 35999, array['']),
  (6, 'أريكة أنيقة لغرفة المعيشة', 'أنيبالي كولومبو', 'بيتي', 6, 1799, 2399, array['']),
  (7, 'قميص كاروهات رجالي بأكمام طويلة', 'ستايل', 'الزي العصري', 7, 79, 149, array['S','M','L','XL']),
  (8, 'كرة قدم للتدريب والمباريات', 'سبورت', 'الملعب', 8, 65, 109, array['']),
  (9, 'باليت ظلال عيون مع مرآة', 'بيوتي', 'لمسة جمال', 9, 49, 99, array['']),
  (10, 'ماك بوك برو بشاشة 14 بوصة، رمادي فلكي', 'آبل', 'متجر التقنية', 0, 4799, 5999, array['']),
  (11, 'طقم نسائي بالأحمر والأسود', 'مودا', 'دار الأزياء', 10, 139, 229, array['S','M','L','XL']),
  (12, 'نظارة شمسية بإطار أسود', 'أوبتك', 'وقت وأناقة', 5, 89, 179, array['']),
  (13, 'سماعات إيربودز لاسلكية مع علبة شحن', 'آبل', 'متجر التقنية', 0, 429, 649, array['']),
  (14, 'حذاء بيسبول رياضي للملاعب', 'نايكي', 'خطوة رياضية', 2, 265, 449, array['40','41','42','43','44','45']),
  (15, 'بلوم أو دو بارفان للنساء، 100 مل', 'غوتشي', 'دار العطور', 3, 315, 525, array['']),
  (16, 'ساعة يد نسائية بلون ذهبي', 'إيليت', 'وقت وأناقة', 5, 149, 289, array['']),
  (17, 'حقيبة ظهر من الجلد الصناعي الأبيض', 'ستايل', 'حقيبة', 4, 119, 219, array['']),
  (18, 'جالكسي S10 بسعة 128 جيجابايت', 'سامسونج', 'جوّال بلس', 1, 699, 949, array['']),
  (19, 'كوب ألمنيوم بتصميم عصري', 'هوم', 'بيتي', 6, 29, 45, array['']),
  (20, 'قميص رجالي بأكمام قصيرة', 'ستايل', 'الزي العصري', 7, 99, 179, array['S','M','L','XL']),
  (21, 'كرة سلة للصالات والملاعب الخارجية', 'سبورت', 'الملعب', 8, 79, 120, array['']),
  (22, 'أحمر شفاه بلون أحمر غني', 'بيوتي', 'لمسة جمال', 9, 39, 69, array['']),
  (23, 'فستان سهرة نسائي طويل باللون الأسود', 'مودا', 'دار الأزياء', 10, 119, 199, array['S','M','L','XL']),
  (24, 'ساعة آبل الذكية سيريس 4، ذهبي', 'آبل', 'متجر التقنية', 0, 569, 799, array['']),
  (25, 'حذاء نسائي أحمر بكعب عال', 'مودا', 'خطوة رياضية', 2, 159, 295, array['36','37','38','39','40']),
  (26, 'سي كيه ون أو دو تواليت، 100 مل', 'كالفن كلاين', 'دار العطور', 3, 129, 249, array['']),
  (27, 'طاولة جانبية بتشطيب خشبي', 'هوم', 'بيتي', 6, 299, 459, array['']),
  (28, 'حقيبة يد نسائية زرقاء بمقبضين', 'مودا', 'حقيبة', 4, 145, 255, array['']),
  (29, 'حذاء رياضي خفيف للجري والمشي', 'سبورت', 'خطوة رياضية', 2, 150, 300, array['40','41','42','43','44','45']),
  (30, 'آيفون X، شاشة سوبر ريتنا، 64 جيجابايت', 'آبل', 'جوّال بلس', 1, 499, 699, array['']),
  (31, 'قميص رجالي بنقشة مربعات', 'ستايل', 'الزي العصري', 7, 85, 135, array['S','M','L','XL']),
  (32, 'بودرة للوجه', 'بيوتي', 'لمسة جمال', 9, 55, 95, array['']),
  (33, 'مضرب تنس بمقبض مانع للانزلاق', 'سبورت', 'الملعب', 8, 165, 259, array['']),
  (34, 'فستان نسائي خفيف', 'مودا', 'دار الأزياء', 10, 149, 249, array['S','M','L','XL']),
  (35, 'مكبر صوت إيكو بلس الذكي', 'أمازون', 'متجر التقنية', 0, 259, 349, array['']),
  (36, 'حقيبة جلد نسائية مع حزام كتف', 'هيشي', 'حقيبة', 4, 189, 299, array['']),
  (37, 'ساعة ماستر كوليكشن الرجالية', 'لونجين', 'وقت وأناقة', 5, 6999, 8499, array['']),
  (38, 'حذاء فيوتشر رايدر الرياضي', 'بوما', 'خطوة رياضية', 2, 299, 589, array['40','41','42','43','44','45']),
  (39, 'عطر شاين النسائي، 75 مل', 'دولتشي', 'دار العطور', 3, 219, 399, array['']),
  (40, 'معطف ترنش نسائي بقصة واسعة وكتف منسدل', 'كلاسيك', 'دار الأزياء', 10, 229, 399, array['S','M','L','XL']),
  (41, 'معطف ترنش نسائي بيج بحزام خصر وياقة عريضة', 'مودا', 'دار الأزياء', 10, 179, 358, array['S','M','L','XL']),
  (42, 'معطف شتوي نسائي طويل باللون الزيتوني الداكن', 'كلاسيك', 'دار الأزياء', 10, 249, 415, array['S','M','L','XL']),
  (43, 'معطف رجالي طويل بلون جملي وياقة كلاسيكية', 'أوربان', 'الزي العصري', 7, 199, 398, array['S','M','L','XL']),
  (44, 'معطف نسائي رملي طويل بصفين من الأزرار', 'مودا', 'دار الأزياء', 10, 195, 325, array['S','M','L','XL']),
  (45, 'طقم أطفال قطني للطلعات اليومية', 'متجر أجيال', 'متجر أجيال', 11, 119, 149, array['2–3','4–5','6–7','8–9']),
  (46, 'فستان عيد للأطفال بتفاصيل ناعمة', 'بوتيك ليلى', 'بوتيك ليلى', 11, 169, 169, array['2–3','4–5','6–7','8–9']),
  (47, 'فستان سهرة أنيق بقصة انسيابية', 'دار الأناقة', 'دار الأناقة', 10, 349, 429, array['S','M','L','XL']),
  (48, 'فستان مناسبات بتصميم محتشم', 'لمسة مصرية', 'لمسة مصرية', 10, 289, 289, array['S','M','L','XL']),
  (49, 'طقم بيجامة نسائي ناعم', 'منام ناعم', 'منام ناعم', 10, 139, 139, array['S','M','L','XL']),
  (50, 'تنورة رسمية بطيات كلاسيكية', 'بوتيك نورة', 'بوتيك نورة', 10, 159, 199, array['S','M','L','XL']),
  (51, 'إطلالة رجالية أنيقة للمناسبات', 'أناقة الرجال', 'أناقة الرجال', 7, 259, 259, array['S','M','L','XL']),
  (52, 'حذاء أطفال خفيف بخطوات مريحة', 'خطوة صغيرة', 'خطوة صغيرة', 2, 129, 129, array['26','27','28','29','30']),
  (53, 'حذاء نسائي أنيق للمناسبات', 'خطوة أنثوية', 'خطوة أنثوية', 2, 179, 219, array['36','37','38','39','40']),
  (54, 'حذاء رجالي رياضي للاستخدام اليومي', 'خطوة الرجل', 'خطوة الرجل', 2, 219, 219, array['40','41','42','43','44','45']);

-- All checkout records are simulations. Only the database computes money.
create table public.nasj_orders (
 id bigint generated always as identity (start with 10000000) primary key,
 owner_id uuid not null references auth.users(id) on delete cascade,
 request_id uuid not null,
 city text not null check (length(city) between 1 and 55),
 method text not null check (method in ('مدى','Apple Pay','Visa')),
 items jsonb not null,
 amount jsonb not null,
 step smallint not null default 0 check (step between 0 and 7),
 issue text check (length(issue) between 1 and 500),
 created_at timestamptz not null default now(),
 unique(owner_id, request_id)
);
create index nasj_orders_history on public.nasj_orders(owner_id,created_at desc);
create table public.nasj_baskets (
 owner_id uuid primary key references auth.users(id) on delete cascade,
 cart jsonb not null check (jsonb_typeof(cart)='array' and jsonb_array_length(cart)<=150 and octet_length(cart::text)<32000),
 fav integer[] not null check (cardinality(fav)<=55)
);
create table public.nasj_samples (
 reference uuid primary key,
 owner_id uuid not null references auth.users(id) on delete cascade,
 details jsonb not null check (jsonb_typeof(details)='object' and octet_length(details::text)<12000),
 files jsonb not null check (jsonb_typeof(files)='array' and jsonb_array_length(files)<=10 and octet_length(files::text)<14000),
 created_at timestamptz not null default now()
);
create index nasj_samples_owner on public.nasj_samples(owner_id,created_at desc);
alter table public.nasj_baskets enable row level security;
alter table public.nasj_orders enable row level security;
alter table public.nasj_samples enable row level security;
revoke all on public.nasj_orders,public.nasj_baskets,public.nasj_samples from public,anon,authenticated;

grant select on public.nasj_orders,public.nasj_baskets to authenticated;
grant insert,update on public.nasj_baskets to authenticated;
grant update(step,issue) on public.nasj_orders to authenticated;
create policy nasj_own_basket on public.nasj_baskets for all to authenticated
  using (owner_id = (select auth.uid())) with check (owner_id = (select auth.uid()));
create policy nasj_own_orders on public.nasj_orders for select to authenticated
  using (owner_id = (select auth.uid()));
create policy nasj_simulate_order on public.nasj_orders for update to authenticated
  using (owner_id = (select auth.uid())) with check (owner_id = (select auth.uid()));

create function public.nasj_checkout(p_request uuid,p_items jsonb,p_city text,p_method text,p_protect boolean,p_total integer)
returns public.nasj_orders language plpgsql security definer set search_path='' as $$
declare
  v_uid uuid := auth.uid();
  result public.nasj_orders;
  product public.nasj_products;
  line jsonb;
  lines jsonb := '[]';
  qty integer;
  sellers text[] := '{}';
  goods integer := 0;
  ship integer;
  fee integer := case when p_protect then 5 else 0 end;
begin
  if v_uid is null or p_request is null then raise exception 'AUTH_REQUIRED'; end if;
  perform pg_advisory_xact_lock(hashtextextended(v_uid::text,0));
  select * into result from public.nasj_orders where owner_id=v_uid and request_id=p_request;
  if found then return result; end if;
  if p_items is null or jsonb_typeof(p_items)<>'array' or jsonb_array_length(p_items) not between 1 and 150 then
    raise exception 'INVALID_CART';
  end if;
  for line in select value from jsonb_array_elements(p_items) loop
    select * into product from public.nasj_products where id=(line->>'id')::int for share;
    qty := (line->>'qty')::int;
    if product.id is null or qty is null or qty not between 1 and 10 or line->>'size' is null
      or not ((line->>'size')=any(product.sizes)) or
      lines @> jsonb_build_array(jsonb_build_object('id',product.id,'size',line->>'size')) then
      raise exception 'INVALID_ITEM';
    end if;
    lines := lines || jsonb_build_object('id',product.id,'size',line->>'size','qty',qty,'price',product.price);
    goods := goods + product.price * qty;
    if not product.seller=any(sellers) then sellers:=array_append(sellers,product.seller); end if;
  end loop;
  ship:=cardinality(sellers)*25;
  if p_total is distinct from goods + ship + fee then raise exception 'PRICE_CHANGED'; end if;
  insert into public.nasj_orders(owner_id,request_id,city,method,items,amount)
    values (v_uid,p_request,p_city,p_method,lines,jsonb_build_object(
      'goods',goods,'ship',ship,'fee',fee,'total',goods+ship+fee))
    returning * into result;
  update public.nasj_baskets set cart='[]'::jsonb where owner_id=v_uid;
  return result;
end;
$$;
revoke all on function public.nasj_checkout(uuid,jsonb,text,text,boolean,integer) from public,anon,authenticated;
grant execute on function public.nasj_checkout(uuid,jsonb,text,text,boolean,integer) to authenticated;

-- Private binary files and metadata commit in one transaction. No public file URLs.
create table public.nasj_sample_files (
  reference uuid not null references public.nasj_samples(reference) on delete cascade,
  file_no smallint not null check(file_no between 1 and 10),
  filename text not null check(length(filename) between 3 and 180),
  content bytea not null check(octet_length(content) between 1 and 10485760),
  primary key(reference, file_no)
);
alter table public.nasj_sample_files enable row level security;
revoke all on public.nasj_sample_files from public,anon,authenticated;

create function public.nasj_submit_sample(p_reference uuid,p_details jsonb,p_files jsonb)
returns uuid language plpgsql security definer set search_path='' as $$
declare
  v_uid uuid := auth.uid();
  f jsonb;
  b bytea;
  fname text;
  ext text;
  header text;
  pos integer := 0;
  total integer := 0;
  info jsonb := '[]';
begin
  if v_uid is null then raise exception 'AUTH_REQUIRED'; end if;
  if p_details is null or coalesce(p_details->>'email','') !~ '^[^[:space:]@]+@[^[:space:]@]+[.][^[:space:]@]+$'
    or not (p_details ?& array['garment','fit','fabric','colors','quantity','language'])
    or coalesce(jsonb_array_length(p_details->'colors'),0) not between 1 and 6
    or coalesce(p_details->>'quantity','') not in ('50','100','250','500','1000','1000+')
    or length(p_details->>'notes')>1000 or p_files is null or jsonb_array_length(p_files)>10
    then raise exception 'INVALID_SAMPLE'; end if;
  perform pg_advisory_xact_lock(hashtextextended(v_uid::text,1));
  if exists(select 1 from public.nasj_samples where owner_id=v_uid and reference=p_reference)
    then return p_reference; end if;
  if (select count(*) from public.nasj_samples where owner_id=v_uid and created_at>now()-interval '10 minutes')>=10
    then raise exception 'SAMPLE_LIMIT'; end if;
  insert into public.nasj_samples(reference,owner_id,details,files) values(p_reference,v_uid,p_details,info);
  for f in select value from jsonb_array_elements(p_files) loop
    pos:=pos+1;
    fname:=f->>'name';
    ext:=lower(substring(fname from '[.]([a-zA-Z]+)$'));
    if fname is null or fname ~ '[[:cntrl:]/]' or strpos(fname,chr(92))>0 or ext is null or f->>'data' is null
      then raise exception 'INVALID_ATTACHMENT'; end if;
    b:=decode(f->>'data','base64');
    total:=total+octet_length(b);
    header:=encode(substr(b,1,12),'hex');
    if total>10485760 or not (
      (ext in ('jpg','jpeg') and header like 'ffd8ff%') or
      (ext='png' and header like '89504e470d0a1a0a%') or
      (ext in ('pdf','ai') and header like '255044462d%') or
      (ext='ai' and header like '252150532d41646f62652d%') or
      (ext='psd' and header like '38425053%')
    ) then raise exception 'INVALID_ATTACHMENT'; end if;
    insert into public.nasj_sample_files(reference,file_no,filename,content) values(p_reference,pos,fname,b);
    info:=info||jsonb_build_object('name',fname,'size',octet_length(b));
  end loop;
  update public.nasj_samples set files=info where reference=p_reference;
  return p_reference;
end;
$$;
revoke all on function public.nasj_submit_sample(uuid,jsonb,jsonb) from public,anon,authenticated;
grant execute on function public.nasj_submit_sample(uuid,jsonb,jsonb) to authenticated;
notify pgrst,'reload schema';
