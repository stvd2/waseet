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
import { principal } from "./operations.js";
import {
  isReturnWindowElapsed,
  isSystemConfirmedPayment,
  nextMerchantStatus,
  walletBucketForPayment,
  configuredReturnWindowDays,
} from "./merchantOrderPolicy.js";

const router = express.Router();
// Vercel rewrites nested URLs to the existing single-segment function.
router.use((req, _res, next) => {
  const id = String(req.query.nasjId ?? "");
  if (req.path === "/wallet-history") req.url = "/wallet/transactions";
  if (/^\d+$/.test(id)) {
    if (req.path === "/order-shipping") req.url = "/orders/"+id+"/shipping";
    if (req.path === "/order-status") req.url = "/orders/"+id;
    if (req.path === "/read-notice") req.url = "/notifications/"+id+"/read";
  }
  next();
});
const EDIT_ROLES = new Set(["owner", "manager", "fulfillment"]);
const ORDER_STATUSES = ["new", "accepted", "processing", "ready_to_ship", "shipped", "delivered", "returned", "completed", "cancelled"] as const;
const SHIPPING_STATUSES = ["pending", "label_created", "picked_up", "in_transit", "out_for_delivery", "delivered", "exception", "returned"] as const;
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


type Tx = Parameters<Parameters<ReturnType<typeof getCatalogDb>["transaction"]>[0]>[0];
type MerchantRequest = Request & {
  merchant: { merchantId:string; storeName:string; slug:string; role:string;
    user: { name:string; email:null } };
};
type Reply = { status(code:number): Reply; json(body:unknown): void };

// Bind all queries, including nested savepoints, to one authenticated tenant.
// Reply only after COMMIT so a failed transaction cannot look successful.
function scoped(work:(req:MerchantRequest,res:Reply,db:Tx)=>Promise<unknown>, permission?: "finance"|"edit") {
  return async (req:Request,res:Response) => {
    res.set("Cache-Control","private, no-store");
    try {
      const account = await principal(req,true);
      if (!account) return res.status(401).json({authenticated:false,error:"سجّل دخول التاجر أولًا"});
      let code=200, result:unknown;
      const reply:Reply={status(n){code=n;return this},json(value){result=value}};
      const rollback = new Error("rollback");
      await getCatalogDb().transaction(async db=>{
        await db.execute(sql`select set_config('nasj.vendor', ${account.id}::text, true)`);
        const openId="legacy:"+account.id;
        const id="merchant-"+account.id;
        const [existing]=await db.select().from(merchantProfiles).where(eq(merchantProfiles.ownerOpenId,openId)).limit(1);
        if (!existing) {
          await db.insert(merchantProfiles).values({id,ownerOpenId:openId,slug:"store-"+account.id,storeName:account.name}).onConflictDoNothing();
          await db.insert(merchantMembers).values({merchantId:id,openId,role:"owner"}).onConflictDoNothing();
        }
        const [member]=await db.select({role:merchantMembers.role,storeName:merchantProfiles.storeName,slug:merchantProfiles.slug})
          .from(merchantMembers).innerJoin(merchantProfiles,eq(merchantMembers.merchantId,merchantProfiles.id))
          .where(and(eq(merchantProfiles.id,id),eq(merchantProfiles.status,"active"),eq(merchantMembers.openId,openId))).limit(1);
        if (!member || (permission==="finance" && !["owner","manager"].includes(member.role)) ||
            (req.method!=="GET" && !EDIT_ROLES.has(member.role))) {
          code=403; result={error:"لا تملك صلاحية هذا الإجراء"};throw rollback;
        }
        if (req.path==="/session" && member.role==="owner") {
          await db.execute(sql`insert into public.merchant_products(merchant_id,product_id)
            select ${id},product from nasj_ops.listings where merchant=${account.id}::uuid
            on conflict(merchant_id,product_id) do nothing`);
        }
        const scopedReq=req as MerchantRequest;
        scopedReq.merchant={...member,merchantId:id,user:{name:account.name,email:null}};
        await work(scopedReq,reply,db);
        if(code>=400) throw rollback;
      }).catch(err=>{if(err!==rollback) throw err});
      return res.status(code).json(result);
    } catch {
      return res.status(503).json({error:"تعذّر تحميل بيانات التاجر. أعد المحاولة."});
    }
  };
}

