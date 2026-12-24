import { sql } from "drizzle-orm";
import { bigint, boolean, integer, jsonb, numeric, pgTable, text, timestamp, varchar } from "drizzle-orm/pg-core";

export const storeCategories = pgTable("store_categories", {
  id: integer("id").generatedByDefaultAsIdentity().primaryKey(),
  name: varchar("name", { length: 120 }).notNull(),
  sortOrder: integer("sort_order").notNull().default(0),
  visible: boolean("visible").notNull().default(true),
  createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
  updatedAt: timestamp("updated_at", { withTimezone: true }).notNull().defaultNow(),
});

export const storeProducts = pgTable("store_products", {
  id: integer("id").generatedByDefaultAsIdentity().primaryKey(),
  categoryId: integer("category_id").notNull().references(() => storeCategories.id, { onDelete: "restrict" }),
  brand: varchar("brand", { length: 160 }).notNull().default("نَسْج"),
  title: varchar("title", { length: 240 }).notNull(),
  price: numeric("price", { precision: 10, scale: 2, mode: "number" }).notNull(),
  compareAtPrice: numeric("compare_at_price", { precision: 10, scale: 2, mode: "number" }),
  imageUrls: jsonb("image_urls").$type<string[]>().notNull().default([]),
  searchKeywords: text("search_keywords").notNull().default(""),
  seller: varchar("seller", { length: 160 }).notNull().default("نَسْج"),
  rating: varchar("rating", { length: 8 }).notNull().default("4.8"),
  reviewCount: integer("review_count").notNull().default(0),
  origin: varchar("origin", { length: 80 }).notNull().default(""),
  condition: varchar("condition", { length: 40 }).notNull().default("جديد"),
  sizes: jsonb("sizes").$type<string[]>().notNull().default([]),
  colors: jsonb("colors").$type<string[]>().notNull().default([]),
  designs: jsonb("designs").$type<string[]>().notNull().default([]),
  visible: boolean("visible").notNull().default(true),
  sortOrder: integer("sort_order").notNull().default(0),
  legacyPath: text("legacy_path").notNull().default(""),
  legacyId: integer("legacy_id"),
  createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
  updatedAt: timestamp("updated_at", { withTimezone: true }).notNull().defaultNow(),
});

export const sampleRequests = pgTable("sample_requests", {
  id: integer("id").generatedByDefaultAsIdentity().primaryKey(),
  productId: integer("product_id").notNull(),
  productName: varchar("product_name", { length: 240 }).notNull(),
  productImage: text("product_image").notNull().default(""),
  size: varchar("size", { length: 80 }).notNull(),
  notes: varchar("notes", { length: 400 }).notNull().default(""),
  designDescription: text("design_description").notNull().default(""),
  designColor: varchar("design_color", { length: 240 }).notNull().default(""),
  designPrimaryColor: varchar("design_primary_color", { length: 80 }).notNull().default(""),
  designFabric: varchar("design_fabric", { length: 120 }).notNull().default(""),
  designOptions: jsonb("design_options").$type<Record<string, string[]>>().notNull().default({}),
  aiBrief: text("ai_brief").notNull().default(""),
  designFilePath: text("design_file_path"),
  designFileName: varchar("design_file_name", { length: 240 }),
  designFileMime: varchar("design_file_mime", { length: 120 }),
  customerName: varchar("customer_name", { length: 120 }).notNull(),
  customerPhone: varchar("customer_phone", { length: 24 }).notNull(),
  customerCity: varchar("customer_city", { length: 120 }).notNull(),
  status: varchar("status", { length: 24 }).notNull().default("new"),
  createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
  updatedAt: timestamp("updated_at", { withTimezone: true }).notNull().defaultNow(),
});

export const merchantProfiles = pgTable("merchant_profiles", {
  id: text("id").primaryKey(),
  ownerOpenId: text("owner_open_id").notNull().unique(),
  storeName: varchar("store_name", { length: 160 }).notNull(),
  slug: varchar("slug", { length: 80 }).notNull().unique(),
  status: varchar("status", { length: 16 }).notNull().default("active"),
  createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
  updatedAt: timestamp("updated_at", { withTimezone: true }).notNull().defaultNow(),
});

export const merchantMembers = pgTable("merchant_members", {
  merchantId: text("merchant_id").notNull().references(() => merchantProfiles.id, { onDelete: "cascade" }),
  openId: text("open_id").notNull(),
  role: varchar("role", { length: 16 }).notNull().default("viewer"),
  createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
});

export const merchantProducts = pgTable("merchant_products", {
  id: bigint("id", { mode: "number" }).generatedAlwaysAsIdentity().primaryKey(),
  merchantId: text("merchant_id").notNull().references(() => merchantProfiles.id, { onDelete: "cascade" }),
  productId: integer("product_id").notNull().references(() => storeProducts.id, { onDelete: "restrict" }),
  enabled: boolean("enabled").notNull().default(true),
  price: numeric("price", { precision: 10, scale: 2, mode: "number" }),
  commissionBps: integer("commission_bps").notNull().default(1000),
  createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
  updatedAt: timestamp("updated_at", { withTimezone: true }).notNull().defaultNow(),
});

