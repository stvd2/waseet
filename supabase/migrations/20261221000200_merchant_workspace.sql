-- Multi-merchant workspace for the seller dashboard.
-- Identity is the authenticated Manus openId; secrets never live in these tables.
create table if not exists public.merchant_profiles (
  id text primary key,
  owner_open_id text not null unique,
  store_name text not null check (length(store_name) between 1 and 160),
  slug text not null unique check (slug ~ '^[a-z0-9-]{3,80}$'),
  status text not null default 'active' check (status in ('active','suspended','pending')),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create table if not exists public.merchant_members (
  merchant_id text not null references public.merchant_profiles(id) on delete cascade,
  open_id text not null,
  role text not null default 'viewer' check (role in ('owner','manager','fulfillment','viewer')),
  created_at timestamptz not null default now(),
  primary key (merchant_id, open_id)
);
create index if not exists merchant_members_open_id on public.merchant_members(open_id);

create table if not exists public.merchant_products (
  id bigint generated always as identity primary key,
  merchant_id text not null references public.merchant_profiles(id) on delete cascade,
  product_id integer not null references public.store_products(id) on delete restrict,
  enabled boolean not null default true,
  commission_bps integer not null default 1000 check (commission_bps between 0 and 10000),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (merchant_id, product_id)
);
create index if not exists merchant_products_merchant on public.merchant_products(merchant_id, enabled);

create table if not exists public.inventory_variants (
  id bigint generated always as identity primary key,
  merchant_product_id bigint not null references public.merchant_products(id) on delete cascade,
  sku text not null check (length(sku) between 1 and 80),
  size text not null default '',
  color text not null default '',
  warehouse text not null default 'الرئيسي',
  on_hand integer not null default 0 check (on_hand >= 0),
  reserved integer not null default 0 check (reserved >= 0 and reserved <= on_hand),
  reorder_point integer not null default 5 check (reorder_point >= 0),
  updated_at timestamptz not null default now(),
  unique (merchant_product_id, sku)
);
create index if not exists inventory_variants_alerts on public.inventory_variants(merchant_product_id, on_hand, reorder_point);

create table if not exists public.merchant_orders (
  id bigint generated always as identity primary key,
  merchant_id text not null references public.merchant_profiles(id) on delete cascade,
  customer_name text not null check (length(customer_name) between 1 and 160),
  customer_phone text not null default '',
  city text not null default '',
  status text not null default 'new' check (status in ('new','accepted','processing','ready_to_ship','shipped','delivered','returned','completed','cancelled')),
  subtotal integer not null default 0 check (subtotal >= 0),
  shipping_fee integer not null default 0 check (shipping_fee >= 0),
  commission integer not null default 0 check (commission >= 0),
  net_amount integer generated always as (subtotal + shipping_fee - commission) stored,
  payment_status text not null default 'pending' check (payment_status in ('pending','paid','refunded','failed')),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create index if not exists merchant_orders_workspace on public.merchant_orders(merchant_id, created_at desc);
create index if not exists merchant_orders_status on public.merchant_orders(merchant_id, status);

create table if not exists public.merchant_order_items (
  id bigint generated always as identity primary key,
  order_id bigint not null references public.merchant_orders(id) on delete cascade,
  merchant_product_id bigint references public.merchant_products(id) on delete set null,
  product_title text not null,
  sku text not null default '',
  size text not null default '',
  color text not null default '',
  quantity integer not null check (quantity > 0),
  unit_price integer not null check (unit_price >= 0),
  line_total integer generated always as (quantity * unit_price) stored
);
create index if not exists merchant_order_items_order on public.merchant_order_items(order_id);

alter table public.merchant_profiles enable row level security;
alter table public.merchant_members enable row level security;
alter table public.merchant_products enable row level security;
alter table public.inventory_variants enable row level security;
alter table public.merchant_orders enable row level security;
alter table public.merchant_order_items enable row level security;
-- The application server uses the private catalog connection and enforces membership.
revoke all on public.merchant_profiles, public.merchant_members, public.merchant_products,
  public.inventory_variants, public.merchant_orders, public.merchant_order_items
  from public, anon, authenticated;
notify pgrst, 'reload schema';