async function recordNotice(db:Tx, merchantId:string, orderId:number, eventType:string, status:string) {
  await db.insert(merchantNotifications).values({
    merchantId, orderId, eventType, audience:"merchant",channel:"email",recipient:"",
    status:"skipped",eventKey:[merchantId,orderId,eventType,status].join(":"),
    subject:"تحديث الطلب #"+orderId,body:"حالة الطلب #"+orderId+" · "+status
  }).onConflictDoNothing();
}

async function ensureWallet(db: Tx, merchantId: string) {
  await db.insert(merchantWallets).values({ merchantId }).onConflictDoNothing({ target: merchantWallets.merchantId });
  const [wallet] = await db.select().from(merchantWallets).where(eq(merchantWallets.merchantId, merchantId)).limit(1);
  if (!wallet) throw new Error("تعذر إنشاء محفظة التاجر");
  return wallet;
}

async function syncStorefrontOrders(parent: Tx, merchantId: string) {
  try {
    await parent.transaction(async db => {
    const assignments = await db.select({ id: merchantProducts.id, productId: merchantProducts.productId, price: merchantProducts.price, commissionBps: merchantProducts.commissionBps, title: storeProducts.title })
      .from(merchantProducts).innerJoin(storeProducts, eq(merchantProducts.productId, storeProducts.id))
      .where(eq(merchantProducts.merchantId, merchantId));
    if (!assignments.length) return;
    const byProduct = new Map(assignments.map(assignment => [assignment.productId, assignment]));
    const rows = await db.execute(sql`
      select o.id as source_order_id, o.city, o.items, o.amount, o.created_at
      from public.nasj_orders o
      where o.items is not null
        and coalesce(o.checkout_status, 'confirmed') not in ('payment_failed', 'expired')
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
        const unitPrice = Number(item.price ?? assignment.price ?? 0);
        return [{ assignment, quantity, unitPrice, size: typeof item.size === "string" ? item.size : "", color: typeof item.color === "string" ? item.color : "", design: typeof item.design === "string" ? item.design : "" }];
      });
      if (!items.length) continue;
      const amount = row.amount && typeof row.amount === "object" ? row.amount as Record<string, unknown> : {};
      const paymentStatus = amount.simulation === true ? "simulated" : "pending";
      const subtotal = items.reduce((sum, item) => sum + Math.round(item.unitPrice * item.quantity), 0);
      const shippingFee = Number.isFinite(Number(amount.ship)) ? Math.max(0, Math.round(Number(amount.ship) / Math.max(1, new Set(items.map(item => item.assignment.id)).size))) : 0;
      const commission = items.reduce((sum, item) => sum + Math.round(item.unitPrice * item.quantity * item.assignment.commissionBps / 10000), 0);
      await db.transaction(async tx => {
        const [created] = await tx.insert(merchantOrders).values({ sourceOrderId: Number(row.source_order_id), merchantId, customerName: "عميل المتجر", city: row.city ?? "", status: "new", subtotal, shippingFee, commission, paymentStatus, createdAt: new Date(row.created_at), updatedAt: new Date() }).onConflictDoNothing().returning({ id: merchantOrders.id });
        if (!created) return;
        await tx.insert(merchantOrderItems).values(items.map(item => ({ orderId: created.id, merchantProductId: item.assignment.id, productTitle: item.assignment.title, size: item.size, color: item.color, design: item.design, quantity: item.quantity, unitPrice: Math.round(item.unitPrice) })));
      });
    }
    });
  } catch (error) {
    console.error("Storefront order sync failed:", error instanceof Error ? error.message : error);
  }
}

export async function creditEligibleDeliveredOrder(db: Tx, merchantId: string, order: typeof merchantOrders.$inferSelect, now = new Date()) {
  if (order.status !== "delivered" || !isSystemConfirmedPayment(order.paymentStatus)) return false;
  const [shipment] = await db.select({ deliveredAt: merchantShipments.deliveredAt })
    .from(merchantShipments).where(eq(merchantShipments.orderId, order.id)).limit(1);
  if (!shipment?.deliveredAt || !isReturnWindowElapsed(shipment.deliveredAt, now, configuredReturnWindowDays())) return false;
  const bucket = walletBucketForPayment(order.paymentStatus);
  if (!bucket) return false;
  const amount = Math.max(0, order.subtotal + order.shippingFee - order.commission);
  if (amount <= 0) return false;
  const simulated = order.paymentStatus === "simulated";
  await db.transaction(async tx => {
    await tx.insert(merchantWallets).values({ merchantId }).onConflictDoNothing({ target: merchantWallets.merchantId });
    const [wallet] = await tx.select().from(merchantWallets).where(eq(merchantWallets.merchantId, merchantId)).limit(1);
    if (!wallet) throw new Error("تعذر الوصول إلى محفظة التاجر");
    const balanceAfter = bucket === "available" ? wallet.availableBalance + amount : wallet.pendingBalance + amount;
    const [entry] = await tx.insert(merchantWalletTransactions).values({
      walletId: wallet.id, merchantId, orderId: order.id, type: "earning", amount,
      balanceAfter, reference: `order:${order.id}:earning`,
      description: `${simulated ? "أرباح محاكاة" : "أرباح"} الطلب #${order.id}`,
      metadata: { subtotal: order.subtotal, shippingFee: order.shippingFee, commission: order.commission, simulated },
    }).onConflictDoNothing({ target: merchantWalletTransactions.reference }).returning({ id: merchantWalletTransactions.id });
    if (!entry) return;
    await tx.update(merchantWallets).set({
      ...(bucket === "available" ? { availableBalance: sql`${merchantWallets.availableBalance} + ${amount}` } : { pendingBalance: sql`${merchantWallets.pendingBalance} + ${amount}` }),
      lifetimeEarnings: sql`${merchantWallets.lifetimeEarnings} + ${amount}`,
      updatedAt: new Date(),
    }).where(eq(merchantWallets.id, wallet.id));
  });
  return true;
}

