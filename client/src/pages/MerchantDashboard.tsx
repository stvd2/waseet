import { useEffect, useMemo, useRef, useState } from "react";
import { startLogin } from "@/const";
import { buildMonthlyWalletData, filterWalletTransactions, walletTransactionsToCsv } from "@/lib/merchantWallet";
import {
  Area,
  AreaChart,
  Bar,
  BarChart,
  CartesianGrid,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from "recharts";
import {
  Bell,
  Box,
  ChevronLeft,
  ChevronRight,
  CircleDollarSign,
  ClipboardList,
  LayoutDashboard,
  LogOut,
  Menu,
  Moon,
  Package,
  Plus,
  Search,
  ShoppingBag,
  Sparkles,
  Store,
  TrendingUp,
  Truck,
  Users,
  Wallet,
  X,
  Sun,
} from "lucide-react";

type Section = "الرئيسية" | "الطلبات" | "المنتجات" | "المخزون" | "المبيعات";

type Order = {
  id: string;
  customer: string;
  product: string;
  date: string;
  amount: number;
  status: "جديد" | "قيد التجهيز" | "تم الشحن" | "مكتمل";
};

type LiveProduct = { id: number; merchantProductId: number; title: string; categoryId: number; price: number; imageUrls: string[]; visible: boolean; enabled: boolean };
type MerchantNotification = { id: number; eventType: string; subject: string; body: string; readAt: string | null; createdAt: string; orderId: number | null };
type ShippingData = { shipment: { carrier: string; trackingNumber: string; status: string; estimatedDelivery: string | null; lastEvent: string } | null; events: Array<{ id: number; status: string; description: string; location: string; occurredAt: string }> };
type ReportData = { period: { from: string; to: string; days: number }; kpis: { orders: number; completedOrders: number; cancelledOrders: number; grossSales: number; shippingRevenue: number; commissions: number; netSales: number; averageOrderValue: number; conversionRate: number; availableInventory: number; lowStock: number }; dailySales: Array<{ date: string; label: string; sales: number; orders: number }>; topProducts: Array<{ productTitle: string; quantity: number; sales: number }>; categorySales: Array<{ name: string; sales: number; quantity: number; percentage: number }>; statusCounts: Record<string, number>; paymentCounts: Record<string, number> };
type WalletData = { id: number; currency: string; availableBalance: number; pendingBalance: number; lifetimeEarnings: number; totalWithdrawn: number };
type WalletTransaction = { id: number; type: string; amount: number; balanceAfter: number; description: string; createdAt: string };
type Payout = { id: number; amount: number; netAmount: number; method: string; status: string; accountReference: string; createdAt: string };
type DashboardData = {
  metrics: { products: number; activeProducts: number; orders: number; pendingOrders: number; sales: number; commission: number; net: number; inventoryUnits: number; lowStock: number };
  salesByDay: Array<{ day: string; sales: number; orders: number }>;
  products: { total: number; visible: number };
  sampleRequests: { total: number; byStatus: Record<string, number> };
  recentActivity: Array<{ id: number; productName: string; productImage: string; customerName: string; status: string; createdAt: string }>;
  orders: Array<{ id: number; customerName: string; subtotal: number; status: string; createdAt: string; items: Array<{ productTitle: string }> }>;
  capabilities: { sales: boolean; inventory: boolean; orders: boolean };
};

const salesData = [
  { day: "السبت", sales: 4200, orders: 18 },
  { day: "الأحد", sales: 5600, orders: 24 },
  { day: "الاثنين", sales: 4800, orders: 21 },
  { day: "الثلاثاء", sales: 7200, orders: 31 },
  { day: "الأربعاء", sales: 6500, orders: 28 },
  { day: "الخميس", sales: 8400, orders: 36 },
  { day: "الجمعة", sales: 9800, orders: 42 },
];

const categoryData = [
  { name: "فساتين", value: 42 },
  { name: "عبايات", value: 28 },
  { name: "قمصان", value: 18 },
  { name: "إكسسوارات", value: 12 },
];

const initialOrders: Order[] = [
  { id: "NSJ-1048", customer: "سارة العتيبي", product: "فستان لينن بلون الرمل", date: "اليوم، 10:42 ص", amount: 349, status: "جديد" },
  { id: "NSJ-1047", customer: "ريم الحربي", product: "عباية ندى المطرزة", date: "اليوم، 09:18 ص", amount: 520, status: "قيد التجهيز" },
  { id: "NSJ-1046", customer: "نوف القحطاني", product: "قميص قطني واسع", date: "أمس، 06:30 م", amount: 185, status: "تم الشحن" },
  { id: "NSJ-1045", customer: "ليان محمد", product: "حقيبة كتف جلدية", date: "أمس، 02:11 م", amount: 275, status: "مكتمل" },
];

const fallbackProducts = [
  { name: "فستان لينن بلون الرمل", category: "فساتين", price: 349, stock: 34, sales: 128, image: "/catalog/linen-dress.jpg" },
  { name: "عباية ندى المطرزة", category: "عبايات", price: 520, stock: 8, sales: 96, image: "/catalog/abaya.jpg" },
  { name: "قميص قطني واسع", category: "قمصان", price: 185, stock: 21, sales: 74, image: "/catalog/cotton-shirt.jpg" },
];

const navItems: { label: Section; icon: typeof LayoutDashboard }[] = [
  { label: "الرئيسية", icon: LayoutDashboard },
  { label: "الطلبات", icon: ClipboardList },
  { label: "المنتجات", icon: ShoppingBag },
  { label: "المخزون", icon: Package },
  { label: "المبيعات", icon: TrendingUp },
];

const statusStyles: Record<Order["status"], string> = {
  جديد: "bg-[#fff4df] text-[#a16207]",
  "قيد التجهيز": "bg-[#eaf1ff] text-[#315f9f]",
  "تم الشحن": "bg-[#e9f8f1] text-[#18744d]",
  مكتمل: "bg-[#f0eefb] text-[#6253a3]",
};

function formatCurrency(value: number) {
  return new Intl.NumberFormat("ar-SA", { maximumFractionDigits: 0 }).format(value);
}

export default function MerchantDashboard() {
  const [activeSection, setActiveSection] = useState<Section>("الرئيسية");
  const [sidebarOpen, setSidebarOpen] = useState(false);
  const [collapsed, setCollapsed] = useState(false);
  const [orders, setOrders] = useState(initialOrders);
  const [search, setSearch] = useState("");
  const [orderStatusFilter, setOrderStatusFilter] = useState<"all" | Order["status"]>("all");
  const [orderSyncing, setOrderSyncing] = useState(false);
  const [orderLiveNotice, setOrderLiveNotice] = useState("");
  const [browserNotificationsEnabled, setBrowserNotificationsEnabled] = useState(() => typeof Notification !== "undefined" && Notification.permission === "granted");
  const [authenticated, setAuthenticated] = useState<boolean | null>(null);
  const [liveProducts, setLiveProducts] = useState<LiveProduct[]>([]);
  const [productSearch, setProductSearch] = useState("");
  const [productSavingId, setProductSavingId] = useState<number | null>(null);
  const [productNotice, setProductNotice] = useState("");
  const [dashboard, setDashboard] = useState<DashboardData | null>(null);
  const [apiError, setApiError] = useState("");
  const [shippingOrderId, setShippingOrderId] = useState<string | null>(null);
  const [shipping, setShipping] = useState<ShippingData | null>(null);
  const [shippingForm, setShippingForm] = useState({ carrier: "", trackingNumber: "", status: "pending", estimatedDelivery: "", description: "", location: "" });
  const [shippingSaving, setShippingSaving] = useState(false);
  const [unreadNotifications, setUnreadNotifications] = useState(0);
  const [notifications, setNotifications] = useState<MerchantNotification[]>([]);
  const [notificationsOpen, setNotificationsOpen] = useState(false);
  const [notificationsLoading, setNotificationsLoading] = useState(false);
  const [reports, setReports] = useState<ReportData | null>(null);
  const [reportFrom, setReportFrom] = useState("");
  const [reportTo, setReportTo] = useState("");
  const [reportsLoading, setReportsLoading] = useState(false);
  const [salesRange, setSalesRange] = useState<"7" | "30">("7");
  const [wallet, setWallet] = useState<WalletData | null>(null);
  const [walletTransactions, setWalletTransactions] = useState<WalletTransaction[]>([]);
  const [payouts, setPayouts] = useState<Payout[]>([]);
  const [payoutOpen, setPayoutOpen] = useState(false);
  const [payoutSaving, setPayoutSaving] = useState(false);
  const [payoutError, setPayoutError] = useState("");
  const [payoutForm, setPayoutForm] = useState({ amount: "", method: "bank_transfer", accountName: "", accountReference: "" });
  const [walletFrom, setWalletFrom] = useState(() => { const date = new Date(); date.setDate(1); date.setMonth(date.getMonth() - 5); return date.toISOString().slice(0, 10); });
  const [walletTo, setWalletTo] = useState(() => new Date().toISOString().slice(0, 10));
  const [walletRefreshing, setWalletRefreshing] = useState(false);
  const [dataLoading, setDataLoading] = useState(true);
  const [walletNotice, setWalletNotice] = useState("");
  const [darkMode, setDarkMode] = useState(() => typeof window !== "undefined" && window.localStorage.getItem("nasj-merchant-dark-mode") === "true");
  const [transactionSearch, setTransactionSearch] = useState("");
  const [transactionType, setTransactionType] = useState<"all" | "earning" | "withdrawal" | "adjustment">("all");
  const latestWalletTransactionId = useRef<number | null>(null);
  const latestOrderId = useRef<number | null>(null);

  const normalizeOrders = (items: DashboardData["orders"]): Order[] => items.map(order => ({
    id: String(order.id), customer: order.customerName, product: order.items.map(item => item.productTitle).join("، ") || "طلب متجر",
    date: new Date(order.createdAt).toLocaleString("ar-SA"), amount: order.subtotal,
    status: ["shipped", "delivered"].includes(order.status) ? "تم الشحن" : ["completed"].includes(order.status) ? "مكتمل" : order.status === "new" ? "جديد" : "قيد التجهيز",
  }));

  useEffect(() => {
    setDataLoading(true);
    Promise.resolve()
      .then(async () => {
        const sessionResponse = await fetch("/api/merchant/session", { credentials: "include", cache: "no-store" });
        const session = await sessionResponse.json() as { authenticated?: boolean };
        setAuthenticated(Boolean(session.authenticated));
        if (!session.authenticated) return;
        const [dashboardResponse, productsResponse, notificationsResponse, reportsResponse, walletResponse, transactionsResponse, payoutsResponse] = await Promise.all([
          fetch("/api/merchant/dashboard", { credentials: "include", cache: "no-store" }),
          fetch("/api/merchant/products", { credentials: "include", cache: "no-store" }),
          fetch("/api/merchant/notifications", { credentials: "include", cache: "no-store" }),
          fetch("/api/merchant/reports", { credentials: "include", cache: "no-store" }),
          fetch("/api/merchant/wallet", { credentials: "include", cache: "no-store" }),
          fetch("/api/merchant/wallet/transactions", { credentials: "include", cache: "no-store" }),
          fetch("/api/merchant/payouts", { credentials: "include", cache: "no-store" }),
        ]);
        if (!dashboardResponse.ok || !productsResponse.ok || !notificationsResponse.ok || !reportsResponse.ok || !walletResponse.ok || !transactionsResponse.ok || !payoutsResponse.ok) throw new Error("تعذر تحميل بيانات لوحة التاجر");
        const nextDashboard = await dashboardResponse.json() as DashboardData;
        const nextProducts = await productsResponse.json() as LiveProduct[];
        const notificationSummary = await notificationsResponse.json() as { unread?: number; notifications?: MerchantNotification[] };
        const nextReports = await reportsResponse.json() as ReportData;
        const nextWallet = await walletResponse.json() as WalletData;
        const nextTransactions = await transactionsResponse.json() as WalletTransaction[];
        const nextPayouts = await payoutsResponse.json() as Payout[];
        setUnreadNotifications(notificationSummary.unread ?? 0);
        setNotifications(notificationSummary.notifications ?? []);
        setReports(nextReports);
        setReportFrom(nextReports.period.from);
        setReportTo(nextReports.period.to);
        setDashboard(nextDashboard);
        setLiveProducts(nextProducts);
        setWallet(nextWallet);
        setWalletTransactions(nextTransactions);
        latestWalletTransactionId.current = nextTransactions[0]?.id ?? null;
        setPayouts(nextPayouts);
        setOrders(normalizeOrders(nextDashboard.orders));
        latestOrderId.current = nextDashboard.orders[0]?.id ?? null;
      })
      .catch(error => setApiError(error instanceof Error ? error.message : "تعذر تحميل بيانات لوحة التاجر"))
      .finally(() => setDataLoading(false));
  }, []);

  const refreshLiveOrders = async () => {
    setOrderSyncing(true);
    try {
      const response = await fetch("/api/merchant/dashboard", { credentials: "include", cache: "no-store" });
      if (!response.ok) return;
      const nextDashboard = await response.json() as DashboardData;
      const nextOrders = normalizeOrders(nextDashboard.orders);
      const newestOrder = nextDashboard.orders[0];
      const newestOrderId = newestOrder ? Number(newestOrder.id) : null;
      const hasNewOrder = newestOrderId !== null && latestOrderId.current !== null && newestOrderId > latestOrderId.current;
      latestOrderId.current = newestOrderId ?? latestOrderId.current;
      setOrders(current => {
        const changed = current.length !== nextOrders.length || current.some((order, index) => order.id !== nextOrders[index]?.id || order.status !== nextOrders[index]?.status);
        if (changed || hasNewOrder) {
          const message = hasNewOrder ? "وصل طلب جديد إلى متجرك" : "تم تحديث حالات الطلبات مباشرة";
          setOrderLiveNotice(message);
          window.setTimeout(() => setOrderLiveNotice(""), 6000);
          if (hasNewOrder) {
            void loadNotifications();
            if (typeof Notification !== "undefined" && Notification.permission === "granted") new Notification("طلب جديد في نَسْج", { body: "طلب #" + newestOrderId + " من " + (newestOrder?.customerName ?? "عميل") });
          }
        }
        return nextOrders;
      });
      setDashboard(nextDashboard);
    } catch {
      // التحديث المباشر اختياري؛ تبقى البيانات الحالية معروضة عند انقطاع الشبكة
    } finally {
      setOrderSyncing(false);
    }
  };

  const loadNotifications = async () => {
    setNotificationsLoading(true);
    try {
      const response = await fetch("/api/merchant/notifications", { credentials: "include", cache: "no-store" });
      if (!response.ok) return;
      const data = await response.json() as { unread?: number; notifications?: MerchantNotification[] };
      setUnreadNotifications(data.unread ?? 0);
      setNotifications(data.notifications ?? []);
    } finally {
      setNotificationsLoading(false);
    }
  };

  const enableBrowserNotifications = async () => {
    if (typeof Notification === "undefined") return;
    const permission = await Notification.requestPermission();
    setBrowserNotificationsEnabled(permission === "granted");
  };

  const markNotificationRead = async (notification: MerchantNotification) => {
    if (notification.readAt) return;
    const response = await fetch(`/api/merchant/notifications/${notification.id}/read`, { method: "PATCH", credentials: "include", headers: { "Content-Type": "application/json" }, body: "{}" });
    if (!response.ok) return;
    setNotifications(items => items.map(item => item.id === notification.id ? { ...item, readAt: new Date().toISOString() } : item));
    setUnreadNotifications(value => Math.max(0, value - 1));
  };

  const refreshReports = async () => {
    setReportsLoading(true);
    const query = reportFrom && reportTo ? `?from=${encodeURIComponent(reportFrom)}&to=${encodeURIComponent(reportTo)}` : "";
    const response = await fetch(`/api/merchant/reports${query}`, { credentials: "include", cache: "no-store" });
    if (response.ok) setReports(await response.json() as ReportData);
    setReportsLoading(false);
  };

  const refreshSalesRange = async (range: "7" | "30") => {
    const to = new Date(); const from = new Date(to); from.setDate(from.getDate() - (Number(range) - 1));
    setReportsLoading(true);
    const response = await fetch(`/api/merchant/reports?from=${from.toISOString().slice(0, 10)}&to=${to.toISOString().slice(0, 10)}`, { credentials: "include", cache: "no-store" });
    if (response.ok) setReports(await response.json() as ReportData);
    setReportsLoading(false);
  };

  const saveProductSettings = async (product: LiveProduct) => {
    setProductSavingId(product.merchantProductId);
    const response = await fetch(`/api/merchant/products/${product.merchantProductId}`, { method: "PATCH", credentials: "include", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ price: product.price, enabled: product.enabled }) });
    if (response.ok) {
      setProductNotice(`تم حفظ إعدادات «${product.title}»`);
      window.setTimeout(() => setProductNotice(""), 4000);
    } else {
      setApiError("تعذر حفظ إعدادات المنتج");
    }
    setProductSavingId(null);
  };

  const submitPayout = async () => {
    setPayoutError("");
    setPayoutSaving(true);
    const response = await fetch("/api/merchant/payouts", { method: "POST", credentials: "include", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ ...payoutForm, amount: Number(payoutForm.amount) }) });
    const data = await response.json() as Payout & { error?: string };
    if (!response.ok) { setPayoutError(data.error ?? "تعذر إنشاء طلب السحب"); setPayoutSaving(false); return; }
    setPayouts(items => [data, ...items]);
    setWallet(current => current ? { ...current, availableBalance: current.availableBalance - data.amount } : current);
    setPayoutForm({ amount: "", method: "bank_transfer", accountName: "", accountReference: "" });
    setPayoutOpen(false);
    setPayoutSaving(false);
  };

  const logoutMerchant = async () => {
    await fetch("/api/merchant/logout", {
      method: "POST",
      credentials: "include",
      headers: { "Content-Type": "application/json" },
      body: "{}",
    }).catch(() => undefined);
    window.location.href = "/merchant";
  };

  const refreshWallet = async () => {
    setWalletRefreshing(true);
    try {
      const [walletResponse, transactionsResponse, payoutsResponse] = await Promise.all([
        fetch("/api/merchant/wallet", { credentials: "include", cache: "no-store" }),
        fetch("/api/merchant/wallet/transactions", { credentials: "include", cache: "no-store" }),
        fetch("/api/merchant/payouts", { credentials: "include", cache: "no-store" }),
      ]);
      if (!walletResponse.ok || !transactionsResponse.ok || !payoutsResponse.ok) throw new Error("تعذر تحديث بيانات المحفظة");
      setWallet(await walletResponse.json() as WalletData);
      setWalletTransactions(await transactionsResponse.json() as WalletTransaction[]);
      setPayouts(await payoutsResponse.json() as Payout[]);
    } catch (error) {
      setApiError(error instanceof Error ? error.message : "تعذر تحديث بيانات المحفظة");
    } finally {
      setWalletRefreshing(false);
    }
  };

  useEffect(() => {
    if (authenticated !== true) return;
    const pollWalletTransactions = async () => {
      try {
        const [transactionsResponse, walletResponse] = await Promise.all([
          fetch("/api/merchant/wallet/transactions", { credentials: "include", cache: "no-store" }),
          fetch("/api/merchant/wallet", { credentials: "include", cache: "no-store" }),
        ]);
        if (!transactionsResponse.ok || !walletResponse.ok) return;
        const nextTransactions = await transactionsResponse.json() as WalletTransaction[];
        const nextWallet = await walletResponse.json() as WalletData;
        const newest = nextTransactions[0];
        const isNewTransaction = newest && latestWalletTransactionId.current !== null && newest.id !== latestWalletTransactionId.current;
        latestWalletTransactionId.current = newest?.id ?? latestWalletTransactionId.current;
        setWalletTransactions(nextTransactions);
        setWallet(nextWallet);
        if (isNewTransaction) {
          const message = newest.type === "earning" ? `تم اعتماد أرباح جديدة بقيمة ${formatCurrency(newest.amount)} ر.س` : `تم تسجيل حركة مالية بقيمة ${formatCurrency(newest.amount)} ر.س`;
          setWalletNotice(message);
          window.setTimeout(() => setWalletNotice(""), 7000);
          if ("Notification" in window && Notification.permission === "granted") new Notification("تحديث محفظة نَسْج", { body: message });
        }
      } catch {
        // polling is best-effort; the manual refresh remains available to the merchant
      }
    };
    const interval = window.setInterval(pollWalletTransactions, 15000);
    return () => window.clearInterval(interval);
  }, [authenticated]);

  useEffect(() => {
    window.localStorage.setItem("nasj-merchant-dark-mode", String(darkMode));
  }, [darkMode]);

  const printEarningsReport = () => {
    if (!wallet) return;
    const escapeHtml = (value: unknown) => String(value ?? "").replace(/[&<>'"]/g, character => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", "'": "&#39;", '"': "&quot;" })[character] ?? character);
    const transactionRows = walletTransactions.map(transaction => `<tr><td>${escapeHtml(new Date(transaction.createdAt).toLocaleDateString("ar-SA"))}</td><td>${escapeHtml(transaction.description)}</td><td>${transaction.type === "earning" ? "إضافة أرباح" : "سحب أو تسوية"}</td><td class="${transaction.type === "earning" ? "positive" : "negative"}">${transaction.type === "earning" ? "+" : "-"}${escapeHtml(formatCurrency(transaction.amount))} ر.س</td><td>${escapeHtml(formatCurrency(transaction.balanceAfter))} ر.س</td></tr>`).join("");
    const payoutRows = payouts.map(payout => `<tr><td>#${escapeHtml(payout.id)}</td><td>${escapeHtml(new Date(payout.createdAt).toLocaleDateString("ar-SA"))}</td><td>${escapeHtml(payout.method === "bank_transfer" ? "تحويل بنكي" : payout.method === "stc_pay" ? "STC Pay" : "PayPal")}</td><td>${escapeHtml(formatCurrency(payout.amount))} ر.س</td><td>${escapeHtml(payout.status === "paid" ? "تم التحويل" : payout.status === "pending" ? "قيد المراجعة" : payout.status === "approved" ? "تمت الموافقة" : payout.status === "processing" ? "قيد المعالجة" : payout.status === "rejected" ? "مرفوض" : "ملغى")}</td></tr>`).join("");
    const reportWindow = window.open("", "_blank", "width=1000,height=760");
    if (!reportWindow) return;
    reportWindow.document.write(`<!doctype html><html lang="ar" dir="rtl"><head><meta charset="utf-8"><title>تقرير أرباح التاجر - نَسْج</title><style>body{font-family:Arial,sans-serif;color:#20352d;margin:40px;line-height:1.7}h1{margin:0;color:#173d33}h2{margin-top:30px;font-size:18px;border-bottom:2px solid #d9e9cf;padding-bottom:6px}.meta{color:#789086;font-size:12px}.summary{display:grid;grid-template-columns:repeat(4,1fr);gap:12px;margin:24px 0}.card{border:1px solid #dce9df;border-radius:10px;padding:14px;background:#f7fbf7}.label{font-size:12px;color:#789086}.value{display:block;font-size:20px;font-weight:bold;margin-top:5px}table{border-collapse:collapse;width:100%;font-size:12px}th,td{border-bottom:1px solid #e7eee8;padding:9px;text-align:right}th{background:#f1f7f2;color:#557165}.positive{color:#2f7657;font-weight:bold}.negative{color:#bd6549;font-weight:bold}.print{background:#173d33;color:white;border:0;border-radius:7px;padding:10px 18px;font-size:14px;cursor:pointer}@media print{body{margin:18px}.print{display:none}.summary{gap:7px}.card{padding:8px}}</style></head><body><button class="print" onclick="window.print()">طباعة التقرير</button><h1>تقرير أرباح التاجر</h1><div class="meta">منصة نَسْج · تاريخ الإصدار: ${escapeHtml(new Date().toLocaleString("ar-SA"))}</div><div class="summary"><div class="card"><span class="label">الرصيد المتاح</span><span class="value">${escapeHtml(formatCurrency(wallet.availableBalance))} ر.س</span></div><div class="card"><span class="label">الرصيد المعلّق</span><span class="value">${escapeHtml(formatCurrency(wallet.pendingBalance))} ر.س</span></div><div class="card"><span class="label">إجمالي الأرباح</span><span class="value">${escapeHtml(formatCurrency(wallet.lifetimeEarnings))} ر.س</span></div><div class="card"><span class="label">إجمالي المسحوبات</span><span class="value">${escapeHtml(formatCurrency(wallet.totalWithdrawn))} ر.س</span></div></div><h2>سجل الحركات المالية</h2><table><thead><tr><th>التاريخ</th><th>الوصف</th><th>النوع</th><th>المبلغ</th><th>الرصيد بعد الحركة</th></tr></thead><tbody>${transactionRows || "<tr><td colspan=\"5\">لا توجد حركات مالية</td></tr>"}</tbody></table><h2>طلبات السحب</h2><table><thead><tr><th>الطلب</th><th>التاريخ</th><th>الطريقة</th><th>المبلغ</th><th>الحالة</th></tr></thead><tbody>${payoutRows || "<tr><td colspan=\"5\">لا توجد طلبات سحب</td></tr>"}</tbody></table><script>window.onload=()=>setTimeout(()=>window.print(),250)</script></body></html>`);
    reportWindow.document.close();
  };

  const exportEarningsPdf = () => {
    printEarningsReport();
  };

  const printCurrentPage = () => {
    window.print();
  };

  const exportEarningsExcel = () => {
    if (!wallet) return;
    const csvCell = (value: unknown) => `"${String(value ?? "").replace(/"/g, '""')}"`;
    const rows: string[][] = [
      ["تقرير أرباح التاجر - نَسْج"],
      ["تاريخ الإصدار", new Date().toLocaleString("ar-SA")],
      [],
      ["ملخص المحفظة"],
      ["الرصيد المتاح", `${wallet.availableBalance} ر.س`],
      ["الرصيد المعلّق", `${wallet.pendingBalance} ر.س`],
      ["إجمالي الأرباح", `${wallet.lifetimeEarnings} ر.س`],
      ["إجمالي المسحوبات", `${wallet.totalWithdrawn} ر.س`],
      [],
      ["الحركات المالية"],
      ["التاريخ", "الوصف", "النوع", "المبلغ", "الرصيد بعد الحركة"],
      ...walletTransactions.map(transaction => [new Date(transaction.createdAt).toLocaleDateString("ar-SA"), transaction.description, transaction.type === "earning" ? "إضافة أرباح" : "سحب أو تسوية", `${transaction.type === "earning" ? "" : "-"}${transaction.amount} ر.س`, `${transaction.balanceAfter} ر.س`]),
      [],
      ["طلبات السحب"],
      ["رقم الطلب", "التاريخ", "الطريقة", "المبلغ", "الحالة"],
      ...payouts.map(payout => [String(payout.id), new Date(payout.createdAt).toLocaleDateString("ar-SA"), payout.method === "bank_transfer" ? "تحويل بنكي" : payout.method === "stc_pay" ? "STC Pay" : "PayPal", `${payout.amount} ر.س`, payout.status === "paid" ? "تم التحويل" : payout.status === "pending" ? "قيد المراجعة" : payout.status === "approved" ? "تمت الموافقة" : payout.status === "processing" ? "قيد المعالجة" : payout.status === "rejected" ? "مرفوض" : "ملغى"]),
    ];
    const csv = `\uFEFF${rows.map(row => row.map(csvCell).join(",")).join("\r\n")}`;
    const url = URL.createObjectURL(new Blob([csv], { type: "text/csv;charset=utf-8" }));
    const link = document.createElement("a");
    link.href = url;
    link.download = `nasj-earnings-report-${new Date().toISOString().slice(0, 10)}.csv`;
    document.body.appendChild(link);
    link.click();
    link.remove();
    URL.revokeObjectURL(url);
  };

  const exportTransactionsCsv = () => {
    const filterLabel = transactionType === "all" ? "كل المعاملات" : transactionType === "earning" ? "أرباح" : transactionType === "withdrawal" ? "سحب" : "تسوية";
    const csv = walletTransactionsToCsv(filteredWalletTransactions, transactionSearch, filterLabel);
    const url = URL.createObjectURL(new Blob([csv], { type: "text/csv;charset=utf-8" }));
    const link = document.createElement("a");
    link.href = url;
    link.download = `nasj-wallet-transactions-${new Date().toISOString().slice(0, 10)}.csv`;
    document.body.appendChild(link);
    link.click();
    link.remove();
    URL.revokeObjectURL(url);
  };

  const filteredOrders = useMemo(
    () => orders.filter(order => (orderStatusFilter === "all" || order.status === orderStatusFilter) && `${order.id} ${order.customer} ${order.product}`.toLowerCase().includes(search.toLowerCase())),
    [orders, search, orderStatusFilter],
  );

  const monthlyWalletData = useMemo(
    () => buildMonthlyWalletData(walletTransactions, walletFrom, walletTo),
    [walletTransactions, walletFrom, walletTo],
  );

  const latestBankPayout = payouts.find(payout => payout.method === "bank_transfer");
  const maskedBankAccount = latestBankPayout?.accountReference ? `•••• ${latestBankPayout.accountReference.slice(-4)}` : "لم تتم إضافة حساب بنكي بعد";
  const latestPayoutDate = payouts[0]?.createdAt ? new Date(payouts[0].createdAt).toLocaleDateString("ar-SA") : "لا توجد عمليات سحب";
  const filteredWalletTransactions = filterWalletTransactions(walletTransactions, transactionSearch, transactionType);

  const advanceOrder = async (id: string) => {
    const current = orders.find(order => order.id === id);
    if (!current) return;
    const nextStatus = current.status === "جديد" ? "processing" : current.status === "قيد التجهيز" ? "ready_to_ship" : null;
    if (!nextStatus) return;
    const response = await fetch(`/api/merchant/orders/${id}`, {
      method: "PATCH",
      credentials: "include",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ status: nextStatus }),
    });
    if (!response.ok) return;
    setOrders(items => items.map(order => order.id === id ? { ...order, status: nextStatus === "processing" ? "قيد التجهيز" : "تم الشحن" } : order));
  };

  const loadShipping = async (orderId: string) => {
    setShippingOrderId(orderId);
    const response = await fetch(`/api/merchant/orders/${orderId}/shipping`, { credentials: "include", cache: "no-store" });
    if (!response.ok) return;
    const data = await response.json() as ShippingData;
    setShipping(data);
    setShippingForm({ carrier: data.shipment?.carrier ?? "", trackingNumber: data.shipment?.trackingNumber ?? "", status: data.shipment?.status ?? "pending", estimatedDelivery: data.shipment?.estimatedDelivery?.slice(0, 10) ?? "", description: "", location: "" });
  };

  const saveShipping = async () => {
    if (!shippingOrderId) return;
    setShippingSaving(true);
    const response = await fetch(`/api/merchant/orders/${shippingOrderId}/shipping`, { method: "PATCH", credentials: "include", headers: { "Content-Type": "application/json" }, body: JSON.stringify(shippingForm) });
    if (response.ok) setShipping(await response.json() as ShippingData);
    setShippingSaving(false);
  };

  const visibleProducts = liveProducts.length ? liveProducts.map(product => ({
    name: product.title,
    category: `قسم ${product.categoryId}`,
    price: product.price,
    stock: 0,
    sales: 0,
    image: product.imageUrls[0] ?? "",
  })) : fallbackProducts;

  const darkModeStyles = ".theme-dark{background:#0f1b17!important;color:#e5eee8!important}.theme-dark [class*='bg-white']{background:#172a23!important}.theme-dark [class*='bg-[#f7f8f6]'],.theme-dark [class*='bg-[#fbfcfb]'],.theme-dark [class*='bg-[#f4faf5]'],.theme-dark [class*='bg-[#f7faf7]']{background:#13241e!important}.theme-dark [class*='bg-[#e3f0df]'],.theme-dark [class*='bg-[#eaf7ed]'],.theme-dark [class*='bg-[#e6f4eb]']{background:#1c3a2d!important}.theme-dark [class*='border-[#e2e9e3]'],.theme-dark [class*='border-[#edf1ed]'],.theme-dark [class*='border-[#dce6df]'],.theme-dark [class*='border-[#dde6e0]']{border-color:#2b493d!important}.theme-dark [class*='text-[#1e2c27]'],.theme-dark [class*='text-[#20352d]'],.theme-dark [class*='text-[#35594c]']{color:#e5eee8!important}.theme-dark [class*='text-[#789086]'],.theme-dark [class*='text-[#82948a]'],.theme-dark [class*='text-[#8a9e93]'],.theme-dark [class*='text-[#9aaa9f]']{color:#9bb4a8!important}.theme-dark input,.theme-dark select{background:#172a23!important;border-color:#2b493d!important;color:#e5eee8!important}.theme-dark header{background:#0f1b17!important;border-color:#2b493d!important}.theme-dark article{box-shadow:0 4px 18px rgba(0,0,0,.18)!important}.theme-dark table thead{background:#13241e!important}.theme-dark [class*='hover:bg-[#f1faf3]']:hover{background:#244b3b!important}";

  if (authenticated === null) return <main dir="rtl" className="grid min-h-screen place-items-center bg-[#f7f8f6] text-[#4d675b]">جارٍ التحقق من صلاحيات التاجر…</main>;
  if (!authenticated) return <main dir="rtl" lang="ar" className="grid min-h-screen place-items-center bg-[#f7f8f6] px-4"><section className="w-full max-w-md rounded-2xl border border-[#e2e9e3] bg-white p-8 text-center shadow-sm"><div className="mx-auto grid h-14 w-14 place-items-center rounded-2xl bg-[#e6f4eb] text-[#3e8e68]"><Store size={25} /></div><h1 className="mt-5 text-2xl font-bold text-[#20352d]">تسجيل دخول التاجر مطلوب</h1><p className="mt-2 text-sm leading-6 text-[#789086]">هذه المساحة منفصلة عن إدارة المالك، ولا تعرض بيانات المتجر إلا بعد التحقق من حساب التاجر وصلاحياته.</p><button onClick={() => startLogin()} className="mt-6 inline-flex rounded-xl bg-[#173d33] px-5 py-3 text-sm font-semibold text-white">تسجيل الدخول</button></section></main>;

  return (
    <main dir="rtl" lang="ar" className={`min-h-screen ${darkMode ? "theme-dark" : "bg-[#f7f8f6] text-[#1e2c27]"}`}>
      {darkMode && <style>{darkModeStyles}</style>}
      {dataLoading && <div className="fixed inset-0 z-[60] grid place-items-center bg-[#f7f8f6]/80 px-4 backdrop-blur-[2px]"><div className="flex min-w-[220px] flex-col items-center rounded-2xl border border-[#dce9df] bg-white px-8 py-7 text-center shadow-xl"><span className="h-9 w-9 animate-spin rounded-full border-4 border-[#dce9df] border-t-[#3e8e68]" /><p className="mt-4 text-sm font-semibold text-[#35594c]">جارٍ جلب بيانات لوحة التاجر…</p><p className="mt-1 text-xs text-[#8a9e93]">يتم تحديث الرصيد والتقارير والطلبات</p></div></div>}
      <div className="flex min-h-screen">
        {sidebarOpen && <button aria-label="إغلاق القائمة" className="fixed inset-0 z-30 bg-[#183d32]/25 lg:hidden" onClick={() => setSidebarOpen(false)} />}
        <aside className={`fixed inset-y-0 right-0 z-40 flex w-[278px] flex-col border-l border-[#e3e9e4] bg-[#173d33] text-white transition-transform duration-300 lg:static lg:translate-x-0 ${sidebarOpen ? "translate-x-0" : "translate-x-full"} ${collapsed ? "lg:w-[88px]" : ""}`}>
          <div className="flex h-[88px] items-center justify-between border-b border-white/10 px-5">
            <div className={`flex items-center gap-3 ${collapsed ? "lg:mx-auto" : ""}`}>
              <div className="grid h-10 w-10 place-items-center rounded-xl bg-[#d9e9cf] text-[#173d33]"><Store size={21} /></div>
              {!collapsed && <div><p className="text-lg font-bold tracking-wide">نَسْج</p><p className="text-[11px] text-[#b9cec4]">لوحة التاجر</p></div>}
            </div>
            <button className="rounded-lg p-2 text-[#b9cec4] hover:bg-white/10 lg:hidden" onClick={() => setSidebarOpen(false)}><X size={19} /></button>
          </div>
          <div className="flex-1 space-y-7 overflow-y-auto px-3 py-6">
            <div>
              {!collapsed && <p className="mb-3 px-3 text-[11px] font-semibold tracking-widest text-[#8eafa1]">مساحة العمل</p>}
              <nav className="space-y-1.5">
                {navItems.map(item => { const Icon = item.icon; return <button key={item.label} onClick={() => { setActiveSection(item.label); setSidebarOpen(false); }} className={`flex w-full items-center gap-3 rounded-xl px-3 py-3 text-sm transition ${activeSection === item.label ? "bg-[#d9e9cf] font-bold text-[#173d33]" : "text-[#d5e4de] hover:bg-white/10"}`}><Icon size={19} />{!collapsed && <span>{item.label}</span>}{item.label === "الطلبات" && !collapsed && <span className="mr-auto rounded-full bg-[#e7ab67] px-2 py-0.5 text-[10px] font-bold text-[#173d33]">12</span>}</button>; })}
              </nav>
            </div>
            {!collapsed && <div><p className="mb-3 px-3 text-[11px] font-semibold tracking-widest text-[#8eafa1]">أدوات التاجر</p><nav className="space-y-1.5"><a href="/merchant?view=basic" className="flex w-full items-center gap-3 rounded-xl px-3 py-3 text-sm text-[#d5e4de] hover:bg-white/10"><Package size={19} />إدارة السلع</a><button onClick={() => setActiveSection("الطلبات")} className="flex w-full items-center gap-3 rounded-xl px-3 py-3 text-sm text-[#d5e4de] hover:bg-white/10"><Truck size={19} />الشحن والتوصيل</button><button onClick={() => setPayoutOpen(true)} className="flex w-full items-center gap-3 rounded-xl px-3 py-3 text-sm text-[#d5e4de] hover:bg-white/10"><Wallet size={19} />المحفظة والأرباح</button></nav></div>}
          </div>
          <div className="border-t border-white/10 p-3"><button onClick={() => void logoutMerchant()} className={`flex w-full items-center gap-3 rounded-xl p-3 text-sm text-[#d5e4de] hover:bg-white/10 ${collapsed ? "justify-center" : ""}`}><LogOut size={19} />{!collapsed && "تسجيل الخروج"}</button><button onClick={() => setCollapsed(value => !value)} className="mt-2 hidden w-full items-center justify-center rounded-xl p-2 text-[#8eafa1] hover:bg-white/10 lg:flex">{collapsed ? <ChevronLeft size={18} /> : <ChevronRight size={18} />}</button></div>
        </aside>

        <section className="min-w-0 flex-1">
          <header className="sticky top-0 z-20 flex h-[88px] items-center justify-between border-b border-[#e3e9e4] bg-[#f7f8f6]/95 px-4 backdrop-blur sm:px-7 lg:px-10">
            <div className="flex items-center gap-3"><button aria-label="فتح القائمة" className="rounded-xl border border-[#dde6e0] bg-white p-2.5 lg:hidden" onClick={() => setSidebarOpen(true)}><Menu size={20} /></button><div><p className="text-sm text-[#789086]">الاثنين، 21 ديسمبر 2026</p><h1 className="mt-1 text-xl font-bold sm:text-2xl">صباح الخير، سارة <span aria-hidden="true">👋</span></h1></div></div>
            <div className="flex items-center gap-2 sm:gap-4"><button onClick={() => setDarkMode(value => !value)} aria-label={darkMode ? "تفعيل المظهر الفاتح" : "تفعيل المظهر الداكن"} className="rounded-xl border border-[#dde6e0] bg-white p-2.5 text-[#496359] hover:border-[#aac4b6]">{darkMode ? <Sun size={17} /> : <Moon size={17} />}</button><button onClick={printCurrentPage} className="hidden rounded-xl border border-[#dde6e0] bg-white px-3 py-2.5 text-xs font-semibold text-[#496359] hover:border-[#aac4b6] sm:inline-flex">طباعة الصفحة</button><div className="relative"><button onClick={() => { setNotificationsOpen(value => !value); if (!notificationsOpen) void loadNotifications(); }} aria-expanded={notificationsOpen} aria-label={`الإشعارات${unreadNotifications ? `، ${unreadNotifications} غير مقروء` : ""}`} className="relative rounded-xl border border-[#dde6e0] bg-white p-2.5 text-[#496359] hover:border-[#aac4b6]"><Bell size={19} />{unreadNotifications > 0 && <span className="absolute -right-2 -top-2 min-w-5 rounded-full border-2 border-[#f7f8f6] bg-[#e7a45f] px-1 text-center text-[10px] font-bold text-[#173d33]">{unreadNotifications > 99 ? "99+" : unreadNotifications}</span>}</button>{notificationsOpen && <div role="dialog" aria-label="إشعارات التاجر" className="absolute left-0 top-12 z-50 w-[min(360px,calc(100vw-2rem))] overflow-hidden rounded-2xl border border-[#dce6df] bg-white text-right shadow-xl"><div className="flex items-center justify-between border-b border-[#edf1ed] px-4 py-3"><div><h3 className="text-sm font-bold text-[#20352d]">الإشعارات</h3><p className="mt-0.5 text-[11px] text-[#82948a]">{unreadNotifications ? `${unreadNotifications} إشعارات غير مقروءة` : "كل الإشعارات مقروءة"}</p></div><button onClick={() => void loadNotifications()} disabled={notificationsLoading} className="rounded-lg px-2 py-1 text-xs font-semibold text-[#4d8a70] hover:bg-[#f1faf3] disabled:opacity-50">{notificationsLoading ? "جارٍ…" : "تحديث"}</button></div><div className="max-h-80 overflow-y-auto">{notifications.slice(0, 8).map(notification => <button key={notification.id} onClick={() => void markNotificationRead(notification)} className={`block w-full border-b border-[#f0f3f0] px-4 py-3 text-right transition hover:bg-[#f7fbf7] ${notification.readAt ? "bg-white" : "bg-[#f4faf5]"}`}><div className="flex items-start gap-2"><span className={`mt-1.5 h-2 w-2 shrink-0 rounded-full ${notification.readAt ? "bg-[#d7e3da]" : "bg-[#e7a45f]"}`} /><span className="min-w-0 flex-1"><b className="block truncate text-xs text-[#35594c]">{notification.subject || "تنبيه جديد"}</b><span className="mt-1 block text-xs leading-5 text-[#63786d]">{notification.body}</span><time className="mt-1 block text-[10px] text-[#9aaa9f]">{new Date(notification.createdAt).toLocaleString("ar-SA")}</time></span></div></button>)}{notifications.length === 0 && <p className="px-4 py-8 text-center text-xs text-[#82948a]">لا توجد إشعارات حاليًا.</p>}</div></div>}</div><div className="hidden h-8 w-px bg-[#dfe7e1] sm:block" /><button className="flex items-center gap-2"><span className="grid h-10 w-10 place-items-center rounded-full bg-[#d9e9cf] font-bold text-[#31614e]">س</span><span className="hidden text-right sm:block"><b className="block text-sm">متجر سارة</b><small className="text-xs text-[#789086]">تاجر موثّق</small></span></button></div>
          </header>

          <div className="mx-auto max-w-[1500px] space-y-7 px-4 py-7 sm:px-7 lg:px-10">{orderLiveNotice && <div role="status" className="flex items-center gap-2 rounded-xl border border-[#b9d9c2] bg-[#eaf7ed] px-4 py-3 text-sm text-[#2f7657]"><span className="h-2 w-2 animate-pulse rounded-full bg-[#3e8e68]" />{orderLiveNotice}</div>}{walletNotice && <div role="status" className="flex items-center justify-between gap-3 rounded-xl border border-[#b9d9c2] bg-[#eaf7ed] px-4 py-3 text-sm text-[#2f7657]"><div className="flex items-center gap-2"><span className="h-2.5 w-2.5 animate-pulse rounded-full bg-[#3e8e68]" />{walletNotice}</div><button onClick={() => setWalletNotice("")} className="text-xs font-semibold text-[#477d61] hover:underline">إخفاء</button></div>}
            <div className="flex flex-col justify-between gap-4 sm:flex-row sm:items-end"><div><p className="mb-1 text-sm font-semibold text-[#4d8a70]">نظرة سريعة على متجرك</p><h2 className="text-2xl font-bold sm:text-3xl">أداء المتجر</h2></div><div className="flex gap-2"><a href="/merchant?view=basic&add=1" className="flex items-center gap-2 rounded-xl bg-[#173d33] px-4 py-2.5 text-sm font-semibold text-white shadow-sm transition hover:bg-[#23594a]"><Plus size={17} />إضافة منتج</a><a href="/" className="rounded-xl border border-[#dce6df] bg-white px-4 py-2.5 text-sm font-semibold text-[#35594c] hover:border-[#9ebcac]">عرض المتجر</a></div></div>

            <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
              {[{ label: "مبيعات هذا الشهر", value: formatCurrency(dashboard?.metrics.sales ?? 0), suffix: "ر.س", change: "مباشر", icon: CircleDollarSign, tone: "green" }, { label: "الطلبات الجديدة", value: String(dashboard?.metrics.pendingOrders ?? 0), suffix: "طلب", change: "مباشر", icon: ClipboardList, tone: "blue" }, { label: "المنتجات النشطة", value: String(dashboard?.metrics.activeProducts ?? 0), suffix: "منتج", change: "مباشر", icon: Users, tone: "orange" }, { label: "صافي المستحقات", value: formatCurrency(dashboard?.metrics.net ?? 0), suffix: "ر.س", change: "مباشر", icon: TrendingUp, tone: "purple" }].map(card => { const Icon = card.icon; return <article key={card.label} className="rounded-2xl border border-[#dce9df] bg-gradient-to-br from-white to-[#f6fbf7] p-5 shadow-[0_8px_24px_rgba(35,69,53,0.06)] transition hover:-translate-y-0.5 hover:shadow-[0_12px_28px_rgba(35,69,53,0.1)]"><div className="flex items-start justify-between"><div className={`grid h-11 w-11 place-items-center rounded-xl ${card.tone === "green" ? "bg-[#e6f4eb] text-[#3e8e68]" : card.tone === "blue" ? "bg-[#eaf1ff] text-[#4d79bf]" : card.tone === "orange" ? "bg-[#fff3e5] text-[#bd7a31]" : "bg-[#f0edff] text-[#7967bd]"}`}><Icon size={21} /></div><span className="rounded-full bg-[#ebf8ef] px-2 py-1 text-[10px] font-bold text-[#3d8a60]">{card.change}</span></div><p className="mt-5 text-sm text-[#789086]">{card.label}</p><div className="mt-1 flex items-baseline gap-1"><strong className="text-2xl font-bold text-[#20352d]">{card.value}</strong><span className="text-xs text-[#8ca097]">{card.suffix}</span></div><p className="mt-2 text-xs text-[#9aaa9f]">مقارنة بالشهر الماضي</p></article>; })}
            </div>

            {productNotice && <div role="status" className="flex items-center gap-2 rounded-xl border border-[#b9d9c2] bg-[#eaf7ed] px-4 py-3 text-sm text-[#2f7657]"><span className="h-2 w-2 rounded-full bg-[#3e8e68]" />{productNotice}</div>}

            <article id="merchant-products" className="overflow-hidden rounded-2xl border border-[#dce9df] bg-white shadow-[0_8px_24px_rgba(35,69,53,0.05)]"><div className="flex flex-col justify-between gap-4 border-b border-[#edf1ed] bg-gradient-to-l from-[#f1faf3] to-white p-5 sm:flex-row sm:items-center sm:p-6"><div><p className="text-sm font-semibold text-[#4d8a70]">إدارة الكتالوج</p><h3 className="mt-1 text-xl font-bold text-[#20352d]">المنتجات والأسعار</h3><p className="mt-1 text-sm text-[#82948a]">حدّث سعر البيع وحالة ظهور المنتج مباشرة من لوحة التاجر.</p></div><div className="flex items-center gap-3"><span className="rounded-full bg-[#e7f1e7] px-3 py-1.5 text-xs font-bold text-[#356851]">{liveProducts.filter(product => product.enabled).length} نشطة</span><input aria-label="بحث في المنتجات" value={productSearch} onChange={event => setProductSearch(event.target.value)} placeholder="بحث عن منتج..." className="h-9 w-44 rounded-lg border border-[#dce6df] bg-white px-3 text-xs outline-none focus:border-[#8fb7a2]" /></div></div><div className="overflow-x-auto"><table className="w-full min-w-[680px] text-right text-sm"><thead className="bg-[#fbfcfb] text-xs text-[#82948a]"><tr><th className="px-5 py-3 font-medium">المنتج</th><th className="px-5 py-3 font-medium">السعر</th><th className="px-5 py-3 font-medium">الحالة</th><th className="px-5 py-3 font-medium">حفظ</th></tr></thead><tbody>{liveProducts.filter(product => product.title.toLowerCase().includes(productSearch.toLowerCase())).slice(0, 12).map(product => <tr key={product.merchantProductId} className="border-t border-[#f0f3f0]"><td className="px-5 py-4"><div className="flex items-center gap-3"><div className="grid h-10 w-10 place-items-center rounded-xl bg-[#f1f7f2] text-[#477d61]"><ShoppingBag size={17} /></div><div><b className="block text-sm">{product.title}</b><span className="text-[11px] text-[#9aaa9f]">قسم {product.categoryId}</span></div></div></td><td className="px-5 py-4"><label className="flex max-w-[150px] items-center gap-2 rounded-lg border border-[#dce6df] bg-white px-2.5 py-1.5 focus-within:border-[#8fb7a2]"><input aria-label={`سعر ${product.title}`} type="number" min="0" step="0.01" value={product.price} onChange={event => setLiveProducts(items => items.map(item => item.merchantProductId === product.merchantProductId ? { ...item, price: Number(event.target.value) } : item))} className="w-full bg-transparent text-sm font-bold outline-none" /><span className="text-[10px] text-[#9aaa9f]">ر.س</span></label></td><td className="px-5 py-4"><label className="inline-flex cursor-pointer items-center gap-2 text-xs font-semibold text-[#557165]"><input type="checkbox" checked={product.enabled} onChange={event => setLiveProducts(items => items.map(item => item.merchantProductId === product.merchantProductId ? { ...item, enabled: event.target.checked } : item))} className="h-4 w-4 accent-[#3e8e68]" />{product.enabled ? "نشط" : "متوقف"}</label></td><td className="px-5 py-4"><button onClick={() => void saveProductSettings(product)} disabled={productSavingId === product.merchantProductId} className="rounded-lg bg-[#173d33] px-3 py-2 text-xs font-semibold text-white hover:bg-[#23594a] disabled:opacity-60">{productSavingId === product.merchantProductId ? "جارٍ الحفظ…" : "حفظ"}</button></td></tr>)}</tbody></table>{liveProducts.length === 0 && <p className="p-8 text-center text-sm text-[#82948a]">لا توجد منتجات مرتبطة بهذا المتجر.</p>}{liveProducts.length > 0 && liveProducts.filter(product => product.title.toLowerCase().includes(productSearch.toLowerCase())).length === 0 && <p className="p-8 text-center text-sm text-[#82948a]">لا توجد منتجات مطابقة للبحث.</p>}</div></article>

            {reports && <article className="rounded-2xl border border-[#e2e9e3] bg-white p-5 shadow-[0_4px_18px_rgba(35,69,53,0.04)] sm:p-6"><div className="flex flex-col justify-between gap-4 lg:flex-row lg:items-center"><div><p className="text-sm font-semibold text-[#4d8a70]">تحليل متقدم</p><h3 className="mt-1 text-xl font-bold">تقارير وإحصائيات المتجر</h3><p className="mt-1 text-sm text-[#82948a]">الفترة: {reports.period.from} إلى {reports.period.to}</p></div><div className="flex flex-wrap items-end gap-2"><label className="text-xs font-semibold text-[#63786d]">من<input type="date" value={reportFrom} onChange={event => setReportFrom(event.target.value)} className="mt-1 block rounded-lg border border-[#dce6df] px-2 py-2 text-xs font-normal" /></label><label className="text-xs font-semibold text-[#63786d]">إلى<input type="date" value={reportTo} onChange={event => setReportTo(event.target.value)} className="mt-1 block rounded-lg border border-[#dce6df] px-2 py-2 text-xs font-normal" /></label><button onClick={refreshReports} disabled={reportsLoading} className="rounded-lg bg-[#173d33] px-4 py-2.5 text-xs font-semibold text-white disabled:opacity-60">{reportsLoading ? "جارٍ التحديث…" : "تحديث التقرير"}</button></div></div><div className="mt-6 grid gap-3 sm:grid-cols-2 lg:grid-cols-4"><div className="rounded-xl bg-[#f4faf5] p-4"><p className="text-xs text-[#789086]">صافي المبيعات</p><b className="mt-2 block text-xl text-[#2f7657]">{formatCurrency(reports.kpis.netSales)} ر.س</b></div><div className="rounded-xl bg-[#f7f5ff] p-4"><p className="text-xs text-[#789086]">متوسط الطلب</p><b className="mt-2 block text-xl text-[#6253a3]">{formatCurrency(reports.kpis.averageOrderValue)} ر.س</b></div><div className="rounded-xl bg-[#fff8eb] p-4"><p className="text-xs text-[#789086]">معدل الإتمام</p><b className="mt-2 block text-xl text-[#a16207]">{reports.kpis.conversionRate}%</b></div><div className="rounded-xl bg-[#eef6ff] p-4"><p className="text-xs text-[#789086]">مخزون متاح</p><b className="mt-2 block text-xl text-[#315f9f]">{formatCurrency(reports.kpis.availableInventory)} قطعة</b></div></div><div className="mt-6 grid gap-5 xl:grid-cols-[1.4fr_1fr]"><div><h4 className="font-bold">اتجاه المبيعات اليومي</h4><div className="mt-3 h-[210px]"><ResponsiveContainer width="100%" height="100%"><BarChart data={reports.dailySales} margin={{ top: 8, right: 0, left: -18, bottom: 0 }}><CartesianGrid vertical={false} stroke="#edf1ed" /><XAxis dataKey="label" axisLine={false} tickLine={false} tick={{ fill: "#8a9e93", fontSize: 10 }} /><YAxis axisLine={false} tickLine={false} tick={{ fill: "#8a9e93", fontSize: 10 }} /><Tooltip formatter={(value: number) => [`${formatCurrency(value)} ر.س`, "المبيعات"]} contentStyle={{ borderRadius: 12, border: "1px solid #e2e9e3", fontFamily: "inherit" }} /><Bar dataKey="sales" fill="#83b79b" radius={[5, 5, 0, 0]} /></BarChart></ResponsiveContainer></div></div><div><h4 className="font-bold">أفضل المنتجات مبيعًا</h4><div className="mt-3 space-y-3">{reports.topProducts.length ? reports.topProducts.slice(0, 5).map((product, index) => <div key={product.productTitle} className="flex items-center gap-3"><span className="grid h-7 w-7 place-items-center rounded-lg bg-[#eaf5ed] text-xs font-bold text-[#3e8e68]">{index + 1}</span><div className="min-w-0 flex-1"><p className="truncate text-sm font-semibold">{product.productTitle}</p><p className="text-xs text-[#8a9e93]">{product.quantity} قطعة</p></div><b className="text-sm text-[#356851]">{formatCurrency(product.sales)} ر.س</b></div>) : <p className="text-sm text-[#82948a]">لا توجد مبيعات مكتملة خلال الفترة.</p>}</div></div></div></article>}

            {wallet && <article className="overflow-hidden rounded-2xl border border-[#dce9df] bg-white shadow-[0_4px_18px_rgba(35,69,53,0.05)]"><div className="flex flex-col justify-between gap-4 border-b border-[#edf1ed] bg-gradient-to-l from-[#edf8ef] to-white p-5 sm:flex-row sm:items-center sm:p-6"><div className="flex items-center gap-3"><div className="grid h-12 w-12 place-items-center rounded-2xl bg-[#173d33] text-[#d9e9cf]"><Wallet size={23} /></div><div><p className="text-sm font-semibold text-[#4d8a70]">الإدارة المالية</p><h3 className="mt-1 text-xl font-bold text-[#20352d]">المحفظة والأرباح</h3><p className="mt-1 text-xs text-[#789086]">أرباح فعلية معتمدة من الطلبات المكتملة فقط</p></div></div><div className="flex flex-wrap gap-2"><button onClick={refreshWallet} disabled={walletRefreshing} className="inline-flex items-center justify-center rounded-xl border border-[#b9d2c0] bg-white px-4 py-2.5 text-sm font-semibold text-[#356851] transition hover:bg-[#f1faf3] disabled:cursor-wait disabled:opacity-60">{walletRefreshing ? "جارٍ التحديث…" : "تحديث البيانات"}</button><button onClick={exportEarningsExcel} className="inline-flex items-center justify-center rounded-xl bg-[#e7f1e7] px-4 py-2.5 text-sm font-semibold text-[#356851] transition hover:bg-[#dcebdd]">تحميل Excel</button><button onClick={exportEarningsPdf} className="inline-flex items-center justify-center rounded-xl bg-[#e7f1e7] px-4 py-2.5 text-sm font-semibold text-[#356851] transition hover:bg-[#dcebdd]">تصدير PDF</button><button onClick={printEarningsReport} className="inline-flex items-center justify-center rounded-xl border border-[#b9d2c0] bg-white px-4 py-2.5 text-sm font-semibold text-[#356851] transition hover:bg-[#f1faf3]">طباعة تقرير الأرباح</button><button onClick={() => { setPayoutError(""); setPayoutOpen(true); }} disabled={wallet.availableBalance < 100} className="rounded-xl bg-[#173d33] px-4 py-2.5 text-sm font-semibold text-white transition hover:bg-[#23594a] disabled:cursor-not-allowed disabled:opacity-50">طلب سحب الأموال</button></div></div><div className="grid gap-3 p-5 sm:grid-cols-2 lg:grid-cols-4 sm:p-6"><div className="rounded-xl bg-[#f1faf3] p-4"><p className="text-xs text-[#789086]">الرصيد المتاح</p><b className="mt-2 block text-2xl text-[#2f7657]">{formatCurrency(wallet.availableBalance)} <small className="text-xs font-normal">ر.س</small></b></div><div className="rounded-xl bg-[#fff8eb] p-4"><p className="text-xs text-[#789086]">الرصيد المعلّق</p><b className="mt-2 block text-2xl text-[#a16207]">{formatCurrency(wallet.pendingBalance)} <small className="text-xs font-normal">ر.س</small></b></div><div className="rounded-xl bg-[#f7f5ff] p-4"><p className="text-xs text-[#789086]">إجمالي الأرباح</p><b className="mt-2 block text-2xl text-[#6253a3]">{formatCurrency(wallet.lifetimeEarnings)} <small className="text-xs font-normal">ر.س</small></b></div><div className="rounded-xl bg-[#eef6ff] p-4"><p className="text-xs text-[#789086]">إجمالي المسحوبات</p><b className="mt-2 block text-2xl text-[#315f9f]">{formatCurrency(wallet.totalWithdrawn)} <small className="text-xs font-normal">ر.س</small></b></div></div><div className="border-t border-[#edf1ed] p-5 sm:p-6"><div className="flex flex-col justify-between gap-4 rounded-2xl bg-[#f7fbf7] p-4 sm:flex-row sm:items-center"><div className="flex items-center gap-3"><div className="grid h-10 w-10 place-items-center rounded-xl bg-[#e3f0df] text-[#477d61]"><Wallet size={19} /></div><div><h4 className="font-bold">سحب الأرباح والحساب البنكي</h4><p className="mt-1 text-xs text-[#82948a]">يتم حجز المبلغ عند إنشاء الطلب ومعالجته داخليًا حتى اعتماده</p></div></div><div className="flex flex-wrap items-center gap-3"><div className="rounded-xl border border-[#dce9df] bg-white px-4 py-2 text-right"><span className="block text-[11px] text-[#8a9e93]">رقم الحساب البنكي</span><b className="text-sm tracking-wider text-[#35594c]">{maskedBankAccount}</b><span className="mt-1 block text-[10px] text-[#9aaa9f]">آخر سحب: {latestPayoutDate}</span></div><button onClick={() => { setPayoutError(""); setPayoutForm(form => ({ ...form, accountReference: latestBankPayout?.accountReference ?? form.accountReference, method: "bank_transfer" })); setPayoutOpen(true); }} disabled={!wallet || wallet.availableBalance < 100} className="rounded-xl bg-[#173d33] px-4 py-2.5 text-sm font-semibold text-white disabled:cursor-not-allowed disabled:opacity-50">سحب الأرباح</button></div></div></div><div className="border-t border-[#edf1ed] p-5 sm:p-6"><div className="flex flex-col justify-between gap-2 sm:flex-row sm:items-center"><div><h4 className="font-bold">الأرباح الشهرية</h4><p className="mt-1 text-xs text-[#82948a]">الأرباح والمسحوبات وصافي الحركة خلال آخر 6 أشهر</p></div><div className="flex gap-3 text-[11px] text-[#789086]"><span><i className="mr-1 inline-block h-2 w-2 rounded-full bg-[#4e9b78]" />الأرباح</span><span><i className="mr-1 inline-block h-2 w-2 rounded-full bg-[#d99a63]" />المسحوبات</span></div></div><div className="mt-4 flex flex-wrap items-end gap-2"><label className="text-[11px] font-semibold text-[#63786d]">من<input type="date" value={walletFrom} max={walletTo} onChange={event => setWalletFrom(event.target.value)} className="mt-1 block rounded-lg border border-[#dce6df] px-2 py-1.5 text-xs font-normal" /></label><label className="text-[11px] font-semibold text-[#63786d]">إلى<input type="date" value={walletTo} min={walletFrom} max={new Date().toISOString().slice(0, 10)} onChange={event => setWalletTo(event.target.value)} className="mt-1 block rounded-lg border border-[#dce6df] px-2 py-1.5 text-xs font-normal" /></label><span className="pb-1 text-[11px] text-[#9aaa9f]">يتم عرض 24 شهرًا كحد أقصى</span></div><div className="mt-4 h-[235px]"><ResponsiveContainer width="100%" height="100%"><BarChart data={monthlyWalletData} margin={{ top: 8, right: 0, left: -18, bottom: 0 }}><CartesianGrid vertical={false} stroke="#edf1ed" /><XAxis dataKey="month" axisLine={false} tickLine={false} tick={{ fill: "#8a9e93", fontSize: 11 }} /><YAxis axisLine={false} tickLine={false} tick={{ fill: "#8a9e93", fontSize: 10 }} tickFormatter={value => `${value / 1000}k`} /><Tooltip formatter={(value: number, name: string) => [`${formatCurrency(value)} ر.س`, name === "earnings" ? "الأرباح" : name === "withdrawals" ? "المسحوبات" : "الصافي"]} contentStyle={{ borderRadius: 12, border: "1px solid #e2e9e3", fontFamily: "inherit" }} /><Bar dataKey="earnings" name="الأرباح" fill="#4e9b78" radius={[5, 5, 0, 0]} /><Bar dataKey="withdrawals" name="المسحوبات" fill="#d99a63" radius={[5, 5, 0, 0]} /></BarChart></ResponsiveContainer></div></div>
<div className="grid gap-6 border-t border-[#edf1ed] p-5 sm:p-6 lg:grid-cols-[1.15fr_1fr]"><div><div className="flex items-center justify-between"><div className="flex flex-col justify-between gap-3 sm:flex-row sm:items-center"><h4 className="font-bold">آخر الحركات المالية</h4><div className="flex flex-wrap gap-2"><button onClick={exportTransactionsCsv} className="h-8 rounded-lg bg-[#e7f1e7] px-3 text-xs font-semibold text-[#356851] transition hover:bg-[#dcebdd]">تصدير CSV</button><input value={transactionSearch} onChange={event => setTransactionSearch(event.target.value)} placeholder="بحث في المعاملات..." className="h-8 w-full rounded-lg border border-[#dce6df] bg-white px-2.5 text-xs outline-none focus:border-[#8fb7a2] sm:w-44" /><select value={transactionType} onChange={event => setTransactionType(event.target.value as typeof transactionType)} className="h-8 rounded-lg border border-[#dce6df] bg-white px-2 text-xs text-[#557165] outline-none"><option value="all">كل الحالات</option><option value="earning">أرباح</option><option value="withdrawal">سحب</option><option value="adjustment">تسوية</option></select></div></div></div><div className="mt-3 space-y-2">{filteredWalletTransactions.slice(0, 10).map(transaction => <div key={transaction.id} className="flex items-center gap-3 rounded-xl bg-[#fbfcfb] p-3"><div className={`grid h-9 w-9 place-items-center rounded-lg ${transaction.type === "earning" ? "bg-[#e6f4eb] text-[#3e8e68]" : "bg-[#fff3e5] text-[#bd7a31]"}`}><CircleDollarSign size={16} /></div><div className="min-w-0 flex-1"><p className="truncate text-sm font-semibold">{transaction.description}</p><p className="text-[11px] text-[#9aaa9f]">{new Date(transaction.createdAt).toLocaleDateString("ar-SA")}</p></div><b className={transaction.type === "earning" ? "text-sm text-[#3e8e68]" : "text-sm text-[#bd7a31]"}>{transaction.type === "earning" ? "+" : "-"}{formatCurrency(transaction.amount)} ر.س</b></div>)}{filteredWalletTransactions.length === 0 && <p className="rounded-xl bg-[#fbfcfb] p-4 text-sm text-[#82948a]">لا توجد معاملات مطابقة.</p>}</div></div><div><div className="flex items-center justify-between"><h4 className="font-bold">طلبات السحب</h4><span className="text-xs text-[#82948a]">آخر الطلبات</span></div><div className="mt-3 space-y-2">{payouts.slice(0, 4).map(payout => <div key={payout.id} className="flex items-center justify-between gap-3 rounded-xl border border-[#edf1ed] p-3"><div><p className="text-sm font-semibold">طلب #{payout.id}</p><p className="mt-1 text-[11px] text-[#9aaa9f]">{payout.method === "bank_transfer" ? "تحويل بنكي" : payout.method === "stc_pay" ? "STC Pay" : "PayPal"} · {payout.accountReference}</p></div><div className="text-left"><b className="block text-sm">{formatCurrency(payout.amount)} ر.س</b><span className={`text-[11px] font-semibold ${payout.status === "paid" ? "text-[#3e8e68]" : payout.status === "rejected" || payout.status === "cancelled" ? "text-[#bd6549]" : "text-[#a16207]"}`}>{payout.status === "pending" ? "قيد المراجعة" : payout.status === "approved" ? "تمت الموافقة" : payout.status === "processing" ? "قيد المعالجة" : payout.status === "paid" ? "تم التحويل" : payout.status === "rejected" ? "مرفوض" : "ملغى"}</span></div></div>)}{payouts.length === 0 && <p className="rounded-xl bg-[#fbfcfb] p-4 text-sm text-[#82948a]">لم يتم تقديم طلبات سحب.</p>}</div></div></div></article>}

            <div className="grid gap-5 xl:grid-cols-[1.65fr_1fr]">
              <article className="rounded-2xl border border-[#e2e9e3] bg-white p-5 shadow-[0_4px_18px_rgba(35,69,53,0.04)] sm:p-6"><div className="flex flex-col justify-between gap-3 sm:flex-row sm:items-center"><div><h3 className="font-bold">المبيعات خلال الأسبوع</h3><p className="mt-1 text-sm text-[#82948a]">إجمالي المبيعات والطلبات اليومية</p></div><select value={salesRange} onChange={event => { const range = event.target.value as "7" | "30"; setSalesRange(range); void refreshSalesRange(range); }} className="rounded-lg border border-[#e0e8e1] bg-[#fbfcfb] px-3 py-2 text-xs text-[#557165]"><option value="7">آخر 7 أيام</option><option value="30">آخر 30 يومًا</option></select></div><div className="mt-6 h-[260px] w-full"><ResponsiveContainer width="100%" height="100%"><AreaChart data={reports?.dailySales.map(item => ({ day: item.label, sales: item.sales, orders: item.orders })) ?? []} margin={{ top: 10, right: 0, left: -18, bottom: 0 }}><defs><linearGradient id="salesFill" x1="0" y1="0" x2="0" y2="1"><stop offset="0%" stopColor="#5da883" stopOpacity={0.28} /><stop offset="100%" stopColor="#5da883" stopOpacity={0.02} /></linearGradient></defs><CartesianGrid vertical={false} stroke="#edf1ed" /><XAxis dataKey="day" axisLine={false} tickLine={false} tick={{ fill: "#8a9e93", fontSize: 11 }} /><YAxis axisLine={false} tickLine={false} tick={{ fill: "#8a9e93", fontSize: 11 }} tickFormatter={value => `${value / 1000}k`} /><Tooltip formatter={(value: number, name: string) => [name === "sales" ? `${formatCurrency(value)} ر.س` : `${value} طلب`, name === "sales" ? "المبيعات" : "الطلبات"]} contentStyle={{ borderRadius: 12, border: "1px solid #e2e9e3", fontFamily: "inherit" }} /><Area type="monotone" dataKey="sales" stroke="#4e9b78" strokeWidth={3} fill="url(#salesFill)" /></AreaChart></ResponsiveContainer></div></article>
              <article className="rounded-2xl border border-[#e2e9e3] bg-white p-5 shadow-[0_4px_18px_rgba(35,69,53,0.04)] sm:p-6"><div className="flex items-center justify-between"><div><h3 className="font-bold">المبيعات حسب القسم</h3><p className="mt-1 text-sm text-[#82948a]">نسبة مساهمة كل قسم</p></div><button className="text-xs font-semibold text-[#4d8a70]">التفاصيل</button></div><div className="mt-5 h-[235px]"><ResponsiveContainer width="100%" height="100%"><BarChart data={reports?.categorySales.map(item => ({ ...item, value: item.percentage })) ?? []} layout="vertical" margin={{ top: 5, right: 0, left: 0, bottom: 0 }}><CartesianGrid horizontal={false} stroke="#edf1ed" /><XAxis type="number" hide /><YAxis type="category" dataKey="name" axisLine={false} tickLine={false} width={70} tick={{ fill: "#63786d", fontSize: 11 }} /><Tooltip cursor={{ fill: "#f7faf7" }} formatter={(value: number) => [`${value}%`, "المبيعات"]} contentStyle={{ borderRadius: 12, border: "1px solid #e2e9e3", fontFamily: "inherit" }} /><Bar dataKey="value" radius={[0, 6, 6, 0]} fill="#83b79b" barSize={18} /></BarChart></ResponsiveContainer></div><div className="flex items-center justify-between border-t border-[#edf1ed] pt-4 text-xs text-[#8a9e93]"><span>الأفضل أداءً</span><b className="text-[#316e53]">{reports?.categorySales[0] ? `${reports.categorySales[0].name} · ${reports.categorySales[0].percentage}%` : "لا توجد مبيعات"}</b></div></article>
            </div>

            <div className="grid gap-5 xl:grid-cols-[1.65fr_1fr]">
              <article className="overflow-hidden rounded-2xl border border-[#e2e9e3] bg-white shadow-[0_4px_18px_rgba(35,69,53,0.04)]"><div className="flex flex-col justify-between gap-3 border-b border-[#edf1ed] p-5 sm:flex-row sm:items-center sm:p-6"><div><h3 className="font-bold">آخر الطلبات</h3><p className="mt-1 text-sm text-[#82948a]">تابع حالة الطلبات والشحنات الواردة إلى متجرك</p><span className="mt-2 inline-flex items-center gap-1.5 text-[11px] font-semibold text-[#4d8a70]"><i className="h-1.5 w-1.5 animate-pulse rounded-full bg-[#4e9b78]" />تتبع مباشر · فحص كل 10 ثوانٍ</span></div><div className="relative"><Search size={16} className="absolute right-3 top-2.5 text-[#9aac9f]" /><input aria-label="بحث في الطلبات" value={search} onChange={event => setSearch(event.target.value)} placeholder="ابحث برقم الطلب..." className="h-9 w-full rounded-lg border border-[#e0e8e1] bg-[#fbfcfb] pr-9 pl-3 text-xs outline-none focus:border-[#8fb7a2] sm:w-52" /></div><select aria-label="تصفية الطلبات حسب الحالة" value={orderStatusFilter} onChange={event => setOrderStatusFilter(event.target.value as typeof orderStatusFilter)} className="h-9 rounded-lg border border-[#e0e8e1] bg-[#fbfcfb] px-2 text-xs text-[#557165]"><option value="all">كل الحالات</option><option value="جديد">جديد</option><option value="قيد التجهيز">قيد التجهيز</option><option value="تم الشحن">تم الشحن</option><option value="مكتمل">مكتمل</option></select><button onClick={() => void refreshLiveOrders()} disabled={orderSyncing} className="h-9 rounded-lg border border-[#b9d2c0] bg-white px-3 text-xs font-semibold text-[#356851] hover:bg-[#f1faf3] disabled:opacity-60">{orderSyncing ? "جارٍ…" : "تحديث مباشر"}</button>{!browserNotificationsEnabled && typeof Notification !== "undefined" && <button onClick={() => void enableBrowserNotifications()} className="h-9 rounded-lg border border-[#dce6df] bg-white px-3 text-xs font-semibold text-[#557165] hover:bg-[#f7fbf7]">تفعيل تنبيهات المتصفح</button>}</div><div className="overflow-x-auto"><table className="w-full min-w-[720px] text-right text-sm"><thead className="bg-[#fbfcfb] text-xs text-[#82948a]"><tr><th className="px-5 py-3 font-medium">رقم الطلب</th><th className="px-5 py-3 font-medium">العميل</th><th className="px-5 py-3 font-medium">المنتج</th><th className="px-5 py-3 font-medium">القيمة</th><th className="px-5 py-3 font-medium">الحالة</th><th className="px-5 py-3 font-medium">إجراء</th></tr></thead><tbody>{filteredOrders.map(order => <tr key={order.id} className="border-t border-[#f0f3f0] hover:bg-[#fcfdfc]"><td className="px-5 py-4 font-semibold text-[#356851]">{order.id}<span className="mt-1 block text-[10px] font-normal text-[#a0afa6]">{order.date}</span></td><td className="px-5 py-4 font-medium">{order.customer}</td><td className="max-w-[180px] truncate px-5 py-4 text-[#64796e]">{order.product}</td><td className="px-5 py-4 font-semibold">{formatCurrency(order.amount)} <small className="font-normal text-[#8da097]">ر.س</small></td><td className="px-5 py-4"><span className={`rounded-full px-2.5 py-1 text-[11px] font-semibold ${statusStyles[order.status]}`}>{order.status}</span></td><td className="flex gap-3 px-5 py-4">{order.status === "جديد" || order.status === "قيد التجهيز" ? <button onClick={() => advanceOrder(order.id)} className="text-xs font-bold text-[#4a8b6e] hover:underline">تحديث</button> : <button className="text-xs font-bold text-[#80948a] hover:text-[#4a8b6e]">عرض</button>}<button onClick={() => loadShipping(order.id)} className="inline-flex items-center gap-1 text-xs font-bold text-[#4d79bf] hover:underline"><Truck size={14} />الشحن</button></td></tr>)}</tbody></table>{filteredOrders.length === 0 && <p className="p-8 text-center text-sm text-[#82948a]">لا توجد نتائج مطابقة.</p>}</div></article>
              <article className="rounded-2xl border border-[#e2e9e3] bg-white p-5 shadow-[0_4px_18px_rgba(35,69,53,0.04)] sm:p-6"><div className="flex items-center justify-between"><div><h3 className="font-bold">تنبيهات المخزون</h3><p className="mt-1 text-sm text-[#82948a]">منتجات تحتاج انتباهك</p></div><Box size={20} className="text-[#d18c4b]" /></div><div className="mt-5 space-y-4">{visibleProducts.map(product => <div key={product.name} className="flex items-center gap-3"><div className="grid h-12 w-12 shrink-0 place-items-center overflow-hidden rounded-xl bg-[#f2f5f1]"><Package size={19} className="text-[#789086]" /></div><div className="min-w-0 flex-1"><p className="truncate text-sm font-semibold">{product.name}</p><p className="mt-1 text-xs text-[#9aaa9f]">{product.category} · {product.sales} مبيعات</p></div><div className="text-left"><b className={`block text-sm ${product.stock < 10 ? "text-[#c87542]" : "text-[#4e8f6d]"}`}>{product.stock}</b><span className="text-[10px] text-[#9aaa9f]">قطعة متاحة</span></div></div>)}</div><button onClick={() => window.location.href = "/merchant?view=basic"} className="mt-5 w-full rounded-xl border border-[#d8e6db] py-2.5 text-xs font-bold text-[#477d61] hover:bg-[#f4faf5]">إدارة المخزون</button></article>
            </div>

            <div className="flex flex-col items-start justify-between gap-4 rounded-2xl bg-[#e3f0df] p-5 sm:flex-row sm:items-center sm:p-6"><div className="flex items-start gap-4"><div className="grid h-11 w-11 shrink-0 place-items-center rounded-xl bg-white/80 text-[#4f8d69]"><Sparkles size={21} /></div><div><h3 className="font-bold text-[#244b3b]">دع المساعد الذكي يساعدك</h3><p className="mt-1 max-w-xl text-sm text-[#5d7a6a]">حلّل أداء منتجاتك، واكتب أوصافًا احترافية، واقترح عروضًا تزيد مبيعات متجرك.</p></div></div><button className="rounded-xl bg-[#477f60] px-5 py-2.5 text-sm font-semibold text-white shadow-sm hover:bg-[#356a4e]">ابدأ الآن</button></div>
          </div>
          {payoutOpen && <div className="fixed inset-0 z-50 grid place-items-center bg-[#173d33]/30 px-4" onClick={() => setPayoutOpen(false)}><section role="dialog" aria-modal="true" aria-label="طلب سحب الأموال" className="w-full max-w-lg rounded-2xl bg-white p-5 shadow-2xl sm:p-7" onClick={event => event.stopPropagation()}><div className="flex items-start justify-between"><div><p className="text-sm font-semibold text-[#4d8a70]">المحفظة المالية</p><h2 className="mt-1 text-xl font-bold">طلب سحب الأموال</h2></div><button aria-label="إغلاق" onClick={() => setPayoutOpen(false)} className="rounded-lg p-2 text-[#789086] hover:bg-[#f2f6f2]"><X size={19} /></button></div><div className="mt-5 rounded-xl bg-[#f1faf3] p-4 text-sm text-[#477d61]">الرصيد المتاح: <b>{formatCurrency(wallet?.availableBalance ?? 0)} ر.س</b> · الحد الأدنى للسحب 100 ر.س</div><div className="mt-5 grid gap-4"><label className="text-sm font-semibold">المبلغ<input type="number" min="100" max={wallet?.availableBalance ?? 0} value={payoutForm.amount} onChange={event => setPayoutForm(form => ({ ...form, amount: event.target.value }))} className="mt-2 w-full rounded-xl border border-[#dce6df] px-3 py-2.5 text-sm font-normal outline-none focus:border-[#8fb7a2]" placeholder="100" /></label><label className="text-sm font-semibold">طريقة السحب<select value={payoutForm.method} onChange={event => setPayoutForm(form => ({ ...form, method: event.target.value }))} className="mt-2 w-full rounded-xl border border-[#dce6df] bg-white px-3 py-2.5 text-sm font-normal outline-none focus:border-[#8fb7a2]"><option value="bank_transfer">تحويل بنكي</option><option value="stc_pay">STC Pay</option><option value="paypal">PayPal</option></select></label><label className="text-sm font-semibold">اسم صاحب الحساب<input value={payoutForm.accountName} onChange={event => setPayoutForm(form => ({ ...form, accountName: event.target.value }))} className="mt-2 w-full rounded-xl border border-[#dce6df] px-3 py-2.5 text-sm font-normal outline-none focus:border-[#8fb7a2]" placeholder="الاسم كما هو في الحساب" /></label><label className="text-sm font-semibold">رقم الحساب أو البريد<input value={payoutForm.accountReference} onChange={event => setPayoutForm(form => ({ ...form, accountReference: event.target.value }))} className="mt-2 w-full rounded-xl border border-[#dce6df] px-3 py-2.5 text-sm font-normal outline-none focus:border-[#8fb7a2]" placeholder="رقم الآيبان أو رقم الجوال أو البريد" /></label></div>{payoutError && <p className="mt-3 rounded-lg bg-[#fff0ed] p-3 text-sm text-[#b4533d]">{payoutError}</p>}<div className="mt-6 flex justify-end gap-2"><button onClick={() => setPayoutOpen(false)} className="rounded-xl border border-[#dce6df] px-4 py-2.5 text-sm font-semibold text-[#557165]">إلغاء</button><button onClick={submitPayout} disabled={payoutSaving || !payoutForm.amount || Number(payoutForm.amount) < 100} className="rounded-xl bg-[#173d33] px-5 py-2.5 text-sm font-semibold text-white disabled:opacity-50">{payoutSaving ? "جارٍ الإرسال…" : "إرسال طلب السحب"}</button></div></section></div>}
          {shippingOrderId && <div className="fixed inset-0 z-50 grid place-items-center bg-[#173d33]/30 px-4" onClick={() => setShippingOrderId(null)}><section role="dialog" aria-modal="true" aria-label="إدارة شحنة الطلب" className="max-h-[90vh] w-full max-w-2xl overflow-y-auto rounded-2xl bg-white p-5 shadow-2xl sm:p-7" onClick={event => event.stopPropagation()}><div className="flex items-start justify-between"><div><p className="text-sm font-semibold text-[#4d8a70]">الطلب #{shippingOrderId}</p><h2 className="mt-1 text-xl font-bold">الشحن وتتبع الطلب</h2></div><button aria-label="إغلاق" onClick={() => setShippingOrderId(null)} className="rounded-lg p-2 text-[#789086] hover:bg-[#f2f6f2]"><X size={19} /></button></div><div className="mt-6 grid gap-3 sm:grid-cols-2"><label className="text-sm font-semibold">شركة الشحن<input value={shippingForm.carrier} onChange={event => setShippingForm(form => ({ ...form, carrier: event.target.value }))} className="mt-2 w-full rounded-xl border border-[#dce6df] px-3 py-2.5 text-sm font-normal outline-none focus:border-[#8fb7a2]" placeholder="مثال: سمسا" /></label><label className="text-sm font-semibold">رقم التتبع<input value={shippingForm.trackingNumber} onChange={event => setShippingForm(form => ({ ...form, trackingNumber: event.target.value }))} className="mt-2 w-full rounded-xl border border-[#dce6df] px-3 py-2.5 text-sm font-normal outline-none focus:border-[#8fb7a2]" placeholder="رقم الشحنة" /></label><label className="text-sm font-semibold">حالة الشحنة<select value={shippingForm.status} onChange={event => setShippingForm(form => ({ ...form, status: event.target.value }))} className="mt-2 w-full rounded-xl border border-[#dce6df] bg-white px-3 py-2.5 text-sm font-normal outline-none focus:border-[#8fb7a2]"><option value="pending">بانتظار الشحن</option><option value="label_created">تم إنشاء بوليصة</option><option value="picked_up">استلمها الناقل</option><option value="in_transit">في الطريق</option><option value="out_for_delivery">خرجت للتسليم</option><option value="delivered">تم التسليم</option><option value="exception">استثناء</option><option value="returned">مرتجع</option></select></label><label className="text-sm font-semibold">التسليم المتوقع<input type="date" value={shippingForm.estimatedDelivery} onChange={event => setShippingForm(form => ({ ...form, estimatedDelivery: event.target.value }))} className="mt-2 w-full rounded-xl border border-[#dce6df] px-3 py-2.5 text-sm font-normal outline-none focus:border-[#8fb7a2]" /></label><label className="text-sm font-semibold sm:col-span-2">وصف الحدث<input value={shippingForm.description} onChange={event => setShippingForm(form => ({ ...form, description: event.target.value }))} className="mt-2 w-full rounded-xl border border-[#dce6df] px-3 py-2.5 text-sm font-normal outline-none focus:border-[#8fb7a2]" placeholder="مثال: وصلت الشحنة إلى مركز التوزيع" /></label><label className="text-sm font-semibold sm:col-span-2">الموقع<input value={shippingForm.location} onChange={event => setShippingForm(form => ({ ...form, location: event.target.value }))} className="mt-2 w-full rounded-xl border border-[#dce6df] px-3 py-2.5 text-sm font-normal outline-none focus:border-[#8fb7a2]" placeholder="المدينة أو مركز التوزيع" /></label></div><div className="mt-5 flex justify-end"><button onClick={saveShipping} disabled={shippingSaving} className="rounded-xl bg-[#173d33] px-5 py-2.5 text-sm font-semibold text-white disabled:opacity-60">{shippingSaving ? "جارٍ الحفظ…" : "حفظ تحديث الشحنة"}</button></div><div className="mt-7 border-t border-[#edf1ed] pt-5"><h3 className="font-bold">الخط الزمني</h3>{shipping?.events.length ? <div className="mt-4 space-y-3">{shipping.events.map(event => <div key={event.id} className="rounded-xl bg-[#f7faf7] p-3"><div className="flex items-center justify-between gap-3"><b className="text-sm text-[#356851]">{event.status}</b><time className="text-xs text-[#8a9e93]">{new Date(event.occurredAt).toLocaleString("ar-SA")}</time></div><p className="mt-1 text-sm text-[#64796e]">{event.description || "تم تحديث حالة الشحنة"}{event.location ? ` · ${event.location}` : ""}</p></div>)}</div> : <p className="mt-3 text-sm text-[#82948a]">لا توجد أحداث تتبع مسجلة بعد.</p>}</div></section></div>}
        </section>
      </div>
    </main>
  );
}
