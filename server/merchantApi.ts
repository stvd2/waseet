import express, { type NextFunction, type Request, type Response } from "express";
import { and, asc, desc, eq, gte, inArray, lt, sql } from "drizzle-orm";
import {
  inventoryVariants,
  merchantMembers,
  merchantOrderItems,
  merchantOrders,
  merchantNotifications,
  merchantPayoutRequests,
  merchantProducts,
  merchantProfiles,
  merchantShipmentEvents,
  merchantShipments,
  merchantWalletTransactions,
  merchantWallets,
  storeCategories,
  storeProducts,
} from "../drizzle/catalog-schema.js";
import { getCatalogDb } from "./catalogDb.js";
import { sdk, type AuthenticatedUser } from "./_core/sdk.js";
import { notifyOrderEvent } from "./notificationService.js";
import { principal } from "./operations.js";

const router = express.Router();
const EDIT_ROLES = new Set(["owner", "manager", "fulfillment"]);
const ORDER_STATUSES = ["new", "accepted", "processing", "ready_to_ship", "shipped", "delivered", "returned", "completed", "cancelled"] as const;
const SHIPPING_STATUSES = ["pending", "label_created", "picked_up", "in_transit", "out_for_delivery", "delivered", "exception", "returned"] as const;
type MerchantContext = { user: AuthenticatedUser; merchantId: string; role: string; storeName: string; slug: string };

type MerchantRequest = Request & { merchant?: MerchantContext };

async function authenticateMerchant(req: Request): Promise<AuthenticatedUser> {
  try {
    return await sdk.authenticateRequest(req);
  } catch {
    const legacy = await principal(req, true);
    if (!legacy) throw new Error("MERCHANT_AUTH_REQUIRED");
    const now = new Date();
    return {
      id: Number(legacy.id) || -1,
      openId: `legacy:${legacy.id}`,
      name: legacy.name,
      email: null,
      loginMethod: "legacy",
      teamRole: "owner",
      role: "user",
      createdAt: now,
      updatedAt: now,
      lastSignedIn: now,
    } as AuthenticatedUser;
  }
}

function sameOrigin(req: Request, res: Response, next: NextFunction) {
  const origin = req.get("origin");
  const host = req.get("x-forwarded-host") || req.get("host");
  const proto = req.get("x-forwarded-proto")?.split(",")[0]?.trim() || req.protocol;
  if (!origin || !host) return res.status(403).json({ error: "الطلب غير مسموح" });
  try {
    const parsed = new URL(origin);
    if (parsed.host.toLowerCase() !== host.toLowerCase() || parsed.protocol !== `${proto}:`) return res.status(403).json({ error: "الطلب غير مسموح" });
  } catch {
    return res.status(403).json({ error: "الطلب غير مسموح" });
  }
  next();
}

async function ensureMerchant(user: AuthenticatedUser) {
  const db = getCatalogDb();
  let profile = (await db.select().from(merchantProfiles).where(eq(merchantProfiles.ownerOpenId, user.openId)).limit(1))[0];
  if (!profile) {
    const canBootstrap = user.role === "admin" || user.teamRole === "owner" || user.teamRole === "admin";
    if (!canBootstrap) return null;
    const merchantId = `merchant-${user.openId.slice(0, 32).replace(/[^a-zA-Z0-9_-]/g, "-")}`;
    const slug = `store-${user.openId.slice(0, 12).toLowerCase().replace(/[^a-z0-9]/g, "0")}`;
    [profile] = await db.insert(merchantProfiles).values({
      id: merchantId,
      ownerOpenId: user.openId,
      storeName: user.name?.trim() ? `متجر ${user.name.trim()}` : "متجر نَسْج",
      slug,
      status: "active",
    }).onConflictDoNothing().returning();
    profile ??= (await db.select().from(merchantProfiles).where(eq(merchantProfiles.ownerOpenId, user.openId)).limit(1))[0];
    if (!profile) return null;
    await db.insert(merchantMembers).values({ merchantId: profile.id, openId: user.openId, role: "owner" }).onConflictDoNothing();
    const existingProducts = await db.select({ id: storeProducts.id }).from(storeProducts).limit(5000);
    if (existingProducts.length) {
      await db.insert(merchantProducts).values(existingProducts.map(product => ({ merchantId: profile!.id, productId: product.id }))).onConflictDoNothing();
    }
  }
  const membership = (await db.select({ role: merchantMembers.role }).from(merchantMembers).where(and(eq(merchantMembers.merchantId, profile.id), eq(merchantMembers.openId, user.openId))).limit(1))[0];
  if (!membership) return null;
  return { user, merchantId: profile.id, role: membership.role, storeName: profile.storeName, slug: profile.slug } satisfies MerchantContext;
}

