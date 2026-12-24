-- Runtime permissions required by order synchronization and simulated earnings.
-- This is a new migration; previously applied migrations remain untouched.
grant select,insert,update(status,updated_at)
  on public.merchant_orders to nasj_store_runtime;
grant select,insert on public.merchant_order_items to nasj_store_runtime;
grant select,insert,update(available_balance,pending_balance,lifetime_earnings,updated_at)
  on public.merchant_wallets to nasj_store_runtime;
grant execute on function public.nasj_expire_checkout_reservations() to nasj_store_runtime;
