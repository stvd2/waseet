-- PostgreSQL 16 integration checks for orders 3 and 4.
-- Run only against a disposable local/staging database after all migrations.
-- Required psql variables:
--   test_owner, test_merchant, test_variant, test_order
-- The fixture must provide auth.uid() and the nasj_store_runtime role.
\set ON_ERROR_STOP on

begin;
select set_config('request.jwt.claim.sub', :'test_owner', true);
select set_config('test.owner', :'test_owner', true);
select set_config('test.merchant', :'test_merchant', true);
select set_config('test.variant', :'test_variant', true);
select set_config('test.order', :'test_order', true);

-- Expired reservations must reject confirmation and remain for the expiry worker.
do $$
declare
  request_id uuid := gen_random_uuid();
  reservation_id bigint;
  before_reserved integer;
begin
  select reserved into before_reserved
    from public.inventory_variants where id = current_setting('test.variant')::bigint for update;
  insert into public.nasj_inventory_reservations(request_id, owner_id, order_id, variant_id, qty, expires_at)
    values (request_id, current_setting('test.owner')::uuid, current_setting('test.order')::bigint, current_setting('test.variant')::bigint, 1, now() - interval '1 minute')
    returning id into reservation_id;
  update public.inventory_variants set reserved = reserved + 1 where id = current_setting('test.variant')::bigint;
  begin
    perform public.nasj_demo_payment_confirm(request_id);
    raise exception 'TEST_FAILED: expired reservation was confirmed';
  exception when others then
    if sqlerrm <> 'RESERVATION_EXPIRED' then raise; end if;
  end;
  if (select status from public.nasj_inventory_reservations where id = reservation_id) <> 'reserved' then
    raise exception 'TEST_FAILED: expired reservation changed before expiry worker';
  end if;
  update public.inventory_variants set reserved = before_reserved where id = current_setting('test.variant')::bigint;
  delete from public.nasj_inventory_reservations where id = reservation_id;
end $$;
rollback;

-- Runtime role can update pending_balance for its own merchant wallet.
begin;
select set_config('test.merchant', :'test_merchant', true);
set local role nasj_store_runtime;
select set_config('nasj.vendor', :'test_merchant', true);
do $$
begin
  update public.merchant_wallets
    set pending_balance = pending_balance + 1, updated_at = now()
    where merchant_id = 'merchant-' || current_setting('test.merchant');
  if not found then raise exception 'TEST_FAILED: pending_balance update was not permitted'; end if;
end $$;
rollback;

\echo 'PASS: expired-confirmation and pending-balance permission checks'
\echo 'Run supabase/tests/payout_race.sh for the two-session payout race.'