export const inventoryVariants = pgTable("inventory_variants", {
  id: bigint("id", { mode: "number" }).generatedAlwaysAsIdentity().primaryKey(),
  merchantProductId: bigint("merchant_product_id", { mode: "number" }).notNull().references(() => merchantProducts.id, { onDelete: "cascade" }),
  sku: varchar("sku", { length: 80 }).notNull(),
  size: varchar("size", { length: 80 }).notNull().default(""),
  color: varchar("color", { length: 80 }).notNull().default(""),
  design: varchar("design", { length: 120 }).notNull().default(""),
  warehouse: varchar("warehouse", { length: 120 }).notNull().default("الرئيسي"),
  onHand: integer("on_hand").notNull().default(0),
  reserved: integer("reserved").notNull().default(0),
  reorderPoint: integer("reorder_point").notNull().default(5),
  updatedAt: timestamp("updated_at", { withTimezone: true }).notNull().defaultNow(),
});

export const merchantOrders = pgTable("merchant_orders", {
  id: bigint("id", { mode: "number" }).generatedAlwaysAsIdentity().primaryKey(),
  sourceOrderId: bigint("source_order_id", { mode: "number" }),
  merchantId: text("merchant_id").notNull().references(() => merchantProfiles.id, { onDelete: "cascade" }),
  customerName: varchar("customer_name", { length: 160 }).notNull(),
  customerPhone: varchar("customer_phone", { length: 40 }).notNull().default(""),
  customerEmail: varchar("customer_email", { length: 240 }).notNull().default(""),
  city: varchar("city", { length: 120 }).notNull().default(""),
  status: varchar("status", { length: 24 }).notNull().default("new"),
  subtotal: integer("subtotal").notNull().default(0),
  shippingFee: integer("shipping_fee").notNull().default(0),
  commission: integer("commission").notNull().default(0),
  paymentStatus: varchar("payment_status", { length: 16 }).notNull().default("pending"),
  createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
  updatedAt: timestamp("updated_at", { withTimezone: true }).notNull().defaultNow(),
});

export const merchantOrderItems = pgTable("merchant_order_items", {
  id: bigint("id", { mode: "number" }).generatedAlwaysAsIdentity().primaryKey(),
  orderId: bigint("order_id", { mode: "number" }).notNull().references(() => merchantOrders.id, { onDelete: "cascade" }),
  merchantProductId: bigint("merchant_product_id", { mode: "number" }).references(() => merchantProducts.id, { onDelete: "set null" }),
  productTitle: varchar("product_title", { length: 240 }).notNull(),
  sku: varchar("sku", { length: 80 }).notNull().default(""),
  size: varchar("size", { length: 80 }).notNull().default(""),
  color: varchar("color", { length: 80 }).notNull().default(""),
  design: varchar("design", { length: 120 }).notNull().default(""),
  quantity: integer("quantity").notNull(),
  unitPrice: integer("unit_price").notNull(),
});

export const merchantShipments = pgTable("merchant_shipments", {
  id: bigint("id", { mode: "number" }).generatedAlwaysAsIdentity().primaryKey(),
  orderId: bigint("order_id", { mode: "number" }).notNull().unique().references(() => merchantOrders.id, { onDelete: "cascade" }),
  carrier: varchar("carrier", { length: 120 }).notNull().default(""),
  trackingNumber: varchar("tracking_number", { length: 120 }).notNull().default(""),
  status: varchar("status", { length: 24 }).notNull().default("pending"),
  estimatedDelivery: timestamp("estimated_delivery", { mode: "date" }),
  labelUrl: text("label_url").notNull().default(""),
  lastEvent: text("last_event").notNull().default(""),
  lastEventAt: timestamp("last_event_at", { withTimezone: true }),
  shippedAt: timestamp("shipped_at", { withTimezone: true }),
  deliveredAt: timestamp("delivered_at", { withTimezone: true }),
  createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
  updatedAt: timestamp("updated_at", { withTimezone: true }).notNull().defaultNow(),
});

export const merchantShipmentEvents = pgTable("merchant_shipment_events", {
  id: bigint("id", { mode: "number" }).generatedAlwaysAsIdentity().primaryKey(),
  shipmentId: bigint("shipment_id", { mode: "number" }).notNull().references(() => merchantShipments.id, { onDelete: "cascade" }),
  status: varchar("status", { length: 24 }).notNull(),
  description: text("description").notNull().default(""),
  location: varchar("location", { length: 160 }).notNull().default(""),
  occurredAt: timestamp("occurred_at", { withTimezone: true }).notNull().defaultNow(),
  createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
});