async function merchantOnly(req: MerchantRequest, res: Response, next: NextFunction) {
  try {
    const user = await authenticateMerchant(req);
    const merchant = await ensureMerchant(user);
    if (!merchant) return res.status(403).json({ error: "لا تملك صلاحية الوصول إلى مساحة التاجر" });
    if (merchant.role === "viewer" && req.method !== "GET") return res.status(403).json({ error: "صلاحية العرض فقط" });
    req.merchant = merchant;
    next();
  } catch {
    return res.status(401).json({ error: "يلزم تسجيل الدخول بحساب التاجر" });
  }
}

function requireEdit(req: MerchantRequest, res: Response, next: NextFunction) {
  if (!req.merchant || !EDIT_ROLES.has(req.merchant.role)) return res.status(403).json({ error: "لا تملك صلاحية التعديل" });
  next();
}

function requireFinance(req: MerchantRequest, res: Response, next: NextFunction) {
  if (!req.merchant || !["owner", "manager"].includes(req.merchant.role)) return res.status(403).json({ error: "لا تملك صلاحية إدارة السحب المالي" });
  next();
}

async function ensureWallet(db: ReturnType<typeof getCatalogDb>, merchantId: string) {
  await db.insert(merchantWallets).values({ merchantId }).onConflictDoNothing({ target: merchantWallets.merchantId });
  const [wallet] = await db.select().from(merchantWallets).where(eq(merchantWallets.merchantId, merchantId)).limit(1);
  if (!wallet) throw new Error("تعذر إنشاء محفظة التاجر");
  return wallet;
}

async function syncStorefrontOrders(merchantId: string) {
  const db = getCatalogDb();
  try {
    const assignments = await db.select({ id: merchantProducts.id, productId: merchantProducts.productId, price: merchantProducts.price, commissionBps: merchantProducts.commissionBps, title: storeProducts.title })
      .from(merchantProducts).innerJoin(storeProducts, eq(merchantProducts.productId, storeProducts.id))
      .where(eq(merchantProducts.merchantId, merchantId));
    if (!assignments.length) return;
    const byProduct = new Map(assignments.map(assignment => [assignment.productId, assignment]));
    const rows = await db.execute(sql`
      select o.id as source_order_id, o.city, o.items, o.amount, o.created_at
      from public.nasj_orders o
      where o.items is not null
        and exists (
          select 1 from jsonb_array_elements(o.items) line
          where (line->>'id')::integer in (${sql.join(assignments.map(assignment => sql`${assignment.productId}`), sql`, `)})
        )
        and not exists (select 1 from public.merchant_orders mo where mo.source_order_id = o.id)
      order by o.created_at asc, o.id asc
      limit 100
    `) as Array<{ source_order_id: number; city: string; items: unknown; amount: unknown; created_at: Date }>;
    for (const row of rows) {
      const rawItems = Array.isArray(row.items) ? row.items : [];
      const items = rawItems.flatMap(value => {
        if (!value || typeof value !== "object") return [];
        const item = value as Record<string, unknown>;
        const assignment = byProduct.get(Number(item.id));
        const quantity = Number(item.qty);
        if (!assignment || !Number.isSafeInteger(quantity) || quantity < 1) return [];
        const unitPrice = Number(assignment.price ?? item.price ?? 0);
        return [{ assignment, quantity, unitPrice, size: typeof item.size === "string" ? item.size : "", color: typeof item.color === "string" ? item.color : "", design: typeof item.design === "string" ? item.design : "" }];
      });
      if (!items.length) continue;
      const amount = row.amount && typeof row.amount === "object" ? row.amount as Record<string, unknown> : {};
      const subtotal = items.reduce((sum, item) => sum + Math.round(item.unitPrice * item.quantity), 0);
      const shippingFee = Number.isFinite(Number(amount.ship)) ? Math.max(0, Math.round(Number(amount.ship) / Math.max(1, new Set(items.map(item => item.assignment.id)).size))) : 0;
      const commission = items.reduce((sum, item) => sum + Math.round(item.unitPrice * item.quantity * item.assignment.commissionBps / 10000), 0);
      await db.transaction(async tx => {
        const [created] = await tx.insert(merchantOrders).values({ sourceOrderId: Number(row.source_order_id), merchantId, customerName: "عميل المتجر", city: row.city ?? "", status: "new", subtotal, shippingFee, commission, paymentStatus: "pending", createdAt: new Date(row.created_at), updatedAt: new Date() }).onConflictDoNothing({ target: merchantOrders.sourceOrderId }).returning({ id: merchantOrders.id });
        if (!created) return;
        await tx.insert(merchantOrderItems).values(items.map(item => ({ orderId: created.id, merchantProductId: item.assignment.id, productTitle: item.assignment.title, size: item.size, color: item.color, design: item.design, quantity: item.quantity, unitPrice: Math.round(item.unitPrice) })));
      });
    }
  } catch (error) {
    console.error("Storefront order sync failed:", error instanceof Error ? error.message : error);
  }
}

