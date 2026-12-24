export const MERCHANT_ORDER_STATUSES = [
  "new",
  "accepted",
  "processing",
  "ready_to_ship",
  "shipped",
  "delivered",
  "returned",
  "completed",
  "cancelled",
] as const;

export type MerchantOrderStatus = (typeof MERCHANT_ORDER_STATUSES)[number];
export type PaymentStatus = "pending" | "paid" | "simulated" | "refunded" | "failed";

const MERCHANT_TRANSITIONS: Record<MerchantOrderStatus, MerchantOrderStatus | null> = {
  new: "accepted",
  accepted: "processing",
  processing: "ready_to_ship",
  ready_to_ship: "shipped",
  shipped: null,
  delivered: null,
  returned: null,
  completed: null,
  cancelled: null,
};

export const DEFAULT_RETURN_WINDOW_DAYS = 14;

export function nextMerchantStatus(current: string, requested: string): MerchantOrderStatus | null {
  const next = MERCHANT_TRANSITIONS[current as MerchantOrderStatus];
  return next === requested ? next : null;
}

export function isSystemConfirmedPayment(paymentStatus: string): paymentStatus is "paid" | "simulated" {
  return paymentStatus === "paid" || paymentStatus === "simulated";
}

export function isReturnWindowElapsed(deliveredAt: Date | null | undefined, now = new Date(), days = configuredReturnWindowDays()): boolean {
  if (!deliveredAt || !Number.isFinite(days) || days < 0) return false;
  return now.getTime() >= deliveredAt.getTime() + days * 24 * 60 * 60 * 1000;
}

export function configuredReturnWindowDays(value = process.env.MERCHANT_RETURN_WINDOW_DAYS): number {
  if (value === undefined || value.trim() === "") return DEFAULT_RETURN_WINDOW_DAYS;
  const days = Number(value);
  return Number.isInteger(days) && days >= 0 && days <= 90 ? days : DEFAULT_RETURN_WINDOW_DAYS;
}

export function walletBucketForPayment(paymentStatus: string): "available" | "pending" | null {
  if (paymentStatus === "paid") return "available";
  if (paymentStatus === "simulated") return "pending";
  return null;
}

export function isSimulatedWalletEntry(metadata: unknown): boolean {
  return !!metadata && typeof metadata === "object" && (metadata as Record<string, unknown>).simulated === true;
}

export function canWithdrawWalletEntry(metadata: unknown): boolean {
  return !isSimulatedWalletEntry(metadata);
}

export function canCreditDeliveredOrder(input: {
  status: string;
  paymentStatus: string;
  deliveredAt?: Date | null;
  now?: Date;
  returnWindowDays?: number;
}): boolean {
  return input.status === "delivered"
    && isSystemConfirmedPayment(input.paymentStatus)
    && isReturnWindowElapsed(input.deliveredAt, input.now, input.returnWindowDays ?? configuredReturnWindowDays());
}

export function applyEarningOnce(state: { available: number; pending: number; references: Set<string> }, input: { reference: string; amount: number; paymentStatus: string }): boolean {
  if (state.references.has(input.reference) || input.amount <= 0) return false;
  const bucket = walletBucketForPayment(input.paymentStatus);
  if (!bucket) return false;
  state.references.add(input.reference);
  if (bucket === "available") state.available += input.amount;
  else state.pending += input.amount;
  return true;
}
