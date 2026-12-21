-- Shipping lifecycle and tracking for merchant orders.
create table if not exists public.merchant_shipments (
  id bigint generated always as identity primary key,
  order_id bigint not null unique references public.merchant_orders(id) on delete cascade,
  carrier text not null default '',
  tracking_number text not null default '',
  status text not null default 'pending' check (status in ('pending','label_created','picked_up','in_transit','out_for_delivery','delivered','exception','returned')),
  estimated_delivery date,
  label_url text not null default '',
  last_event text not null default '',
  last_event_at timestamptz,
  shipped_at timestamptz,
  delivered_at timestamptz,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create index if not exists merchant_shipments_tracking on public.merchant_shipments(tracking_number);
create index if not exists merchant_shipments_status on public.merchant_shipments(status, updated_at desc);

create table if not exists public.merchant_shipment_events (
  id bigint generated always as identity primary key,
  shipment_id bigint not null references public.merchant_shipments(id) on delete cascade,
  status text not null check (status in ('pending','label_created','picked_up','in_transit','out_for_delivery','delivered','exception','returned')),
  description text not null default '',
  location text not null default '',
  occurred_at timestamptz not null default now(),
  created_at timestamptz not null default now()
);
create index if not exists merchant_shipment_events_timeline on public.merchant_shipment_events(shipment_id, occurred_at desc);

alter table public.merchant_shipments enable row level security;
alter table public.merchant_shipment_events enable row level security;
revoke all on public.merchant_shipments, public.merchant_shipment_events from public, anon, authenticated;
notify pgrst, 'reload schema';