async function creditCompletedOrder(merchantId: string, order: typeof merchantOrders.$inferSelect) {
  if (order.status !== "completed") return;
  const amount = Math.max(0, order.subtotal + order.shippingFee - order.commission);
  if (amount <= 0) return;
  const db = getCatalogDb();
  await db.transaction(async tx => {
    await tx.insert(merchantWallets).values({ merchantId }).onConflictDoNothing({ target: merchantWallets.merchantId });
    const [wallet] = await tx.select().from(merchantWallets).where(eq(merchantWallets.merchantId, merchantId)).limit(1);
    if (!wallet) throw new Error("تعذر الوصول إلى محفظة التاجر");
    const [entry] = await tx.insert(merchantWalletTransactions).values({
      walletId: wallet.id, merchantId, orderId: order.id, type: "earning", amount,
      balanceAfter: wallet.availableBalance + amount, reference: `order:${order.id}:earning`,
      description: `أرباح الطلب #${order.id}`, metadata: { subtotal: order.subtotal, shippingFee: order.shippingFee, commission: order.commission },
    }).onConflictDoNothing({ target: merchantWalletTransactions.reference }).returning({ id: merchantWalletTransactions.id });
    if (!entry) return;
    await tx.update(merchantWallets).set({
      availableBalance: sql`${merchantWallets.availableBalance} + ${amount}`,
      lifetimeEarnings: sql`${merchantWallets.lifetimeEarnings} + ${amount}`,
      updatedAt: new Date(),
    }).where(eq(merchantWallets.id, wallet.id));
  });
}

router.get("/api/merchant/session", merchantOnly, (req: MerchantRequest, res) => {
  const merchant = req.merchant!;
  res.set("Cache-Control", "private, no-store").json({ authenticated: true, merchant: { id: merchant.merchantId, storeName: merchant.storeName, slug: merchant.slug, role: merchant.role }, user: { name: merchant.user.name, email: merchant.user.email } });
});

router.get("/api/merchant/products", merchantOnly, async (req: MerchantRequest, res) => {
  const merchant = req.merchant!;
  const db = getCatalogDb();
  const rows = await db.select({ assignment: merchantProducts, product: storeProducts })
    .from(merchantProducts).innerJoin(storeProducts, eq(merchantProducts.productId, storeProducts.id))
    .where(eq(merchantProducts.merchantId, merchant.merchantId)).orderBy(asc(storeProducts.sortOrder), asc(storeProducts.id));
  res.set("Cache-Control", "private, no-store").json(rows.map(row => ({ ...row.product, merchantProductId: row.assignment.id, enabled: row.assignment.enabled, price: row.assignment.price ?? Number(row.product.price) })));
});

router.patch("/api/merchant/products/:id", sameOrigin, merchantOnly, requireEdit, async (req: MerchantRequest, res) => {
  const merchantProductId = Number(req.params.id);
  const body = (req.body ?? {}) as { price?: unknown; enabled?: unknown };
  const price = typeof body.price === "number" ? body.price : Number(body.price);
  if (!Number.isSafeInteger(merchantProductId) || merchantProductId < 1 || !Number.isFinite(price) || price < 0 || price > 100000000) return res.status(400).json({ error: "بيانات المنتج غير صحيحة" });
  if (typeof body.enabled !== "boolean") return res.status(400).json({ error: "حالة المنتج غير صحيحة" });
  const db = getCatalogDb();
  const [updated] = await db.update(merchantProducts).set({ price: Number(price.toFixed(2)), enabled: body.enabled, updatedAt: new Date() })
    .where(and(eq(merchantProducts.id, merchantProductId), eq(merchantProducts.merchantId, req.merchant!.merchantId))).returning();
  if (!updated) return res.status(404).json({ error: "المنتج غير موجود" });
  res.set("Cache-Control", "private, no-store").json({ merchantProductId: updated.id, price: updated.price, enabled: updated.enabled });
});

