#!/usr/bin/env node
/**
 * Create the initial inventory_variants rows for merchant products so that
 * nasj_demo_checkout / nasj_coupon_checkout can match size + color + design
 * and decrement stock atomically.
 *
 * The script is idempotent: an existing (merchant_product_id, size, color,
 * design) combination is never touched, so running it again never resets
 * stock that customers already bought.
 *
 * Usage:
 *   node scripts/seed-inventory-variants.mjs --dry-run
 *   node scripts/seed-inventory-variants.mjs --print-sql > seed.sql
 *   node scripts/seed-inventory-variants.mjs --product-id 55 --on-hand 30
 *
 * Options:
 *   --product-id <id>      Only seed this store_products.id (repeatable, comma separated).
 *   --on-hand <n>          Initial on_hand per variant. Default 20.
 *   --reorder-point <n>    Reorder point per variant. Default 5.
 *   --warehouse <name>     Warehouse label. Default "الرئيسي".
 *   --mode <full|size-only>
 *                          full: sizes x colors x designs. size-only: one row per size
 *                          with empty color/design. Default full.
 *   --include-disabled     Also seed merchant products that are disabled.
 *   --dry-run              Print the plan without writing.
 *   --print-sql            Print the generated SQL (for the Supabase SQL editor).
 *
 * Connection (only needed when writing):
 *   DATABASE_URL, SUPABASE_DB_URL or CATALOG_DATABASE_URL, loaded from .env when present.
 */
import { existsSync } from "node:fs";
import { resolve } from "node:path";
import { pathToFileURL } from "node:url";

const LIMITS = { size: 80, color: 80, design: 120 };
const MAX_ON_HAND = 100000;

function fail(message) {
  console.error(`error: ${message}`);
  process.exit(1);
}

function intArg(value, name, { min = 0, max = Number.MAX_SAFE_INTEGER } = {}) {
  const n = Number(value);
  if (!Number.isSafeInteger(n) || n < min || n > max) fail(`${name} must be an integer between ${min} and ${max}`);
  return n;
}

export function parseArgs(argv = process.argv.slice(2)) {
  const options = { productIds: [], onHand: 20, reorderPoint: 5, warehouse: "الرئيسي", mode: "full", includeDisabled: false, dryRun: false, printSql: false };
  for (let i = 0; i < argv.length; i++) {
    const arg = argv[i];
    const next = () => {
      if (i + 1 >= argv.length) fail(`${arg} needs a value`);
      return argv[++i];
    };
    switch (arg) {
      case "--product-id":
        options.productIds.push(...next().split(",").map(v => intArg(v.trim(), "--product-id", { min: 0 })));
        break;
      case "--on-hand": options.onHand = intArg(next(), "--on-hand", { max: MAX_ON_HAND }); break;
      case "--reorder-point": options.reorderPoint = intArg(next(), "--reorder-point", { max: MAX_ON_HAND }); break;
      case "--warehouse": options.warehouse = String(next()).trim(); if (!options.warehouse || options.warehouse.length > 120) fail("--warehouse must be 1-120 characters"); break;
      case "--mode": options.mode = next(); if (!["full", "size-only"].includes(options.mode)) fail("--mode must be full or size-only"); break;
      case "--include-disabled": options.includeDisabled = true; break;
      case "--dry-run": options.dryRun = true; break;
      case "--print-sql": options.printSql = true; break;
      case "-h":
      case "--help": console.log("See the header of scripts/seed-inventory-variants.mjs for options."); process.exit(0); break;
      default: fail(`unknown option ${arg}`);
    }
  }
  return options;
}

/** Trim, drop empties/duplicates and enforce the checkout length limits. */
export function cleanOptions(values, max) {
  if (!Array.isArray(values)) return [];
  const seen = new Set();
  const out = [];
  for (const raw of values) {
    if (typeof raw !== "string") continue;
    const value = raw.trim();
    if (!value || value.length > max || seen.has(value)) continue;
    seen.add(value);
    out.push(value);
  }
  return out;
}

/** Build the variant rows for one merchant product. */
export function buildVariants({ merchantProductId, sizes, colors, designs, mode = "full", onHand = 20, reorderPoint = 5, warehouse = "الرئيسي" }) {
  const sizeList = cleanOptions(sizes, LIMITS.size);
  const colorList = mode === "full" ? cleanOptions(colors, LIMITS.color) : [];
  const designList = mode === "full" ? cleanOptions(designs, LIMITS.design) : [];
  const rows = [];
  sizeList.forEach((size, s) => (colorList.length ? colorList : [""]).forEach((color, c) =>
    (designList.length ? designList : [""]).forEach((design, d) => rows.push({
      merchantProductId,
      sku: `MP${merchantProductId}-S${s + 1}C${c + 1}D${d + 1}`,
      size, color, design,
      warehouse, onHand, reorderPoint,
    }))));
  // A product without sizes still gets one default row so "no size" carts match.
  if (!sizeList.length) rows.push({ merchantProductId, sku: `MP${merchantProductId}-DEFAULT`, size: "", color: "", design: "", warehouse, onHand, reorderPoint });
  return rows;
}