async function settleEligibleDeliveredOrders(db: Tx, merchantId: string, now = new Date()) {
  const eligible = await db.select().from(merchantOrders)
    .where(and(eq(merchantOrders.merchantId, merchantId), eq(merchantOrders.status, "delivered")))
    .limit(500);
  for (const order of eligible) await creditEligibleDeliveredOrder(db, merchantId, order, now);
}

router.get("/session", scoped(async (req,res,db) => {
  const merchant = req.merchant!;
  res.json({ authenticated: true, merchant: { id: merchant.merchantId, storeName: merchant.storeName, slug: merchant.slug, role: merchant.role }, user: { name: merchant.user.name, email: merchant.user.email } });
}));

router.get("/products", scoped(async (req,res,db) => {
  const merchant = req.merchant!;
  const rows = await db.select({ assignment: merchantProducts, product: storeProducts })
    .from(merchantProducts).innerJoin(storeProducts, eq(merchantProducts.productId, storeProducts.id))
    .where(eq(merchantProducts.merchantId, merchant.merchantId)).orderBy(asc(storeProducts.sortOrder), asc(storeProducts.id));
  res.json(rows.map(row => ({ ...row.product, merchantProductId: row.assignment.id, enabled: row.assignment.enabled && row.product.visible, price: Number(row.product.price) })));
}));