export const merchantNotifications = pgTable("merchant_notifications", {
  id: bigint("id", { mode: "number" }).generatedAlwaysAsIdentity().primaryKey(),
  merchantId: text("merchant_id").notNull().references(() => merchantProfiles.id, { onDelete: "cascade" }),
  orderId: bigint("order_id", { mode: "number" }).references(() => merchantOrders.id, { onDelete: "cascade" }),
  audience: varchar("audience", { length: 16 }).notNull(),
  channel: varchar("channel", { length: 16 }).notNull(),
  recipient: varchar("recipient", { length: 240 }).notNull(),
  eventType: varchar("event_type", { length: 64 }).notNull(),
  eventKey: varchar("event_key", { length: 240 }).notNull().unique(),
  subject: text("subject").notNull().default(""),
  body: text("body").notNull(),
  payload: jsonb("payload").$type<Record<string, unknown>>().notNull().default({}),
  status: varchar("status", { length: 16 }).notNull().default("pending"),
  providerMessageId: varchar("provider_message_id", { length: 240 }).notNull().default(""),
  error: text("error").notNull().default(""),
  attempts: integer("attempts").notNull().default(0),
  sentAt: timestamp("sent_at", { withTimezone: true }),
  readAt: timestamp("read_at", { withTimezone: true }),
  createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
  updatedAt: timestamp("updated_at", { withTimezone: true }).notNull().defaultNow(),
});

export const merchantWallets = pgTable("merchant_wallets", {
  id: bigint("id", { mode: "number" }).generatedAlwaysAsIdentity().primaryKey(),
  merchantId: text("merchant_id").notNull().unique().references(() => merchantProfiles.id, { onDelete: "cascade" }),
  currency: varchar("currency", { length: 3 }).notNull().default("SAR"),
  availableBalance: integer("available_balance").notNull().default(0),
  pendingBalance: integer("pending_balance").notNull().default(0),
  lifetimeEarnings: integer("lifetime_earnings").notNull().default(0),
  totalWithdrawn: integer("total_withdrawn").notNull().default(0),
  updatedAt: timestamp("updated_at", { withTimezone: true }).notNull().defaultNow(),
});

export const merchantPayoutRequests = pgTable("merchant_payout_requests", {
  id: bigint("id", { mode: "number" }).generatedAlwaysAsIdentity().primaryKey(),
  merchantId: text("merchant_id").notNull().references(() => merchantProfiles.id, { onDelete: "cascade" }),
  walletId: bigint("wallet_id", { mode: "number" }).notNull().references(() => merchantWallets.id, { onDelete: "restrict" }),
  amount: integer("amount").notNull(),
  fee: integer("fee").notNull().default(0),
  netAmount: integer("net_amount").generatedAlwaysAs(sql`amount - fee`),
  method: varchar("method", { length: 32 }).notNull(),
  accountName: varchar("account_name", { length: 160 }).notNull(),
  accountReference: varchar("account_reference", { length: 240 }).notNull(),
  status: varchar("status", { length: 16 }).notNull().default("pending"),
  rejectionReason: text("rejection_reason").notNull().default(""),
  processedAt: timestamp("processed_at", { withTimezone: true }),
  createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
  updatedAt: timestamp("updated_at", { withTimezone: true }).notNull().defaultNow(),
});

export const merchantWalletTransactions = pgTable("merchant_wallet_transactions", {
  id: bigint("id", { mode: "number" }).generatedAlwaysAsIdentity().primaryKey(),
  walletId: bigint("wallet_id", { mode: "number" }).notNull().references(() => merchantWallets.id, { onDelete: "cascade" }),
  merchantId: text("merchant_id").notNull().references(() => merchantProfiles.id, { onDelete: "cascade" }),
  orderId: bigint("order_id", { mode: "number" }).references(() => merchantOrders.id, { onDelete: "set null" }),
  payoutId: bigint("payout_id", { mode: "number" }),
  type: varchar("type", { length: 16 }).notNull(),
  amount: integer("amount").notNull(),
  balanceAfter: integer("balance_after").notNull(),
  reference: varchar("reference", { length: 240 }).notNull().unique(),
  description: text("description").notNull().default(""),
  metadata: jsonb("metadata").$type<Record<string, unknown>>().notNull().default({}),
  createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
});

export type StoreCategory = typeof storeCategories.$inferSelect;
export type StoreProduct = typeof storeProducts.$inferSelect;
export type SampleRequest = typeof sampleRequests.$inferSelect;
export type MerchantProfile = typeof merchantProfiles.$inferSelect;
export type MerchantMember = typeof merchantMembers.$inferSelect;
export type MerchantProduct = typeof merchantProducts.$inferSelect;
export type InventoryVariant = typeof inventoryVariants.$inferSelect;
export type MerchantOrder = typeof merchantOrders.$inferSelect;
export type MerchantOrderItem = typeof merchantOrderItems.$inferSelect;
export type MerchantShipment = typeof merchantShipments.$inferSelect;
export type MerchantShipmentEvent = typeof merchantShipmentEvents.$inferSelect;
export type MerchantNotification = typeof merchantNotifications.$inferSelect;
export type MerchantWallet = typeof merchantWallets.$inferSelect;
export type MerchantWalletTransaction = typeof merchantWalletTransactions.$inferSelect;
export type MerchantPayoutRequest = typeof merchantPayoutRequests.$inferSelect;