const quote = value => `'${String(value).replaceAll("'", "''")}'`;

export function insertSql(rows) {
  if (!rows.length) return "-- nothing to seed\n";
  const values = rows.map(r => `(${r.merchantProductId}, ${quote(r.sku)}, ${quote(r.size)}, ${quote(r.color)}, ${quote(r.design)}, ${quote(r.warehouse)}, ${r.onHand}, ${r.reorderPoint})`).join(",\n  ");
  return `insert into public.inventory_variants (merchant_product_id, sku, size, color, design, warehouse, on_hand, reorder_point)\nselect v.* from (values\n  ${values}\n) as v(merchant_product_id, sku, size, color, design, warehouse, on_hand, reorder_point)\nwhere not exists (\n  select 1 from public.inventory_variants iv\n  where iv.merchant_product_id = v.merchant_product_id and iv.size = v.size and iv.color = v.color and iv.design = v.design\n);\n`;
}

async function connect() {
  const urls = [process.env.DATABASE_URL, process.env.SUPABASE_DB_URL, process.env.CATALOG_DATABASE_URL].filter(Boolean);
  if (!urls.length) {
    if (existsSync(resolve(process.cwd(), ".env"))) {
      const { config } = await import("dotenv");
      config({ path: resolve(process.cwd(), ".env"), quiet: true });
    }
  }
  const url = [process.env.DATABASE_URL, process.env.SUPABASE_DB_URL, process.env.CATALOG_DATABASE_URL].find(Boolean);
  if (!url) fail("set DATABASE_URL or SUPABASE_DB_URL, or use --print-sql / --dry-run");
  const { default: postgres } = await import("postgres");
  return postgres(url, { max: 1, prepare: false, ssl: /localhost|127\.0\.0\.1/.test(url) ? false : "require" });
}

async function loadProducts(sql, options) {
  const filter = options.productIds.length ? sql`and mp.product_id in ${sql(options.productIds)}` : sql``;
  const enabled = options.includeDisabled ? sql`true` : sql`mp.enabled`;
  return sql`
    select mp.id as merchant_product_id, mp.product_id, sp.title, sp.sizes, sp.colors, sp.designs
    from public.merchant_products mp
    join public.store_products sp on sp.id = mp.product_id
    where ${enabled} ${filter}
    order by mp.id
    limit 500`;
}

async function main() {
  const options = parseArgs();
  if (options.printSql) {
    // Print SQL for every merchant product without a connection is not possible,
    // so --print-sql needs a connection unless --product-id rows are provided via stdin JSON.
    const sql = await connect().catch(() => null);
    if (!sql) fail("--print-sql still needs a database connection to read product options; use --dry-run to preview counts");
    try {
      const products = await loadProducts(sql, options);
      const rows = products.flatMap(p => buildVariants({ ...options, merchantProductId: Number(p.merchant_product_id), sizes: p.sizes, colors: p.colors, designs: p.designs }));
      process.stdout.write(insertSql(rows));
      console.error(`planned ${rows.length} variants for ${products.length} merchant products`);
    } finally {
      await sql.end();
    }
    return;
  }

  const sql = await connect();
  try {
    const products = await loadProducts(sql, options);
    const plan = products.map(p => ({ product: p, rows: buildVariants({ ...options, merchantProductId: Number(p.merchant_product_id), sizes: p.sizes, colors: p.colors, designs: p.designs }) }));
    const summary = [];
    let inserted = 0;
    await sql.begin(async tx => {
      for (const { product, rows } of plan) {
        let created = 0;
        if (!options.dryRun && rows.length) {
          const result = await tx`insert into public.inventory_variants (merchant_product_id, sku, size, color, design, warehouse, on_hand, reorder_point)
            select v.* from ${tx(rows.map(r => [r.merchantProductId, r.sku, r.size, r.color, r.design, r.warehouse, r.onHand, r.reorderPoint]))}
            as v(merchant_product_id, sku, size, color, design, warehouse, on_hand, reorder_point)
            where not exists (
              select 1 from public.inventory_variants iv
              where iv.merchant_product_id = v.merchant_product_id and iv.size = v.size and iv.color = v.color and iv.design = v.design
            ) returning id`;
          created = result.length;
        }
        inserted += created;
        summary.push({ merchantProductId: Number(product.merchant_product_id), productId: product.product_id, title: product.title, planned: rows.length, inserted: created });
      }
    });
    console.log(JSON.stringify({ dryRun: options.dryRun, mode: options.mode, onHand: options.onHand, products: summary, totalPlanned: summary.reduce((a, r) => a + r.planned, 0), totalInserted: inserted }, null, 2));
  } finally {
    await sql.end();
  }
}

if (import.meta.url === pathToFileURL(process.argv[1] ?? "").href) {
  main().catch(error => fail(error instanceof Error ? error.message : String(error)));
}
