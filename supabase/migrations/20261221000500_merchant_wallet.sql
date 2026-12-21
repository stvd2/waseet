-- Merchant wallet, earnings ledger, and payout requests.
create table if not exists public.merchant_wallets (
  id bigint generated always as identity primary key,
  merchant_id text not null unique references public.merchant_profiles(id) on delete cascade,
  currency text not null default 'SAR' check (currency in ('SAR','USD')),
  available_balance integer not null default 0 check (available_balance >= 0),
  pending_balance integer not null default 0 check (pending_balance >= 0),
  lifetime_earnings integer not null default 0 check (lifetime_earnings >= 0),
  total_withdrawn integer not null default 0 check (total_withdrawn >= 0),
  updated_at timestamptz not null default now()
);

create table if not exists public.merchant_wallet_transactions (
  id bigint generated always as identity primary key,
  wallet_id bigint not null references public.merchant_wallets(id) on delete cascade,
  merchant_id text not null references public.merchant_profiles(id) on delete cascade,
  order_id bigint references public.merchant_orders(id) on delete set null,
  payout_id bigint,
  type text not null check (type in ('earning','refund','withdrawal','adjustment')),
  amount integer not null check (amount > 0),
  balance_after integer not null check (balance_after >= 0),
  reference text not null unique,
  description text not null default '',
  metadata jsonb not null default '{}'::jsonb,
  created_at timestamptz not null default now()
);
create index if not exists merchant_wallet_transactions_merchant on public.merchant_wallet_transactions(merchant_id, created_at desc);
create index if not exists merchant_wallet_transactions_order on public.merchant_wallet_transactions(order_id);

create table if not exists public.merchant_payout_requests (
  id bigint generated always as identity primary key,
  merchant_id text not null references public.merchant_profiles(id) on delete cascade,
  wallet_id bigint not null references public.merchant_wallets(id) on delete restrict,
  amount integer not null check (amount >= 100),
  fee integer not null default 0 check (fee >= 0 and fee <= amount),
  net_amount integer generated always as (amount - fee) stored,
  method text not null check (method in ('bank_transfer','stc_pay','paypal')),
  account_name text not null check (length(account_name) between 1 and 160),
  account_reference text not null check (length(account_reference) between 4 and 240),
  status text not null default 'pending' check (status in ('pending','approved','processing','paid','rejected','cancelled')),
  rejection_reason text not null default '',
  processed_at timestamptz,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create index if not exists merchant_payout_requests_merchant on public.merchant_payout_requests(merchant_id, created_at desc);
create index if not exists merchant_payout_requests_status on public.merchant_payout_requests(status, created_at);

alter table public.merchant_wallets enable row level security;
alter table public.merchant_wallet_transactions enable row level security;
alter table public.merchant_payout_requests enable row level security;
revoke all on public.merchant_wallets, public.merchant_wallet_transactions, public.merchant_payout_requests from public, anon, authenticated;
notify pgrst, 'reload schema';
