-- Demo payment is a system-controlled state, never a merchant-editable order field.
DO $$
DECLARE
  constraint_name text;
BEGIN
  SELECT c.conname INTO constraint_name
  FROM pg_constraint c
  JOIN pg_class t ON t.oid = c.conrelid
  JOIN pg_namespace n ON n.oid = t.relnamespace
  WHERE n.nspname = 'public'
    AND t.relname = 'merchant_orders'
    AND c.contype = 'c'
    AND pg_get_constraintdef(c.oid) LIKE '%payment_status%';

  IF constraint_name IS NOT NULL THEN
    EXECUTE format('ALTER TABLE public.merchant_orders DROP CONSTRAINT %I', constraint_name);
  END IF;
END $$;

ALTER TABLE public.merchant_orders
  ADD CONSTRAINT merchant_orders_payment_status_check
  CHECK (payment_status IN ('pending','paid','simulated','refunded','failed'));

COMMENT ON COLUMN public.merchant_orders.payment_status IS
  'System-controlled payment state. simulated is demo-only and cannot fund a real payout.';