router.patch("/product-settings", sameOrigin, scoped(async (req,res,db) => {
  const { merchantProductId, price, enabled } = req.body ?? {};
  if (!Number.isSafeInteger(merchantProductId) || merchantProductId < 1 ||
      !Number.isFinite(price) || price < 0.01 || price > 9999999 || typeof enabled !== "boolean")
    return res.status(400).json({error:"بيانات المنتج غير صحيحة"});
  const value = Number(price.toFixed(2));
  const [updated] = await db.execute(sql`update public.store_products p
      set price=${value}, visible=${enabled}, updated_at=now(),
          compare_at_price=case when p.compare_at_price>${value} then p.compare_at_price else null end
      from public.merchant_products mp join nasj_ops.listings l on l.product=mp.product_id
      where mp.id=${merchantProductId} and mp.merchant_id=${req.merchant.merchantId}
        and mp.merchant_id='merchant-'||l.merchant::text and p.id=mp.product_id
      returning p.id`);
  if (!updated) return res.status(404).json({error:"المنتج غير موجود"});
  res.json({merchantProductId,price:value,enabled});
}, "edit"));

router.get("/inventory", scoped(async (req,res,db) => {
  const merchant = req.merchant!;
  const rows = await db.select({ inventory: inventoryVariants, product: storeProducts, assignment: merchantProducts })
    .from(inventoryVariants)
    .innerJoin(merchantProducts, eq(inventoryVariants.merchantProductId, merchantProducts.id))
    .innerJoin(storeProducts, eq(merchantProducts.productId, storeProducts.id))
    .where(eq(merchantProducts.merchantId, merchant.merchantId)).orderBy(asc(inventoryVariants.onHand), asc(inventoryVariants.id));
  res.json(rows.map(row => ({ ...row.inventory, productId: row.product.id, productTitle: row.product.title })));
}));

router.get("/orders", scoped(async (req,res,db) => {
  const merchant = req.merchant!;
  await syncStorefrontOrders(db, merchant.merchantId);
  await settleEligibleDeliveredOrders(db, merchant.merchantId);
  const orders = await db.select().from(merchantOrders).where(eq(merchantOrders.merchantId, merchant.merchantId)).orderBy(desc(merchantOrders.createdAt), desc(merchantOrders.id)).limit(100);
  const ids = orders.map(order => order.id);
  const items = ids.length ? await db.select().from(merchantOrderItems).where(inArray(merchantOrderItems.orderId, ids)) : [];
  res.json(orders.map(order => ({ ...order, items: items.filter(item => item.orderId === order.id) })));
}));

router.get("/reports", scoped(async (req,res,db) => {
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
  res.json({ period: { from: from.toISOString().slice(0, 10), to: to.toISOString().slice(0, 10), days }, kpis: { orders: orders.length, completedOrders: completed.length, cancelledOrders: cancelled.length, grossSales, shippingRevenue, commissions, netSales: grossSales + shippingRevenue - commissions, averageOrderValue: completed.length ? Math.round(grossSales / completed.length) : 0, conversionRate: orders.length ? Number(((completed.length / orders.length) * 100).toFixed(1)) : 0, availableInventory, lowStock: inventory.filter(row => row.inventory_variants.onHand - row.inventory_variants.reserved <= row.inventory_variants.reorderPoint).length }, dailySales, topProducts, categorySales, statusCounts, paymentCounts });
}));

router.get("/wallet", scoped(async (req,res,db) => {
  const wallet = await ensureWallet(db, req.merchant!.merchantId);
  res.json(wallet);
}));

router.get("/wallet/transactions", scoped(async (req,res,db) => {
  const transactions = await db.select().from(merchantWalletTransactions).where(eq(merchantWalletTransactions.merchantId, req.merchant!.merchantId)).orderBy(desc(merchantWalletTransactions.createdAt), desc(merchantWalletTransactions.id)).limit(100);
  res.json(transactions);
}));

router.get("/payouts", scoped(async (req,res,db) => {
  const payouts = await db.select().from(merchantPayoutRequests).where(eq(merchantPayoutRequests.merchantId, req.merchant!.merchantId)).orderBy(desc(merchantPayoutRequests.createdAt), desc(merchantPayoutRequests.id)).limit(100);
  res.json(payouts);
}));

