import { boolean, integer, jsonb, numeric, pgTable, text, timestamp, varchar } from "drizzle-orm/pg-core";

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

export type StoreCategory = typeof storeCategories.$inferSelect;
export type StoreProduct = typeof storeProducts.$inferSelect;
export type SampleRequest = typeof sampleRequests.$inferSelect;
