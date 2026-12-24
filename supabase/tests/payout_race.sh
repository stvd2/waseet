#!/usr/bin/env bash
set -euo pipefail
: "${DATABASE_URL:?set DATABASE_URL to a disposable PostgreSQL 16 database}"
: "${WALLET_ID:?set WALLET_ID to a disposable wallet id}"
: "${MERCHANT_ID:?set MERCHANT_ID without the merchant- prefix}"

psql "$DATABASE_URL" -v ON_ERROR_STOP=1 -c \
  "update public.merchant_wallets set available_balance=100, total_withdrawn=0 where id=${WALLET_ID} and merchant_id='merchant-${MERCHANT_ID}';"
psql "$DATABASE_URL" -v ON_ERROR_STOP=1 -c \
  "delete from public.merchant_wallet_transactions where reference like 'pgbench-race-%';"

pgbench "$DATABASE_URL" -n -c 2 -t 1 \
  -D wallet_id="$WALLET_ID" -D merchant_id="'merchant-${MERCHANT_ID}'" \
  -f "$(dirname "$0")/payout_race.pgbench"

successes="$(psql "$DATABASE_URL" -At -v ON_ERROR_STOP=1 -c \
  "select count(*) from public.merchant_wallet_transactions where reference like 'pgbench-race-%' and type='withdrawal';")"
remaining="$(psql "$DATABASE_URL" -At -v ON_ERROR_STOP=1 -c \
  "select available_balance from public.merchant_wallets where id=${WALLET_ID};")"
if [[ "$successes" != 1 || "$remaining" != 0 ]]; then
  printf 'FAIL: successes=%s remaining_balance=%s\n' "$successes" "$remaining" >&2
  exit 1
fi
printf 'PASS: exactly one of two concurrent withdrawals succeeded; remaining_balance=%s\n' "$remaining"