router.post("/payouts", sameOrigin, scoped(async (req,res,db) => {
  const body = (req.body ?? {}) as { amount?: unknown; method?: unknown; accountName?: unknown; accountReference?: unknown };
  const amount = typeof body.amount === "number" ? Math.floor(body.amount) : Number(body.amount);
  const method = typeof body.method === "string" ? body.method : "";
  const accountName = typeof body.accountName === "string" ? body.accountName.trim().slice(0, 160) : "";
  const accountReference = typeof body.accountReference === "string" ? body.accountReference.trim().slice(0, 240) : "";
  if (!Number.isSafeInteger(amount) || amount < 100 || !["bank_transfer", "stc_pay", "paypal"].includes(method) || accountName.length < 1 || accountReference.length < 4) return res.status(400).json({ error: "بيانات طلب السحب غير صحيحة، والحد الأدنى للسحب 100" });
  try {
    const payout = await db.transaction(async tx => {
      await tx.insert(merchantWallets).values({ merchantId: req.merchant!.merchantId }).onConflictDoNothing({ target: merchantWallets.merchantId });
      const [wallet] = await tx.select().from(merchantWallets).where(eq(merchantWallets.merchantId, req.merchant!.merchantId)).for("update").limit(1);
      if (!wallet || wallet.availableBalance < amount) throw new Error("INSUFFICIENT_BALANCE");
      const [created] = await tx.insert(merchantPayoutRequests).values({ merchantId: req.merchant!.merchantId, walletId: wallet.id, amount, fee: 0, method, accountName:"تجريبي", accountReference:"DEMO" }).returning();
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
}, "finance"));

router.get("/notifications", scoped(async (req,res,db) => {
  const notifications = await db.select().from(merchantNotifications).where(eq(merchantNotifications.merchantId, req.merchant!.merchantId)).orderBy(desc(merchantNotifications.createdAt), desc(merchantNotifications.id)).limit(100);
  res.json({ unread: notifications.filter(notification => !notification.readAt).length, notifications });
}));

router.patch("/notifications/:id/read", sameOrigin, scoped(async (req,res,db) => {
  const id = Number(req.params.id);
  if (!Number.isSafeInteger(id) || id < 1) return res.status(400).json({ error: "رقم الإشعار غير صحيح" });
  const now = new Date();
  const [updated] = await db.update(merchantNotifications).set({ readAt: now, updatedAt: now }).where(and(eq(merchantNotifications.id, id), eq(merchantNotifications.merchantId, req.merchant!.merchantId))).returning({ id: merchantNotifications.id, readAt: merchantNotifications.readAt });
  if (!updated) return res.status(404).json({ error: "الإشعار غير موجود" });
  res.json(updated);
}));

router.get("/orders/:id/shipping", scoped(async (req,res,db) => {
  const orderId = Number(req.params.id);
  if (!Number.isSafeInteger(orderId) || orderId < 1) return res.status(400).json({ error: "رقم الطلب غير صحيح" });
  const [order] = await db.select({ id: merchantOrders.id }).from(merchantOrders).where(and(eq(merchantOrders.id, orderId), eq(merchantOrders.merchantId, req.merchant!.merchantId))).limit(1);
  if (!order) return res.status(404).json({ error: "الطلب غير موجود" });
  const [shipment] = await db.select().from(merchantShipments).where(eq(merchantShipments.orderId, orderId)).limit(1);
  const events = shipment ? await db.select().from(merchantShipmentEvents).where(eq(merchantShipmentEvents.shipmentId, shipment.id)).orderBy(desc(merchantShipmentEvents.occurredAt), desc(merchantShipmentEvents.id)).limit(50) : [];
  res.json({ shipment: shipment ?? null, events });
}));

router.patch("/orders/:id/shipping", sameOrigin, scoped(async (req,res,db) => {
  const orderId = Number(req.params.id);
  const body = (req.body ?? {}) as { carrier?: unknown; trackingNumber?: unknown; status?: unknown; estimatedDelivery?: unknown; labelUrl?: unknown; description?: unknown; location?: unknown };
  const status = typeof body.status === "string" ? body.status : "pending";
  if (!Number.isSafeInteger(orderId) || orderId < 1 || !(SHIPPING_STATUSES as readonly string[]).includes(status)) return res.status(400).json({ error: "بيانات الشحن غير صحيحة" });
  if (["delivered", "returned"].includes(status)) return res.status(403).json({ error: "حالات التسليم والمرتجع يحدّثها الناقل أو النظام فقط" });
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
  await recordNotice(db,req.merchant.merchantId,order.id,"shipping_update",status);
  const events = await db.select().from(merchantShipmentEvents).where(eq(merchantShipmentEvents.shipmentId, shipment.id)).orderBy(desc(merchantShipmentEvents.occurredAt), desc(merchantShipmentEvents.id)).limit(50);
  res.json({ shipment, events });
}));

router.get("/overview", scoped(async (req,res,db) => {
  const merchant = req.merchant!;
  await syncStorefrontOrders(db, merchant.merchantId);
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
  res.json({
    merchant: { id: merchant.merchantId, storeName: merchant.storeName, slug: merchant.slug, role: merchant.role },
    metrics: { products: products.length, activeProducts: products.filter(row => row.assignment.enabled && row.product.visible).length, orders: orders.length, pendingOrders: orders.filter(order => !["completed", "cancelled", "returned"].includes(order.status)).length, sales: subtotal, commission, net: subtotal - commission, inventoryUnits: inventory.reduce((sum, row) => sum + row.inventory_variants.onHand, 0), lowStock: lowStock.length },
    orders: orders.slice(0, 12).map(order => ({ ...order, items: orderItems.filter(item => item.orderId === order.id) })),
    recentActivity: orders.slice(0, 12).map(order => ({ id: order.id, productName: orderItems.filter(item => item.orderId === order.id).map(item => item.productTitle).join("، ") || `طلب من ${order.customerName}`, productImage: "", customerName: order.customerName, status: order.status, createdAt: order.createdAt })),
    salesByDay,
    inventoryAlerts: lowStock.slice(0, 12).map(row => ({ ...row.inventory_variants, productId: row.merchant_products.productId })),
    orderStatusCounts: byStatus,
    capabilities: { sales: true, inventory: true, orders: true },
  });
}));

router.patch("/orders/:id", sameOrigin, scoped(async (req,res,db) => {
  const id = Number(req.params.id);
  const status = (req.body as { status?: unknown })?.status;
  if (!Number.isSafeInteger(id) || id < 1 || typeof status !== "string" || !(ORDER_STATUSES as readonly string[]).includes(status)) return res.status(400).json({ error: "حالة الطلب غير صحيحة" });
  const [current] = await db.select().from(merchantOrders).where(and(eq(merchantOrders.id, id), eq(merchantOrders.merchantId, req.merchant!.merchantId))).limit(1);
  if (!current) return res.status(404).json({ error: "الطلب غير موجود" });
  if (!nextMerchantStatus(current.status, status)) return res.status(409).json({ error: "لا يمكن للتاجر القفز أو الرجوع في حالات الطلب، وحالات التسليم والإكمال والمرتجع يحدّثها النظام فقط" });
  const [updated] = await db.update(merchantOrders).set({ status, updatedAt: new Date() }).where(and(eq(merchantOrders.id, id), eq(merchantOrders.merchantId, req.merchant!.merchantId), eq(merchantOrders.status, current.status))).returning();
  if (!updated) return res.status(409).json({ error: "تغيّرت حالة الطلب، حدّث القائمة وحاول مجددًا" });
  await recordNotice(db,req.merchant.merchantId,updated.id,"order_status",updated.status);
  res.json(updated);
}));

export default router;
