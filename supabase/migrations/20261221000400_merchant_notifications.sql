-- Notification outbox for merchant and customer email/WhatsApp delivery.
alter table public.merchant_orders
  add column if not exists customer_email text not null default '';

create table if not exists public.merchant_notifications (
  id bigint generated always as identity primary key,
  merchant_id text not null references public.merchant_profiles(id) on delete cascade,
  order_id bigint references public.merchant_orders(id) on delete cascade,
  audience text not null check (audience in ('merchant','customer')),
  channel text not null check (channel in ('email','whatsapp')),
  recipient text not null,
  event_type text not null,
  event_key text not null unique,
  subject text not null default '',
  body text not null,
  payload jsonb not null default '{}'::jsonb,
  status text not null default 'pending' check (status in ('pending','processing','sent','failed','skipped')),
  provider_message_id text not null default '',
  error text not null default '',
  attempts integer not null default 0 check (attempts >= 0),
  sent_at timestamptz,
  read_at timestamptz,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create index if not exists merchant_notifications_inbox on public.merchant_notifications(merchant_id, created_at desc);
create index if not exists merchant_notifications_delivery on public.merchant_notifications(status, created_at);
create index if not exists merchant_notifications_order on public.merchant_notifications(order_id, created_at desc);

alter table public.merchant_notifications enable row level security;
revoke all on public.merchant_notifications from public, anon, authenticated;
notify pgrst, 'reload schema';
