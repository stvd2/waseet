import { describe, expect, it } from "vitest";
import { buildMonthlyWalletData, filterWalletTransactions, walletTransactionsToCsv, type WalletTransactionRecord } from "./merchantWallet";

const transactions: WalletTransactionRecord[] = [
  { id: 1, type: "earning", amount: 500, balanceAfter: 500, description: "أرباح الطلب #10", createdAt: "2026-01-12T10:00:00.000Z" },
  { id: 2, type: "withdrawal", amount: 200, balanceAfter: 300, description: "حجز طلب السحب #4", createdAt: "2026-01-20T10:00:00.000Z" },
  { id: 3, type: "earning", amount: 750, balanceAfter: 1050, description: "أرباح الطلب #11", createdAt: "2026-02-04T10:00:00.000Z" },
];

describe("merchant wallet logic", () => {
  it("filters by type, description, id and amount", () => {
    expect(filterWalletTransactions(transactions, "", "earning")).toHaveLength(2);
    expect(filterWalletTransactions(transactions, "السحب", "all")).toHaveLength(1);
    expect(filterWalletTransactions(transactions, "11", "all")[0].amount).toBe(750);
    expect(filterWalletTransactions(transactions, "200", "withdrawal")).toHaveLength(1);
  });

  it("aggregates earnings and withdrawals by month within the selected range", () => {
    const data = buildMonthlyWalletData(transactions, "2026-01-01", "2026-02-28");
    expect(data).toHaveLength(2);
    expect(data[0]).toMatchObject({ earnings: 500, withdrawals: 200, net: 300 });
    expect(data[1]).toMatchObject({ earnings: 750, withdrawals: 0, net: 750 });
  });

  it("rejects invalid date ranges and caps long ranges", () => {
    expect(buildMonthlyWalletData(transactions, "2026-03-01", "2026-01-01")).toEqual([]);
    expect(buildMonthlyWalletData([], "2020-01-01", "2026-01-01")).toHaveLength(24);
  });

  it("exports Arabic CSV with a UTF-8 BOM and escaped cells", () => {
    const csv = walletTransactionsToCsv([{ ...transactions[0], description: 'أرباح "مميزة"' }], "أرباح", "أرباح");
    expect(csv.charCodeAt(0)).toBe(0xfeff);
    expect(csv).toContain('"أرباح ""مميزة"""');
    expect(csv).toContain("رقم المعاملة");
  });
});