router.get("/api/merchant/inventory", merchantOnly, async (req: MerchantRequest, res) => {
  const merchant = req.merchant!;
  const db = getCatalogDb();
  const rows = await db.select({ inventory: inventoryVariants, product: storeProducts, assignment: merchantProducts })
    .from(inventoryVariants)
    .innerJoin(merchantProducts, eq(inventoryVariants.merchantProductId, merchantProducts.id))
    .innerJoin(storeProducts, eq(merchantProducts.productId, storeProducts.id))
    .where(eq(merchantProducts.merchantId, merchant.merchantId)).orderBy(asc(inventoryVariants.onHand), asc(inventoryVariants.id));
  res.set("Cache-Control", "private, no-store").json(rows.map(row => ({ ...row.inventory, productId: row.product.id, productTitle: row.product.title })));
});

router.get("/api/merchant/orders", merchantOnly, async (req: MerchantRequest, res) => {
  const merchant = req.merchant!;
  await syncStorefrontOrders(merchant.merchantId);
  const db = getCatalogDb();
  const orders = await db.select().from(merchantOrders).where(eq(merchantOrders.merchantId, merchant.merchantId)).orderBy(desc(merchantOrders.createdAt), desc(merchantOrders.id)).limit(100);
  const ids = orders.map(order => order.id);
  const items = ids.length ? await db.select().from(merchantOrderItems).where(inArray(merchantOrderItems.orderId, ids)) : [];
  res.set("Cache-Control", "private, no-store").json(orders.map(order => ({ ...order, items: items.filter(item => item.orderId === order.id) })));
});

router.get("/api/merchant/reports", merchantOnly, async (req: MerchantRequest, res) => {
  const db = getCatalogDb();
  const now = new Date();
  const to = typeof req.query.to === "string" && !Number.isNaN(Date.parse(req.query.to)) ? new Date(req.query.to) : now;
  to.setHours(23, 59, 59, 999);
  const from = typeof req.query.from === "string" && !Number.isNaN(Date.parse(req.query.from)) ? new Date(req.query.from) : new Date(to.getTime() - 29 * 86400000);
  from.setHours(0, 0, 0, 0);
  if (from >= to || to.getTime() - from.getTime() > 366 * 86400000) return res.status(400).json({ error: "الفترة الزمنية غير صحيحة أو تتجاوز سنة" });
  const [orders, inventory] = await Promise.all([
    db.select().from(merchantOrders).where(and(eq(merchantOrders.merchantId, req.merchant!.merchantId), gte(merchantOrders.createdAt, from), lt(merchantOrders.createdAt, new Date(to.getTime() + 1)))).orderBy(asc(merchantOrders.createdAt)).limit(5000),
    db.select().from(inventoryVariants).innerJoin(merchantProducts, eq(inventoryVariants.merchantProductId, merchantProducts.id)).where(eq(merchantProducts.merchantId, req.merchant!.merchantId)).limit(5000),
  ]);
  const items = orders.length ? await db.select().from(merchantOrderItems).where(inArray(merchantOrderItems.orderId, orders.map(order => order.id))).limit(20000) : [];
  const productCategories = await db.select({ merchantProductId: merchantProducts.id, categoryName: storeCategories.name })
    .from(merchantProducts)
    .innerJoin(storeProducts, eq(merchantProducts.productId, storeProducts.id))
    .innerJoin(storeCategories, eq(storeProducts.categoryId, storeCategories.id))
    .where(eq(merchantProducts.merchantId, req.merchant!.merchantId));
  const completed = orders.filter(order => ["delivered", "completed"].includes(order.status));
  const cancelled = orders.filter(order => ["cancelled", "returned"].includes(order.status));
  const sum = (values: number[]) => values.reduce((total, value) => total + value, 0);
  const grossSales = sum(completed.map(order => order.subtotal));
  const shippingRevenue = sum(completed.map(order => order.shippingFee));
  const commissions = sum(completed.map(order => order.commission));
  const days = Math.max(1, Math.ceil((to.getTime() - from.getTime()) / 86400000));
  const dailySales = Array.from({ length: Math.min(days, 31) }, (_, index) => {
    const date = new Date(from);
    date.setDate(date.getDate() + (days > 31 ? days - 31 + index : index));
    const next = new Date(date);
    next.setDate(next.getDate() + 1);
    const dayOrders = completed.filter(order => order.createdAt >= date && order.createdAt < next);
    return { date: date.toISOString().slice(0, 10), label: date.toLocaleDateString("ar-SA", { day: "numeric", month: "short" }), sales: sum(dayOrders.map(order => order.subtotal)), orders: dayOrders.length };
  });
  const productMap = new Map<string, { productTitle: string; quantity: number; sales: number }>();
  for (const item of items) {
    const order = orders.find(candidate => candidate.id === item.orderId);
    if (!order || !["delivered", "completed"].includes(order.status)) continue;
    const current = productMap.get(item.productTitle) ?? { productTitle: item.productTitle, quantity: 0, sales: 0 };
    current.quantity += item.quantity;
    current.sales += item.quantity * item.unitPrice;
    productMap.set(item.productTitle, current);
  }
  const topProducts = [...productMap.values()].sort((a, b) => b.sales - a.sales).slice(0, 10);
  const categoryNames = new Map(productCategories.map(row => [String(row.merchantProductId), row.categoryName]));
  const categoryMap = new Map<string, { name: string; sales: number; quantity: number }>();
  for (const item of items) {
    const order = orders.find(candidate => candidate.id === item.orderId);
    if (!order || !["delivered", "completed"].includes(order.status)) continue;
    const name = categoryNames.get(String(item.merchantProductId)) ?? "غير مصنف";
    const current = categoryMap.get(name) ?? { name, sales: 0, quantity: 0 };
    current.sales += item.quantity * item.unitPrice;
    current.quantity += item.quantity;
    categoryMap.set(name, current);
  }
  const categoryTotal = [...categoryMap.values()].reduce((total, category) => total + category.sales, 0);
  const categorySales = [...categoryMap.values()].sort((a, b) => b.sales - a.sales).slice(0, 10).map(category => ({ ...category, percentage: categoryTotal ? Number(((category.sales / categoryTotal) * 100).toFixed(1)) : 0 }));
  const statusCounts = orders.reduce<Record<string, number>>((result, order) => { result[order.status] = (result[order.status] ?? 0) + 1; return result; }, {});
  const paymentCounts = orders.reduce<Record<string, number>>((result, order) => { result[order.paymentStatus] = (result[order.paymentStatus] ?? 0) + 1; return result; }, {});
  const availableInventory = inventory.reduce((total, row) => total + row.inventory_variants.onHand - row.inventory_variants.reserved, 0);
  res.set("Cache-Control", "private, no-store").json({ period: { from: from.toISOString().slice(0, 10), to: to.toISOString().slice(0, 10), days }, kpis: { orders: orders.length, completedOrders: completed.length, cancelledOrders: cancelled.length, grossSales, shippingRevenue, commissions, netSales: grossSales + shippingRevenue - commissions, averageOrderValue: completed.length ? Math.round(grossSales / completed.length) : 0, conversionRate: orders.length ? Number(((completed.length / orders.length) * 100).toFixed(1)) : 0, availableInventory, lowStock: inventory.filter(row => row.inventory_variants.onHand - row.inventory_variants.reserved <= row.inventory_variants.reorderPoint).length }, dailySales, topProducts, categorySales, statusCounts, paymentCounts });
});

