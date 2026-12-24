import { describe, expect, it } from "vitest";
import {
  DEFAULT_RETURN_WINDOW_DAYS,
  applyEarningOnce,
  canCreditDeliveredOrder,
  canWithdrawWalletEntry,
  configuredReturnWindowDays,
  isReturnWindowElapsed,
  isSystemConfirmedPayment,
  nextMerchantStatus,
  walletBucketForPayment,
} from "./merchantOrderPolicy.js";

describe("merchant order and earnings policy", () => {
  it("accepts only the next merchant transition", () => {
    expect(nextMerchantStatus("new", "accepted")).toBe("accepted");
    expect(nextMerchantStatus("new", "processing")).toBeNull();
    expect(nextMerchantStatus("accepted", "new")).toBeNull();
    expect(nextMerchantStatus("shipped", "delivered")).toBeNull();
    expect(nextMerchantStatus("shipped", "completed")).toBeNull();
    expect(nextMerchantStatus("shipped", "returned")).toBeNull();
  });

  it("rejects merchant completion without confirmed payment and leaves wallet unchanged", () => {
    const wallet = { available: 0, pending: 0, references: new Set<string>() };
    expect(nextMerchantStatus("shipped", "completed")).toBeNull();
    expect(canCreditDeliveredOrder({ status: "completed", paymentStatus: "pending", deliveredAt: new Date("2026-12-01T00:00:00Z"), now: new Date("2026-12-20T00:00:00Z") })).toBe(false);
    expect(applyEarningOnce(wallet, { reference: "order:1:earning", amount: 100, paymentStatus: "pending" })).toBe(false);
    expect(wallet).toMatchObject({ available: 0, pending: 0 });
  });

  it("rejects jumps and backward transitions", () => {
    expect(nextMerchantStatus("new", "ready_to_ship")).toBeNull();
    expect(nextMerchantStatus("processing", "accepted")).toBeNull();
    expect(nextMerchantStatus("ready_to_ship", "delivered")).toBeNull();
  });

  it("credits one qualifying order only once", () => {
    const wallet = { available: 0, pending: 0, references: new Set<string>() };
    const input = { reference: "order:9:earning", amount: 125, paymentStatus: "paid" };
    expect(canCreditDeliveredOrder({ status: "delivered", paymentStatus: "paid", deliveredAt: new Date("2026-12-01T00:00:00Z"), now: new Date("2026-12-16T00:00:00Z") })).toBe(true);
    expect(applyEarningOnce(wallet, input)).toBe(true);
    expect(applyEarningOnce(wallet, input)).toBe(false);
    expect(wallet).toMatchObject({ available: 125, pending: 0 });
  });

  it("does not treat pending payment as confirmed and keeps demo funds pending", () => {
    expect(isSystemConfirmedPayment("pending")).toBe(false);
    expect(isSystemConfirmedPayment("paid")).toBe(true);
    expect(isSystemConfirmedPayment("simulated")).toBe(true);
    expect(walletBucketForPayment("paid")).toBe("available");
    expect(walletBucketForPayment("simulated")).toBe("pending");
    expect(walletBucketForPayment("pending")).toBeNull();
  });

  it("uses a 14-day default return window and allows configuration", () => {
    expect(DEFAULT_RETURN_WINDOW_DAYS).toBe(14);
    expect(configuredReturnWindowDays(undefined)).toBe(14);
    expect(configuredReturnWindowDays("21")).toBe(21);
    expect(configuredReturnWindowDays("-1")).toBe(14);
    const deliveredAt = new Date("2026-12-01T00:00:00.000Z");
    expect(isReturnWindowElapsed(deliveredAt, new Date("2026-12-14T23:59:59.999Z"), 14)).toBe(false);
    expect(isReturnWindowElapsed(deliveredAt, new Date("2026-12-15T00:00:00.000Z"), 14)).toBe(true);
  });

  it("does not allow simulated wallet entries to qualify for withdrawal", () => {
    const wallet = { available: 0, pending: 0, references: new Set<string>() };
    expect(applyEarningOnce(wallet, { reference: "order:10:earning", amount: 150, paymentStatus: "simulated" })).toBe(true);
    expect(wallet).toMatchObject({ available: 0, pending: 150 });
    expect(canWithdrawWalletEntry({ simulated: true })).toBe(false);
    expect(canWithdrawWalletEntry({ simulated: false })).toBe(true);
    expect(canWithdrawWalletEntry({})).toBe(true);
  });
});
