export type WalletTransactionRecord = {
  id: number;
  type: string;
  amount: number;
  balanceAfter: number;
  description: string;
  createdAt: string;
};

export type WalletMonth = {
  key: string;
  month: string;
  earnings: number;
  withdrawals: number;
  net: number;
};

export function filterWalletTransactions(
  transactions: WalletTransactionRecord[],
  search: string,
  type: "all" | "earning" | "withdrawal" | "adjustment",
) {
  const normalizedSearch = search.trim().toLowerCase();
  return transactions.filter(transaction => {
    const matchesType = type === "all" || transaction.type === type;
    const matchesSearch = `${transaction.description} ${transaction.id} ${transaction.amount}`.toLowerCase().includes(normalizedSearch);
    return matchesType && matchesSearch;
  });
}

export function buildMonthlyWalletData(transactions: WalletTransactionRecord[], from: string, to: string): WalletMonth[] {
  const start = new Date(`${from}T00:00:00`);
  const end = new Date(`${to}T00:00:00`);
  if (Number.isNaN(start.getTime()) || Number.isNaN(end.getTime()) || start > end) return [];
  const rangeStart = new Date(start);
  const rangeEnd = new Date(`${to}T23:59:59.999`);
  start.setDate(1);
  end.setDate(1);
  const monthCount = Math.min(24, Math.max(1, (end.getFullYear() - start.getFullYear()) * 12 + end.getMonth() - start.getMonth() + 1));
  const months = Array.from({ length: monthCount }, (_, index) => {
    const date = new Date(start);
    date.setMonth(start.getMonth() + index);
    return { key: `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, "0")}`, month: date.toLocaleDateString("ar-SA", { month: "short" }), earnings: 0, withdrawals: 0, net: 0 };
  });
  const monthMap = new Map(months.map(month => [month.key, month]));
  for (const transaction of transactions) {
    const date = new Date(transaction.createdAt);
    if (Number.isNaN(date.getTime()) || date < rangeStart || date > rangeEnd) continue;
    const month = monthMap.get(`${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, "0")}`);
    if (!month) continue;
    if (transaction.type === "earning") {
      month.earnings += transaction.amount;
      month.net += transaction.amount;
    } else {
      month.withdrawals += transaction.amount;
      month.net -= transaction.amount;
    }
  }
  return months;
}

export function walletTransactionsToCsv(transactions: WalletTransactionRecord[], search: string, type: string) {
  const csvCell = (value: unknown) => `"${String(value ?? "").replace(/"/g, '""')}"`;
  const rows = [
    ["سجل معاملات المحفظة - نَسْج"],
    ["تاريخ التصدير", new Date().toLocaleString("ar-SA")],
    ["البحث", search || "بدون بحث"],
    ["الفلتر", type],
    [],
    ["رقم المعاملة", "التاريخ", "الوصف", "النوع", "المبلغ", "الرصيد بعد الحركة"],
    ...transactions.map(transaction => [String(transaction.id), new Date(transaction.createdAt).toLocaleString("ar-SA"), transaction.description, transaction.type === "earning" ? "إضافة أرباح" : transaction.type === "withdrawal" ? "سحب" : "تسوية", `${transaction.type === "earning" ? "" : "-"}${transaction.amount} ر.س`, `${transaction.balanceAfter} ر.س`]),
  ];
  return `\uFEFF${rows.map(row => row.map(csvCell).join(",")).join("\r\n")}`;
}