router.get("/api/merchant/wallet", merchantOnly, async (req: MerchantRequest, res) => {
  const wallet = await ensureWallet(getCatalogDb(), req.merchant!.merchantId);
  res.set("Cache-Control", "private, no-store").json(wallet);
});

router.get("/api/merchant/wallet/transactions", merchantOnly, async (req: MerchantRequest, res) => {
  const transactions = await getCatalogDb().select().from(merchantWalletTransactions).where(eq(merchantWalletTransactions.merchantId, req.merchant!.merchantId)).orderBy(desc(merchantWalletTransactions.createdAt), desc(merchantWalletTransactions.id)).limit(100);
  res.set("Cache-Control", "private, no-store").json(transactions);
});

router.get("/api/merchant/payouts", merchantOnly, async (req: MerchantRequest, res) => {
  const payouts = await getCatalogDb().select().from(merchantPayoutRequests).where(eq(merchantPayoutRequests.merchantId, req.merchant!.merchantId)).orderBy(desc(merchantPayoutRequests.createdAt), desc(merchantPayoutRequests.id)).limit(100);
  res.set("Cache-Control", "private, no-store").json(payouts);
});

router.post("/api/merchant/payouts", sameOrigin, merchantOnly, requireFinance, async (req: MerchantRequest, res) => {
  const body = (req.body ?? {}) as { amount?: unknown; method?: unknown; accountName?: unknown; accountReference?: unknown };
  const amount = typeof body.amount === "number" ? Math.floor(body.amount) : Number(body.amount);
  const method = typeof body.method === "string" ? body.method : "";
  const accountName = typeof body.accountName === "string" ? body.accountName.trim().slice(0, 160) : "";
  const accountReference = typeof body.accountReference === "string" ? body.accountReference.trim().slice(0, 240) : "";
  if (!Number.isSafeInteger(amount) || amount < 100 || !["bank_transfer", "stc_pay", "paypal"].includes(method) || accountName.length < 1 || accountReference.length < 4) return res.status(400).json({ error: "بيانات طلب السحب غير صحيحة، والحد الأدنى للسحب 100" });
  try {
    const payout = await getCatalogDb().transaction(async tx => {
      await tx.insert(merchantWallets).values({ merchantId: req.merchant!.merchantId }).onConflictDoNothing({ target: merchantWallets.merchantId });
      const [wallet] = await tx.select().from(merchantWallets).where(eq(merchantWallets.merchantId, req.merchant!.merchantId)).limit(1);
      if (!wallet || wallet.availableBalance < amount) throw new Error("INSUFFICIENT_BALANCE");
      const [created] = await tx.insert(merchantPayoutRequests).values({ merchantId: req.merchant!.merchantId, walletId: wallet.id, amount, fee: 0, netAmount: amount, method, accountName, accountReference }).returning();
      const balanceAfter = wallet.availableBalance - amount;
      await tx.update(merchantWallets).set({ availableBalance: balanceAfter, updatedAt: new Date() }).where(eq(merchantWallets.id, wallet.id));
      await tx.insert(merchantWalletTransactions).values({ walletId: wallet.id, merchantId: req.merchant!.merchantId, payoutId: created.id, type: "withdrawal", amount, balanceAfter, reference: `payout:${created.id}:hold`, description: `حجز طلب السحب #${created.id}`, metadata: { method } });
      return created;
    });
    res.status(201).json(payout);
  } catch (error) {
    if (error instanceof Error && error.message === "INSUFFICIENT_BALANCE") return res.status(400).json({ error: "الرصيد المتاح لا يكفي لطلب السحب" });
    console.error("Payout creation failed:", error);
    res.status(500).json({ error: "تعذر إنشاء طلب السحب" });
  }
});

router.get("/api/merchant/notifications", merchantOnly, async (req: MerchantRequest, res) => {
  const db = getCatalogDb();
  const notifications = await db.select().from(merchantNotifications).where(eq(merchantNotifications.merchantId, req.merchant!.merchantId)).orderBy(desc(merchantNotifications.createdAt), desc(merchantNotifications.id)).limit(100);
  res.set("Cache-Control", "private, no-store").json({ unread: notifications.filter(notification => !notification.readAt).length, notifications });
});

router.patch("/api/merchant/notifications/:id/read", sameOrigin, merchantOnly, async (req: MerchantRequest, res) => {
  const id = Number(req.params.id);
  if (!Number.isSafeInteger(id) || id < 1) return res.status(400).json({ error: "رقم الإشعار غير صحيح" });
  const now = new Date();
  const [updated] = await getCatalogDb().update(merchantNotifications).set({ readAt: now, updatedAt: now }).where(and(eq(merchantNotifications.id, id), eq(merchantNotifications.merchantId, req.merchant!.merchantId))).returning({ id: merchantNotifications.id, readAt: merchantNotifications.readAt });
  if (!updated) return res.status(404).json({ error: "الإشعار غير موجود" });
  res.json(updated);
});

router.get("/api/merchant/orders/:id/shipping", merchantOnly, async (req: MerchantRequest, res) => {
  const orderId = Number(req.params.id);
  if (!Number.isSafeInteger(orderId) || orderId < 1) return res.status(400).json({ error: "رقم الطلب غير صحيح" });
  const db = getCatalogDb();
  const [order] = await db.select({ id: merchantOrders.id }).from(merchantOrders).where(and(eq(merchantOrders.id, orderId), eq(merchantOrders.merchantId, req.merchant!.merchantId))).limit(1);
  if (!order) return res.status(404).json({ error: "الطلب غير موجود" });
  const [shipment] = await db.select().from(merchantShipments).where(eq(merchantShipments.orderId, orderId)).limit(1);
  const events = shipment ? await db.select().from(merchantShipmentEvents).where(eq(merchantShipmentEvents.shipmentId, shipment.id)).orderBy(desc(merchantShipmentEvents.occurredAt), desc(merchantShipmentEvents.id)).limit(50) : [];
  res.set("Cache-Control", "private, no-store").json({ shipment: shipment ?? null, events });
});

router.patch("/api/merchant/orders/:id/shipping", sameOrigin, merchantOnly, requireEdit, async (req: MerchantRequest, res) => {
  const orderId = Number(req.params.id);
  const body = (req.body ?? {}) as { carrier?: unknown; trackingNumber?: unknown; status?: unknown; estimatedDelivery?: unknown; labelUrl?: unknown; description?: unknown; location?: unknown };
  const status = typeof body.status === "string" ? body.status : "pending";
  if (!Number.isSafeInteger(orderId) || orderId < 1 || !(SHIPPING_STATUSES as readonly string[]).includes(status)) return res.status(400).json({ error: "بيانات الشحن غير صحيحة" });
  const db = getCatalogDb();
  const [order] = await db.select({ id: merchantOrders.id, status: merchantOrders.status, customerName: merchantOrders.customerName, customerEmail: merchantOrders.customerEmail, customerPhone: merchantOrders.customerPhone }).from(merchantOrders).where(and(eq(merchantOrders.id, orderId), eq(merchantOrders.merchantId, req.merchant!.merchantId))).limit(1);
  if (!order) return res.status(404).json({ error: "الطلب غير موجود" });
  const [existing] = await db.select().from(merchantShipments).where(eq(merchantShipments.orderId, orderId)).limit(1);
  const now = new Date();
  const estimatedDelivery = typeof body.estimatedDelivery === "string" && body.estimatedDelivery ? new Date(`${body.estimatedDelivery}T00:00:00.000Z`) : undefined;
  if (estimatedDelivery && Number.isNaN(estimatedDelivery.getTime())) return res.status(400).json({ error: "تاريخ التسليم المتوقع غير صحيح" });
  const values = {
    carrier: typeof body.carrier === "string" ? body.carrier.trim().slice(0, 120) : existing?.carrier ?? "",
    trackingNumber: typeof body.trackingNumber === "string" ? body.trackingNumber.trim().slice(0, 120) : existing?.trackingNumber ?? "",
    status,
    estimatedDelivery,
    labelUrl: typeof body.labelUrl === "string" ? body.labelUrl.trim().slice(0, 500) : existing?.labelUrl ?? "",
    lastEvent: typeof body.description === "string" ? body.description.trim().slice(0, 500) : existing?.lastEvent ?? "",
    lastEventAt: now,
    shippedAt: ["picked_up", "in_transit", "out_for_delivery", "delivered"].includes(status) ? existing?.shippedAt ?? now : existing?.shippedAt ?? null,
    deliveredAt: status === "delivered" ? existing?.deliveredAt ?? now : existing?.deliveredAt ?? null,
    updatedAt: now,
  };
  const [shipment] = existing
    ? await db.update(merchantShipments).set(values).where(eq(merchantShipments.id, existing.id)).returning()
    : await db.insert(merchantShipments).values({ orderId, ...values }).returning();
  await db.insert(merchantShipmentEvents).values({ shipmentId: shipment.id, status, description: values.lastEvent, location: typeof body.location === "string" ? body.location.trim().slice(0, 160) : "", occurredAt: now });
  const orderStatus = status === "delivered" ? "delivered" : ["picked_up", "in_transit", "out_for_delivery"].includes(status) ? "shipped" : order.status;
  if (orderStatus !== order.status) await db.update(merchantOrders).set({ status: orderStatus, updatedAt: now }).where(eq(merchantOrders.id, orderId));
  void notifyOrderEvent({ merchantId: req.merchant!.merchantId, merchantEmail: req.merchant!.user.email, customerEmail: order.customerEmail, customerPhone: order.customerPhone, orderId, customerName: order.customerName, eventType: "shipping_update", status, carrier: shipment.carrier, trackingNumber: shipment.trackingNumber, description: values.lastEvent }).catch(error => console.error("Notification enqueue failed:", error));
  const events = await db.select().from(merchantShipmentEvents).where(eq(merchantShipmentEvents.shipmentId, shipment.id)).orderBy(desc(merchantShipmentEvents.occurredAt), desc(merchantShipmentEvents.id)).limit(50);
  res.set("Cache-Control", "private, no-store").json({ shipment, events });
});

router.get("/api/merchant/dashboard", merchantOnly, async (req: MerchantRequest, res) => {
  const merchant = req.merchant!;
  await syncStorefrontOrders(merchant.merchantId);
  const db = getCatalogDb();
  const [products, inventory, orders] = await Promise.all([
    db.select({ assignment: merchantProducts, product: storeProducts }).from(merchantProducts).innerJoin(storeProducts, eq(merchantProducts.productId, storeProducts.id)).where(eq(merchantProducts.merchantId, merchant.merchantId)),
    db.select().from(inventoryVariants).innerJoin(merchantProducts, eq(inventoryVariants.merchantProductId, merchantProducts.id)).where(eq(merchantProducts.merchantId, merchant.merchantId)),
    db.select().from(merchantOrders).where(eq(merchantOrders.merchantId, merchant.merchantId)).orderBy(desc(merchantOrders.createdAt), desc(merchantOrders.id)).limit(100),
  ]);
  const orderItems = orders.length ? await db.select().from(merchantOrderItems).where(inArray(merchantOrderItems.orderId, orders.map(order => order.id))) : [];
  const salesOrders = orders.filter(order => ["delivered", "completed"].includes(order.status));
  const lowStock = inventory.filter(row => row.inventory_variants.onHand - row.inventory_variants.reserved <= row.inventory_variants.reorderPoint);
  const byStatus = orders.reduce<Record<string, number>>((result, order) => { result[order.status] = (result[order.status] ?? 0) + 1; return result; }, {});
  const subtotal = salesOrders.reduce((sum, order) => sum + order.subtotal, 0);
  const commission = salesOrders.reduce((sum, order) => sum + order.commission, 0);
  const salesByDay = Array.from({ length: 7 }, (_, offset) => {
    const date = new Date();
    date.setHours(0, 0, 0, 0);
    date.setDate(date.getDate() - (6 - offset));
    const next = new Date(date);
    next.setDate(next.getDate() + 1);
    const dayOrders = salesOrders.filter(order => order.createdAt >= date && order.createdAt < next);
    return { day: date.toLocaleDateString("ar-SA", { weekday: "short" }), sales: dayOrders.reduce((sum, order) => sum + order.subtotal, 0), orders: dayOrders.length };
  });
  res.set("Cache-Control", "private, no-store").json({
    merchant: { id: merchant.merchantId, storeName: merchant.storeName, slug: merchant.slug, role: merchant.role },
    metrics: { products: products.length, activeProducts: products.filter(row => row.assignment.enabled && row.product.visible).length, orders: orders.length, pendingOrders: orders.filter(order => !["completed", "cancelled", "returned"].includes(order.status)).length, sales: subtotal, commission, net: subtotal - commission, inventoryUnits: inventory.reduce((sum, row) => sum + row.inventory_variants.onHand, 0), lowStock: lowStock.length },
    orders: orders.slice(0, 12).map(order => ({ ...order, items: orderItems.filter(item => item.orderId === order.id) })),
    recentActivity: orders.slice(0, 12).map(order => ({ id: order.id, productName: orderItems.filter(item => item.orderId === order.id).map(item => item.productTitle).join("، ") || `طلب من ${order.customerName}`, productImage: "", customerName: order.customerName, status: order.status, createdAt: order.createdAt })),
    salesByDay,
    inventoryAlerts: lowStock.slice(0, 12).map(row => ({ ...row.inventory_variants, productId: row.merchant_products.productId })),
    orderStatusCounts: byStatus,
    capabilities: { sales: true, inventory: true, orders: true },
  });
});

router.patch("/api/merchant/orders/:id", sameOrigin, merchantOnly, requireEdit, async (req: MerchantRequest, res) => {
  const id = Number(req.params.id);
  const status = (req.body as { status?: unknown })?.status;
  if (!Number.isSafeInteger(id) || id < 1 || typeof status !== "string" || !(ORDER_STATUSES as readonly string[]).includes(status)) return res.status(400).json({ error: "حالة الطلب غير صحيحة" });
  const db = getCatalogDb();
  const [updated] = await db.update(merchantOrders).set({ status, updatedAt: new Date() }).where(and(eq(merchantOrders.id, id), eq(merchantOrders.merchantId, req.merchant!.merchantId))).returning();
  if (!updated) return res.status(404).json({ error: "الطلب غير موجود" });
  if (updated.status === "completed") {
    try {
      await creditCompletedOrder(req.merchant!.merchantId, updated);
    } catch (error) {
      console.error("Wallet credit failed:", error);
      return res.status(500).json({ error: "تم تحديث الطلب لكن تعذر اعتماد الأرباح" });
    }
  }
  void notifyOrderEvent({ merchantId: req.merchant!.merchantId, merchantEmail: req.merchant!.user.email, customerEmail: updated.customerEmail, customerPhone: updated.customerPhone, orderId: updated.id, customerName: updated.customerName, eventType: "order_status", status }).catch(error => console.error("Notification enqueue failed:", error));
  res.set("Cache-Control", "private, no-store").json(updated);
});

export default router;
