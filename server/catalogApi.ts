import merchantApi from "./merchantApi.js";
import { createHmac, randomBytes, timingSafeEqual } from "node:crypto";
import express, { type NextFunction, type Request, type Response } from "express";
import { getTableColumns, asc, desc, eq, inArray, max, sql } from "drizzle-orm";
import { parse as parseCookie } from "cookie";
import { sampleRequests, storeCategories, storeProducts } from "../drizzle/catalog-schema.js";
import { getCatalogDb } from "./catalogDb.js";
import { invokeLLM, listLLMModels } from "./_core/llm.js";
import { catalog as legacyCatalog, photoCounts } from "../client/src/storefront/inventory.js";
import { products as nasjProducts } from "../client/src/lib/catalog.js";

const CATEGORY_SEED = ["ملابس رجالية", "ملابس نسائية", "ملابس أطفال", "أقمشة وخامات", "قمصان وبلوزات", "فساتين وأطقم", "معاطف وجاكيتات", "ملابس رياضية", "ملابس منزلية", "مستلزمات الخياطة", "عروض نَسْج", "تفصيل حسب الطلب"];
const COOKIE = "nasj_owner_session";
const SESSION_SECONDS = 12 * 60 * 60;
const ALLOWED_IMAGE_TYPES = new Map([
  ["image/jpeg", "jpg"], ["image/png", "png"], ["image/webp", "webp"], ["image/avif", "avif"],
]);
const ALLOWED_SAMPLE_DESIGN_TYPES = new Map([
  ["image/jpeg", "jpg"], ["image/png", "png"], ["image/webp", "webp"], ["image/avif", "avif"], ["application/pdf", "pdf"],
]);
const DESIGN_OPTION_VALUES: Record<string, readonly string[]> = {
  silhouette: ["قصة A-line", "مستقيم", "حورية البحر", "قصة إمبراطورية", "لفّ", "واسع", "غير متماثل", "قفطان"],
  neckline: ["دائري", "V", "مربع", "قارب", "قلب", "مرتفع", "كتف مكشوف", "هالتر"],
  sleeves: ["دون أكمام", "قصير", "طويل", "منفوخ", "جرس", "واسع من الأسفل", "كاب", "كتف واحد"],
  construction: ["كسرات", "تجميع/زمّ", "بنس لتشكيل القوام", "درابيه/ثنيات ناعمة", "كشكشة", "شق", "حزام", "جيوب"],
  closure: ["سحّاب مخفي", "سحّاب حلزوني", "سحّاب معدني", "أزرار أمامية", "كبّاسات", "خطاف وعروة", "رباط/كورسيه", "حزام ربط"],
  embellishment: ["تطريز خيطي", "أبليكيه/قصاصات قماش", "خرز", "ترتر", "لؤلؤ أو أحجار", "دانتيل", "طباعة/رسوم", "شرائط أو حواف"],
  pattern: ["سادة", "زهري", "هندسي", "تجريدي", "مخطط", "منقط", "نقشة تراثية", "نقشة أخرى"],
};
const attempts = new Map<string, { count: number; start: number }>();
const sampleAttempts = new Map<string, { count: number; start: number }>();
const designAiAttempts = new Map<string, { count: number; start: number }>();
let seedPromise: Promise<void> | null = null;

function hmac(value: string, secret: string) {
  return createHmac("sha256", secret).update(value).digest("base64url");
}
function secureEqual(a: string, b: string) {
  const left = Buffer.from(a);
  const right = Buffer.from(b);
  return left.length === right.length && timingSafeEqual(left, right);
}
function sessionSecret() {
  const secret = process.env.ADMIN_SESSION_SECRET;
  if (!secret || Buffer.byteLength(secret) < 32) throw new Error("ADMIN_SESSION_SECRET must contain at least 32 bytes");
  return secret;
}
function sessionToken() {
  const secret = sessionSecret();
  const expires = Math.floor(Date.now() / 1000) + SESSION_SECONDS;
  const value = `v1.${expires}`;
  return `${value}.${hmac(value, secret)}`;
}
function isOwner(req: Request) {
  try {
    const token = parseCookie(req.headers.cookie ?? "")[COOKIE];
    const [version, expiresText, signature, extra] = (token ?? "").split(".");
    if (version !== "v1" || !expiresText || !signature || extra) return false;
    const expires = Number(expiresText);
    if (!Number.isInteger(expires) || expires < Math.floor(Date.now() / 1000)) return false;
    return secureEqual(signature, hmac(`${version}.${expiresText}`, sessionSecret()));
  } catch {
    return false;
  }
}
function requestOriginMatches(req: Request) {
  const origin = req.get("origin");
  const host = req.get("x-forwarded-host") || req.get("host");
  const proto = req.get("x-forwarded-proto")?.split(",")[0]?.trim() || req.protocol;
  if (!origin || !host) return false;
  try {
    const parsed = new URL(origin);
    return parsed.host.toLowerCase() === host.toLowerCase() && parsed.protocol === `${proto}:`;
  } catch {
    return false;
  }
}
function sameOrigin(req: Request, res: Response, next: NextFunction) {
  if (!requestOriginMatches(req)) return res.status(403).json({ error: "الطلب غير مسموح" });
  next();
}
function ownerOnly(req: Request, res: Response, next: NextFunction) {
  if (!isOwner(req)) return res.status(401).json({ error: "يلزم تسجيل دخول المالك" });
  next();
}
function isObject(value: unknown): value is Record<string, unknown> {
  return Boolean(value) && typeof value === "object" && !Array.isArray(value);
}
function validPrice(value: unknown): value is number {
  return typeof value === "number" && Number.isFinite(value) && value > 0 && value <= 9_999_999;
}
function validText(value: unknown, maxLength: number): value is string {
  return typeof value === "string" && value.trim().length > 0 && value.trim().length <= maxLength;
}
function sanitizeDesignOptions(value: unknown): Record<string, string[]> | null {
  if (value === undefined) return {};
  if (!isObject(value) || Object.keys(value).some(key => !(key in DESIGN_OPTION_VALUES))) return null;
  const result: Record<string, string[]> = {};
  let total = 0;
  for (const [key, values] of Object.entries(value)) {
    if (!Array.isArray(values) || values.length > 8 || !values.every(item => typeof item === "string" && DESIGN_OPTION_VALUES[key].includes(item))) return null;
    total += values.length;
    result[key] = [...new Set(values as string[])];
  }
  return total <= 40 ? result : null;
}
function sampleDesignUploadToken(path: string, mimeType: string) {
  const encoded = Buffer.from(JSON.stringify({ v: 1, path, mimeType, expires: Math.floor(Date.now() / 1000) + 2 * 60 * 60 })).toString("base64url");
  return `${encoded}.${hmac(`sample-design-upload:${encoded}`, sessionSecret())}`;
}
function readSampleDesignUploadToken(value: unknown): { path: string; mimeType: string } | null {
  if (typeof value !== "string") return null;
  const [encoded, signature, extra] = value.split(".");
  if (!encoded || !signature || extra) return null;
  try {
    if (!secureEqual(signature, hmac(`sample-design-upload:${encoded}`, sessionSecret()))) return null;
    const payload = JSON.parse(Buffer.from(encoded, "base64url").toString("utf8")) as Record<string, unknown>;
    const extension = typeof payload.path === "string" ? payload.path.split(".").at(-1) : "";
    if (payload.v !== 1 || typeof payload.path !== "string" || !/^[a-f0-9]{32}\.(jpg|png|webp|avif|pdf)$/.test(payload.path) ||
        !Number.isSafeInteger(payload.expires) || Number(payload.expires) <= Math.floor(Date.now() / 1000) ||
        typeof payload.mimeType !== "string" || ALLOWED_SAMPLE_DESIGN_TYPES.get(payload.mimeType) !== extension) return null;
    return { path: payload.path, mimeType: payload.mimeType };
  } catch {
    return null;
  }
}
function sampleDesignStorageConfig() {
  const url = process.env.SUPABASE_URL;
  const key = process.env.SUPABASE_SERVICE_ROLE_KEY;
  if (!url || !key) throw new Error("Supabase storage is not configured");
  return { base: new URL(url), key, bucket: process.env.SUPABASE_SAMPLE_DESIGNS_BUCKET || "sample-designs" };
}
async function removeSampleDesign(path: string) {
  try {
    const { base, key, bucket } = sampleDesignStorageConfig();
    await fetch(`${base.origin}/storage/v1/object/${encodeURIComponent(bucket)}/${encodeURIComponent(path)}`, {
      method: "DELETE", headers: { Authorization: `Bearer ${key}`, apikey: key },
    });
  } catch {
    // Cleanup is best-effort; the private bucket prevents public exposure if it fails.
  }
}
function normalizePhone(value: unknown) {
  if (typeof value !== "string") return null;
  const phone = value.trim().replace(/[٠-٩]/g, digit => String("٠١٢٣٤٥٦٧٨٩".indexOf(digit))).replace(/[\s().-]/g, "");
  return /^\+?[0-9]{8,15}$/.test(phone) ? phone : null;
}
function limitSampleRequests(req: Request, res: Response, next: NextFunction) {
  const ip = req.ip || "unknown";
  const now = Date.now();
  const current = sampleAttempts.get(ip);
  if (current && now - current.start < 10 * 60_000 && current.count >= 10) {
    return res.status(429).json({ error: "وصلت طلبات كثيرة من هذا الاتصال؛ حاولي بعد قليل" });
  }
  if (!current || now - current.start >= 10 * 60_000) sampleAttempts.set(ip, { count: 0, start: now });
  const updated = sampleAttempts.get(ip)!;
  updated.count += 1;
  if (sampleAttempts.size > 2000) {
    for (const [key, value] of sampleAttempts) if (now - value.start >= 10 * 60_000) sampleAttempts.delete(key);
  }
  next();
}
function limitDesignAi(req: Request, res: Response, next: NextFunction) {
  const ip = req.ip || "unknown";
  const now = Date.now();
  const current = designAiAttempts.get(ip);
  if (current && now - current.start < 60 * 60_000 && current.count >= 3) {
    return res.status(429).json({ error: "اكتمل الحد المؤقت لموجزات التصميم؛ حاولي لاحقًا" });
  }
  if (!current || now - current.start >= 60 * 60_000) designAiAttempts.set(ip, { count: 0, start: now });
  designAiAttempts.get(ip)!.count += 1;
  if (designAiAttempts.size > 2000) {
    for (const [key, value] of designAiAttempts) if (now - value.start >= 60 * 60_000) designAiAttempts.delete(key);
  }
  next();
}
async function consumeDailyDesignAiQuota() {
  const rows = await getCatalogDb().execute(sql`
    insert into public.sample_design_ai_usage (usage_date, request_count)
    values (current_date, 1)
    on conflict (usage_date) do update
      set request_count = public.sample_design_ai_usage.request_count + 1
      where public.sample_design_ai_usage.request_count < 50
    returning request_count
  `);
  return rows.length > 0;
}
function ownerCookie(value: string, maxAge: number) {
  return `${COOKIE}=${value}; Path=/; Max-Age=${maxAge}; HttpOnly; SameSite=Strict${process.env.NODE_ENV === "production" ? "; Secure" : ""}`;
}
function imageUrlsForLegacy(id: number, path: string, count: number) {
  const urls = [`/catalog/p${id}${id < 40 ? ".webp" : ".avif"}`];
  if (id < 40) {
    for (let image = 2; image <= Math.min(count, 5); image++) {
      urls.push(`https://cdn.dummyjson.com/product-images/${path.replaceAll("'", "%27")}/${image}.webp`);
    }
  }
  return urls;
}
async function seedIfEmpty() {
  if (!seedPromise) {
    seedPromise = (async () => {
      const db = getCatalogDb();
      const categories = await db.select({ id: storeCategories.id }).from(storeCategories).limit(1);
      if (!categories.length) {
        await db.insert(storeCategories).values(CATEGORY_SEED.map((name, id) => ({ id, name, sortOrder: id, visible: true }))).onConflictDoNothing();
      }
      const rows = await db.select({ id: storeProducts.id }).from(storeProducts).limit(1);
      if (!rows.length) {
        const legacyRows = legacyCatalog.map((item, id) => {
          const [path, brand, title, price, before, categoryId, keywords] = item;
          return {
            id, categoryId, brand, title, price, compareAtPrice: before,
            imageUrls: imageUrlsForLegacy(id, path, photoCounts[id] ?? 1),
            searchKeywords: keywords, seller: ["متجر التقنية", "جوّال بلس", "خطوة رياضية", "دار العطور", "حقيبة", "وقت وأناقة", "بيتي", "الزي العصري", "الملعب", "لمسة جمال", "دار الأزياء"][categoryId] ?? "نَسْج",
            rating: (4.4 + ((id * 3 + 4) % 6) / 10).toFixed(1), reviewCount: 78 + ((id * 243 + 829) % 1877),
            condition: [18, 30].includes(id) ? "مستعمل" : "جديد", visible: true, sortOrder: id, legacyPath: path, legacyId: id,
          };
        });
        const nasjRows = nasjProducts.map((item, index) => {
          const id = 45 + index;
          const categoryId = [11, 11, 10, 10, 10, 10, 7, 2, 2, 2][index];
          return {
            id, categoryId, brand: item.seller, title: item.name, price: item.price,
            compareAtPrice: item.was ?? null, imageUrls: [item.image],
            searchKeywords: [item.category, item.subcategory, item.origin, "نَسْج nasj"].join(" "),
            seller: item.seller, rating: item.rating, reviewCount: item.reviews, origin: item.origin,
            condition: item.condition, sizes: item.sizeNote ? [item.sizeNote] : [], visible: true,
            sortOrder: id, legacyPath: item.image, legacyId: id,
          };
        });
        await db.insert(storeProducts).values([...legacyRows, ...nasjRows]).onConflictDoNothing();
      }
      // Keep new generated numeric IDs above the existing stable 0–54 cart IDs.
      await db.execute(sql.raw("select setval(pg_get_serial_sequence('store_products','id'), greatest((select coalesce(max(id), 0) from store_products), 1), true)"));
      await db.execute(sql.raw("select setval(pg_get_serial_sequence('store_categories','id'), greatest((select coalesce(max(id), 0) from store_categories), 1), true)"));
    })().catch(error => {
      seedPromise = null;
      throw error;
    });
  }
  return seedPromise;
}
function publicProduct(row: typeof storeProducts.$inferSelect) {
  return {
    id: row.id, cat: row.categoryId, categoryId: row.categoryId,
    brand: row.brand, title: row.title, name: row.title,
    price: Number(row.price), before: row.compareAtPrice === null ? Number(row.price) : Number(row.compareAtPrice),
    compareAtPrice: row.compareAtPrice === null ? null : Number(row.compareAtPrice),
    path: row.legacyPath, searchKeywords:row.searchKeywords, keys: row.searchKeywords, seller: row.seller,
    off: row.compareAtPrice && Number(row.compareAtPrice) > Number(row.price) ? Math.round(100 * (1 - Number(row.price) / Number(row.compareAtPrice))) : 0,
    stars: row.rating, rating: row.rating, count: row.reviewCount, reviews: row.reviewCount,
    used: row.condition === "مستعمل", condition: row.condition, origin: row.origin,
    sizes: row.sizes, imageUrls: row.imageUrls, image: row.imageUrls[0] ?? "",
    colors: row.colors ?? [], designs: row.designs ?? [],
    visible: row.visible, sortOrder: row.sortOrder,
  };
}

import { mountOperations, readTerms, merchantOnly, imageLink } from './operations.js';
const router = express.Router();
mountOperations(router,sameOrigin,ownerOnly);
router.use("/merchant", merchantApi);
router.get("/storefront", async (_req, res) => {
  try {
    await seedIfEmpty();
    const db = getCatalogDb();
    const categories = await db.select().from(storeCategories).where(eq(storeCategories.visible, true)).orderBy(asc(storeCategories.sortOrder), asc(storeCategories.id));
    const ids = categories.map(category => category.id);
    const products = ids.length ? await db.select({
      ...getTableColumns(storeProducts),
      merchantListing: sql<boolean>`exists(select 1 from nasj_ops.listings l where l.product=${storeProducts.id})`,
    }).from(storeProducts).where(inArray(storeProducts.categoryId, ids)).orderBy(asc(storeProducts.sortOrder), asc(storeProducts.id)) : [];
    res.set("Cache-Control", "no-store").json({ categories, terms: await readTerms().catch(()=>[]), products: products.filter(product => product.visible).map(product => ({ ...publicProduct(product), merchantListing: product.merchantListing })) });
  } catch (error) {
    console.error("[Catalog] Public read failed:", error instanceof Error ? error.message : "unknown error");
    res.status(503).json({ error: "الكتالوج غير متاح حاليًا" });
  }
});

router.get("/design-ai/status", async (_req, res) => {
  res.set("Cache-Control", "no-store");
  if (process.env.DESIGN_AI_ENABLED !== "true" || !process.env.MANUS_API_URL || !process.env.MANUS_API_KEY) {
    return res.json({ enabled: false });
  }
  try {
    const models = await listLLMModels();
    res.json({ enabled: models.data.some(model => model.id === "gpt-6-luna") });
  } catch {
    res.json({ enabled: false });
  }
});

router.post("/design-ai/brief", sameOrigin, limitDesignAi, async (req, res) => {
  const body = req.body;
  if (!isObject(body) || !Number.isSafeInteger(body.productId) || Number(body.productId) < 0 ||
      !validText(body.designDescription, 1500) || body.designDescription.trim().length < 10 ||
      (body.designColor !== undefined && (typeof body.designColor !== "string" || body.designColor.length > 240)) ||
      (body.designFabric !== undefined && (typeof body.designFabric !== "string" || body.designFabric.length > 120))) {
    return res.status(400).json({ error: "أضيفي وصفًا واضحًا للتصميم واختاري خياراته" });
  }
  const designOptions = sanitizeDesignOptions(body.designOptions);
  if (!designOptions) return res.status(400).json({ error: "أحد خيارات التصميم غير صالح" });
  if (process.env.DESIGN_AI_ENABLED !== "true" || !process.env.MANUS_API_URL || !process.env.MANUS_API_KEY) {
    return res.status(503).json({ error: "خدمة موجز التصميم بالذكاء الاصطناعي غير مفعّلة بعد؛ يمكنك إرسال الطلب دونها" });
  }
  try {
    await seedIfEmpty();
    const [product] = await getCatalogDb().select().from(storeProducts).where(eq(storeProducts.id, Number(body.productId))).limit(1);
    if (!product || !product.visible) return res.status(400).json({ error: "المنتج غير متاح حاليًا" });
    const [category] = await getCatalogDb().select({ visible: storeCategories.visible }).from(storeCategories).where(eq(storeCategories.id, product.categoryId)).limit(1);
    if (!category?.visible) return res.status(400).json({ error: "قسم هذا المنتج غير متاح حاليًا" });
    const models = await listLLMModels();
    const modelId = "gpt-6-luna";
    if (!models.data.some(model => model.id === modelId)) return res.status(503).json({ error: "نموذج موجز التصميم غير متاح في هذا المشروع" });
    if (!(await consumeDailyDesignAiQuota())) return res.status(429).json({ error: "اكتمل الحد اليومي لموجزات التصميم؛ أرسلي الطلب للمصمم مباشرة" });
    const result = await invokeLLM({
      model: modelId,
      reasoning: { effort: "low" },
      max_completion_tokens: 260,
      response_format: {
        type: "json_schema",
        json_schema: {
          name: "nasj_design_brief",
          strict: true,
          schema: {
            type: "object",
            properties: { brief: { type: "string" } },
            required: ["brief"],
            additionalProperties: false,
          },
        },
      },
      messages: [
        { role: "system", content: "أنت مساعد إعداد موجزات فنية أولية لمصمم أزياء. لخّص طلب العميل بالعربية في فقرة قصيرة قابلة للتنفيذ، وميّز بين الاختيارات المؤكدة والاقتراحات، ولا تخترع قياسات أو ضمانات للخامة أو التصنيع. أخرج JSON بالمخطط المحدد فقط." },
        { role: "user", content: JSON.stringify({ product: product.title, description: body.designDescription, colors: typeof body.designColor === "string" ? body.designColor.trim() : "", fabric: typeof body.designFabric === "string" ? body.designFabric.trim() : "", options: designOptions }) },
      ],
    });
    const content = result.choices[0]?.message.content;
    const text = typeof content === "string" ? content : Array.isArray(content) ? content.map(part => part.type === "text" ? part.text : "").join("\n") : "";
    const parsed = JSON.parse(text) as { brief?: unknown };
    if (typeof parsed.brief !== "string" || !parsed.brief.trim() || parsed.brief.length > 1200) throw new Error("Invalid brief output");
    res.set("Cache-Control", "no-store").json({ brief: parsed.brief.trim(), disclaimer: "موجز مساعد للمصمم، وليس ضمانًا لتطابق الخامة أو التنفيذ." });
  } catch {
    res.status(503).json({ error: "تعذّر إعداد الموجز الآن؛ أرسلي مواصفاتك ليطلع عليها المصمم مباشرة" });
  }
});

router.post("/sample-designs", sameOrigin, limitSampleRequests, express.raw({ type: [...ALLOWED_SAMPLE_DESIGN_TYPES.keys()], limit: "6mb" }), async (req, res) => {
  const mimeType = req.get("content-type")?.split(";")[0]?.trim().toLowerCase() || "";
  const extension = ALLOWED_SAMPLE_DESIGN_TYPES.get(mimeType);
  const bytes = Buffer.isBuffer(req.body) ? req.body : Buffer.alloc(0);
  if (!extension || !bytes.length || bytes.length > 6 * 1024 * 1024) return res.status(400).json({ error: "المرفق يجب أن يكون JPG أو PNG أو WebP أو AVIF أو PDF وبحجم لا يتجاوز 6 ميغابايت" });
  const validMagic = extension === "jpg" ? bytes[0] === 0xff && bytes[1] === 0xd8 && bytes[2] === 0xff
    : extension === "png" ? bytes.subarray(0, 8).equals(Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]))
    : extension === "webp" ? bytes.toString("ascii", 0, 4) === "RIFF" && bytes.toString("ascii", 8, 12) === "WEBP"
    : extension === "avif" ? bytes.toString("ascii", 4, 12).includes("ftyp") && /avif|avis/.test(bytes.toString("ascii", 8, 16))
    : bytes.toString("ascii", 0, 5) === "%PDF-";
  if (!validMagic) return res.status(400).json({ error: "محتوى المرفق لا يطابق نوع الملف" });
  let storage: ReturnType<typeof sampleDesignStorageConfig>;
  try {
    sessionSecret();
    storage = sampleDesignStorageConfig();
  } catch {
    return res.status(503).json({ error: "إعداد التخزين الآمن لمرفقات العينات غير مكتمل" });
  }
  const path = `${randomBytes(16).toString("hex")}.${extension}`;
  try {
    const response = await fetch(`${storage.base.origin}/storage/v1/object/${encodeURIComponent(storage.bucket)}/${encodeURIComponent(path)}`, {
      method: "POST",
      headers: { Authorization: `Bearer ${storage.key}`, apikey: storage.key, "Content-Type": mimeType, "x-upsert": "false" },
      body: new Uint8Array(bytes),
    });
    if (!response.ok) return res.status(502).json({ error: "تعذر حفظ المرفق الخاص؛ تحققي من تطبيق migration" });
    const uploadToken = sampleDesignUploadToken(path, mimeType);
    res.status(201).set("Cache-Control", "no-store").json({ uploadToken, mimeType, expiresIn: 7200 });
  } catch {
    await removeSampleDesign(path);
    res.status(502).json({ error: "تعذر الاتصال بمخزن مرفقات العينات" });
  }
});

router.post("/sample-requests", sameOrigin, limitSampleRequests, async (req, res) => {
  const body = req.body;
  if (!isObject(body) || !Number.isSafeInteger(body.productId) || Number(body.productId) < 0 ||
      !validText(body.size, 80) || !validText(body.customerName, 120) || !validText(body.customerCity, 120) ||
      !validText(body.designDescription, 1500) || body.designDescription.trim().length < 10 ||
      (body.notes !== undefined && (typeof body.notes !== "string" || body.notes.length > 400)) ||
      (body.designColor !== undefined && (typeof body.designColor !== "string" || body.designColor.length > 240)) ||
      (body.designPrimaryColor !== undefined && (typeof body.designPrimaryColor !== "string" || body.designPrimaryColor.length > 80)) ||
      (body.designFabric !== undefined && (typeof body.designFabric !== "string" || body.designFabric.length > 120)) ||
      (body.aiBrief !== undefined && (typeof body.aiBrief !== "string" || body.aiBrief.length > 1200))) {
    return res.status(400).json({ error: "راجعي اسم المنتج والمقاس وبيانات التواصل" });
  }
  const designOptions = sanitizeDesignOptions(body.designOptions);
  if (!designOptions) return res.status(400).json({ error: "أحد خيارات التصميم غير صالح" });
  const uploadToken = body.designUploadToken ? readSampleDesignUploadToken(body.designUploadToken) : null;
  if ((body.designUploadToken && !uploadToken) || (!body.designUploadToken && body.designFileName !== undefined)) {
    return res.status(400).json({ error: "انتهت صلاحية مرفق التصميم؛ أرفقيه من جديد" });
  }
  const designFileName = uploadToken && typeof body.designFileName === "string"
    ? body.designFileName.replace(/[\\/\u0000-\u001f\u007f]/g, "_").trim().slice(0, 240)
    : "";
  if (uploadToken && !designFileName) return res.status(400).json({ error: "اسم مرفق التصميم غير صالح" });
  const customerPhone = normalizePhone(body.customerPhone);
  if (!customerPhone) return res.status(400).json({ error: "أدخلي رقم هاتف صحيحًا مع مفتاح الدولة عند الحاجة" });
  try {
    await seedIfEmpty();
    const db = getCatalogDb();
    if (uploadToken) {
      const [existing] = await db.select({ id: sampleRequests.id }).from(sampleRequests).where(eq(sampleRequests.designFilePath, uploadToken.path)).limit(1);
      if (existing) return res.status(409).json({ error: "استُخدم هذا المرفق من قبل؛ أرفقيه من جديد" });
    }
    const [product] = await db.select().from(storeProducts).where(eq(storeProducts.id, Number(body.productId))).limit(1);
    if (!product || !product.visible) {
      if (uploadToken) await removeSampleDesign(uploadToken.path);
      return res.status(400).json({ error: "هذا المنتج غير متاح لطلب عينة" });
    }
    const [category] = await db.select({ visible: storeCategories.visible }).from(storeCategories).where(eq(storeCategories.id, product.categoryId)).limit(1);
    if (!category?.visible) {
      if (uploadToken) await removeSampleDesign(uploadToken.path);
      return res.status(400).json({ error: "قسم هذا المنتج غير متاح حاليًا" });
    }
    const [created] = await db.insert(sampleRequests).values({
      productId: product.id, productName: product.title, productImage: product.imageUrls[0] ?? "",
      size: body.size.trim(), notes: typeof body.notes === "string" ? body.notes.trim() : "",
      designDescription: body.designDescription.trim(),
      designColor: typeof body.designColor === "string" ? body.designColor.trim() : "",
      designPrimaryColor: typeof body.designPrimaryColor === "string" ? body.designPrimaryColor.trim() : "",
      designFabric: typeof body.designFabric === "string" ? body.designFabric.trim() : "",
      designOptions,
      aiBrief: typeof body.aiBrief === "string" ? body.aiBrief.trim() : "",
      designFilePath: uploadToken?.path ?? null,
      designFileName: uploadToken ? designFileName : null,
      designFileMime: uploadToken?.mimeType ?? null,
      customerName: body.customerName.trim(), customerPhone, customerCity: body.customerCity.trim(),
    }).returning({ id: sampleRequests.id, createdAt: sampleRequests.createdAt });
    res.status(201).set("Cache-Control", "no-store").json({ ok: true, ...created });
  } catch {
    if (uploadToken) await removeSampleDesign(uploadToken.path);
    res.status(503).json({ error: "تعذر إرسال طلب العينة الآن؛ حاولي لاحقًا" });
  }
});

router.post("/admin/login", sameOrigin, (req, res) => {
  const ip = req.ip || "unknown";
  const now = Date.now();
  const attempt = attempts.get(ip);
  if (attempt && now - attempt.start < 15 * 60_000 && attempt.count >= 8) return res.status(429).json({ error: "محاولات كثيرة؛ حاولي بعد قليل" });
  if (!attempt || now - attempt.start >= 15 * 60_000) attempts.set(ip, { count: 0, start: now });
  const configured = process.env.ADMIN_PASSWORD;
  const password = isObject(req.body) && typeof req.body.password === "string" ? req.body.password : "";
  const valid = Boolean(configured && Buffer.byteLength(configured) >= 16 && password && secureEqual(hmac(password, "nasj-admin-password-check"), hmac(configured, "nasj-admin-password-check")));
  if (!valid) {
    const current = attempts.get(ip) ?? { count: 0, start: now };
    current.count += 1;
    attempts.set(ip, current);
    return res.status(401).json({ error: configured ? "كلمة المرور غير صحيحة" : "إعداد دخول المالك غير مكتمل" });
  }
  attempts.delete(ip);
  let token: string;
  try { token = sessionToken(); } catch { return res.status(503).json({ error: "إعداد الجلسة الآمنة غير مكتمل" }); }
  res.setHeader("Set-Cookie", ownerCookie(token, SESSION_SECONDS));
  res.json({ ok: true });
});
router.get("/admin/session", (req, res) => res.set("Cache-Control","no-store").json({ authenticated: isOwner(req),configured:Buffer.byteLength(process.env.ADMIN_PASSWORD||"")>=16&&Buffer.byteLength(process.env.ADMIN_SESSION_SECRET||"")>=32 }));
router.post("/admin/logout", sameOrigin, (_req, res) => {
  res.setHeader("Set-Cookie", ownerCookie("", 0));
  res.json({ ok: true });
});

router.get("/admin/dashboard", ownerOnly, async (_req, res) => {
  try {
    await seedIfEmpty();
    const db = getCatalogDb();
    const [products, requests] = await Promise.all([
      db.select({ id: storeProducts.id, visible: storeProducts.visible, price: storeProducts.price })
        .from(storeProducts),
      db.select({
        id: sampleRequests.id,
        productName: sampleRequests.productName,
        productImage: sampleRequests.productImage,
        customerName: sampleRequests.customerName,
        status: sampleRequests.status,
        createdAt: sampleRequests.createdAt,
      }).from(sampleRequests).orderBy(desc(sampleRequests.createdAt), desc(sampleRequests.id)).limit(8),
    ]);
    const requestCounts = requests.reduce<Record<string, number>>((counts, request) => {
      counts[request.status] = (counts[request.status] ?? 0) + 1;
      return counts;
    }, {});
    res.set("Cache-Control", "private, no-store").json({
      products: { total: products.length, visible: products.filter(product => product.visible).length },
      sampleRequests: { total: requests.length, byStatus: requestCounts },
      recentActivity: requests,
      capabilities: { sales: false, inventory: false, orders: false },
    });
  } catch {
    res.status(503).json({ error: "تعذر تحميل بيانات لوحة التاجر" });
  }
});

router.get("/admin/categories", ownerOnly, async (_req, res) => {
  try {
    await seedIfEmpty();
    res.json(await getCatalogDb().select().from(storeCategories).orderBy(asc(storeCategories.sortOrder), asc(storeCategories.id)));
  } catch { res.status(503).json({ error: "تعذر تحميل الأقسام؛ تحققي من إعداد قاعدة البيانات" }); }
});
router.post("/admin/categories", sameOrigin, ownerOnly, async (req, res) => {
  const body = req.body;
  if (!isObject(body) || !validText(body.name, 120)) return res.status(400).json({ error: "اسم القسم مطلوب" });
  try {
    await seedIfEmpty();
    const db = getCatalogDb();
    const order = await db.select({ value: max(storeCategories.sortOrder) }).from(storeCategories);
    const [created] = await db.insert(storeCategories).values({ name: body.name.trim(), sortOrder: (order[0]?.value ?? -1) + 1, visible: true }).returning();
    res.status(201).json(created);
  } catch { res.status(503).json({ error: "تعذر حفظ القسم" }); }
});
router.patch("/admin/categories/:id", sameOrigin, ownerOnly, async (req, res) => {
  const id = Number(req.params.id);
  if (!Number.isSafeInteger(id) || id < 0 || !isObject(req.body)) return res.status(400).json({ error: "بيانات القسم غير صحيحة" });
  const updates: Partial<typeof storeCategories.$inferInsert> = { updatedAt: new Date() };
  if (req.body.name !== undefined) {
    if (!validText(req.body.name, 120)) return res.status(400).json({ error: "اسم القسم غير صحيح" });
    updates.name = req.body.name.trim();
  }
  if (req.body.visible !== undefined) {
    if (typeof req.body.visible !== "boolean") return res.status(400).json({ error: "حالة الظهور غير صحيحة" });
    updates.visible = req.body.visible;
  }
  try {
    await seedIfEmpty();
    const [updated] = await getCatalogDb().update(storeCategories).set(updates).where(eq(storeCategories.id, id)).returning();
    if (!updated) return res.status(404).json({ error: "القسم غير موجود" });
    res.json(updated);
  } catch { res.status(503).json({ error: "تعذر تحديث القسم" }); }
});
router.get("/admin/products", ownerOnly, async (_req, res) => {
  try {
    await seedIfEmpty();
    const db = getCatalogDb();
    const products = await db.select().from(storeProducts).orderBy(asc(storeProducts.sortOrder), asc(storeProducts.id));
    res.json(products.map(publicProduct));
  } catch { res.status(503).json({ error: "تعذر تحميل المنتجات؛ تحققي من إعداد قاعدة البيانات" }); }
});
router.get("/admin/sample-requests", ownerOnly, async (_req, res) => {
  try {
    const rows = await getCatalogDb().select().from(sampleRequests)
      .orderBy(desc(sampleRequests.createdAt), desc(sampleRequests.id)).limit(300);
    res.set("Cache-Control", "no-store").json(rows.map(({ designFilePath, ...row }) => ({
      ...row,
      designFileUrl: designFilePath ? `/api/admin/sample-requests/${row.id}/design` : null,
    })));
  } catch {
    res.status(503).json({ error: "تعذر تحميل طلبات العينات؛ تحققي من إعداد قاعدة البيانات" });
  }
});
router.get("/admin/sample-requests/:id/design", ownerOnly, async (req, res) => {
  const id = Number(req.params.id);
  if (!Number.isSafeInteger(id) || id < 1) return res.status(400).json({ error: "رقم الطلب غير صحيح" });
  try {
    const [request] = await getCatalogDb().select({ path: sampleRequests.designFilePath, mime: sampleRequests.designFileMime })
      .from(sampleRequests).where(eq(sampleRequests.id, id)).limit(1);
    if (!request?.path || !request.mime) return res.status(404).json({ error: "مرفق التصميم غير موجود" });
    const extension = request.path.split(".").at(-1) || "";
    if (!/^[a-f0-9]{32}\.(jpg|png|webp|avif|pdf)$/.test(request.path) || ALLOWED_SAMPLE_DESIGN_TYPES.get(request.mime) !== extension) {
      return res.status(404).json({ error: "مرفق التصميم غير صالح" });
    }
    const storage = sampleDesignStorageConfig();
    const upstream = await fetch(`${storage.base.origin}/storage/v1/object/${encodeURIComponent(storage.bucket)}/${encodeURIComponent(request.path)}`, {
      headers: { Authorization: `Bearer ${storage.key}`, apikey: storage.key },
    });
    if (!upstream.ok) return res.status(502).json({ error: "تعذر فتح مرفق التصميم الخاص" });
    const bytes = Buffer.from(await upstream.arrayBuffer());
    if (!bytes.length || bytes.length > 6 * 1024 * 1024) return res.status(502).json({ error: "حجم المرفق المخزن غير صالح" });
    res.set({
      "Cache-Control": "private, no-store",
      "Content-Type": request.mime,
      "Content-Disposition": `inline; filename="nasj-design-${id}.${extension}"`,
      "X-Content-Type-Options": "nosniff",
      "Content-Security-Policy": "default-src 'none'; sandbox",
    }).send(bytes);
  } catch {
    res.status(503).json({ error: "تعذر فتح مرفق التصميم" });
  }
});
router.patch("/admin/sample-requests/:id", sameOrigin, ownerOnly, async (req, res) => {
  const id = Number(req.params.id);
  const status = isObject(req.body) ? req.body.status : undefined;
  if (!Number.isSafeInteger(id) || id < 1 || !["new", "contacted", "fulfilled", "cancelled"].includes(String(status))) {
    return res.status(400).json({ error: "حالة طلب العينة غير صحيحة" });
  }
  try {
    const [updated] = await getCatalogDb().update(sampleRequests)
      .set({ status: String(status), updatedAt: new Date() }).where(eq(sampleRequests.id, id)).returning();
    if (!updated) return res.status(404).json({ error: "طلب العينة غير موجود" });
    res.set("Cache-Control", "no-store").json(updated);
  } catch {
    res.status(503).json({ error: "تعذر تحديث حالة طلب العينة" });
  }
});
router.post("/admin/products", sameOrigin, ownerOnly, async (req, res) => {
  const body = req.body;
  if (!isObject(body) || !validText(body.title, 240) || /[<>"\']/.test(String(body.title)) || !validPrice(body.price) || !Number.isSafeInteger(body.categoryId) || !Array.isArray(body.imageUrls) || body.imageUrls.length < 1 || body.imageUrls.length > 8 || !body.imageUrls.every(url => validText(url, 2048) && imageLink(url))) {
    return res.status(400).json({ error: "راجعي اسم المنتج وسعره وقسمه وصورته" });
  }
  if (body.compareAtPrice != null && (!validPrice(body.compareAtPrice) || body.compareAtPrice < body.price)) return res.status(400).json({ error: "السعر قبل الخصم يجب أن يساوي السعر أو يزيد عليه" });
  try {
    await seedIfEmpty();
    const db = getCatalogDb();
    const [category] = await db.select().from(storeCategories).where(eq(storeCategories.id, Number(body.categoryId))).limit(1);
    if (!category || !category.visible) return res.status(400).json({ error: "اختاري قسمًا ظاهرًا" });
    const order = await db.select({ value: max(storeProducts.sortOrder) }).from(storeProducts);
    const insert = {
      categoryId: Number(body.categoryId), title: body.title.trim(), brand: validText(body.brand, 160) ? body.brand.trim() : "نَسْج",
      seller: validText(body.seller, 160) ? body.seller.trim() : "نَسْج", price: body.price,
      compareAtPrice: body.compareAtPrice == null ? null : body.compareAtPrice,
      imageUrls: body.imageUrls as string[], searchKeywords: typeof body.searchKeywords === "string" ? body.searchKeywords.slice(0, 1000) : "",
      rating: "4.8", reviewCount: 0, origin: typeof body.origin === "string" ? body.origin.slice(0, 80) : "",
      condition: "جديد", sizes: [], visible: true, sortOrder: (order[0]?.value ?? 54) + 1, legacyPath: body.imageUrls[0] as string,
    };
    const [created] = await db.insert(storeProducts).values(insert).returning();
    res.status(201).json(publicProduct(created));
  } catch { res.status(503).json({ error: "تعذر حفظ المنتج" }); }
});
router.patch("/admin/products/:id", sameOrigin, ownerOnly, async (req, res) => {
  const id = Number(req.params.id);
  const body = req.body;
  if (!Number.isSafeInteger(id) || id < 0 || !isObject(body)) return res.status(400).json({ error: "بيانات المنتج غير صحيحة" });
  const updates: Partial<typeof storeProducts.$inferInsert> = { updatedAt: new Date() };
  const textFields = ["title", "brand", "seller", "origin", "condition", "searchKeywords"] as const;
  for (const key of textFields) {
    if (body[key] === undefined) continue;
    const maxLength = key === "title" ? 240 : key === "searchKeywords" ? 1000 : key === "origin" ? 80 : 160;
    if (typeof body[key] !== "string" || body[key].length > maxLength || (key === "title" && !body[key].trim())) return res.status(400).json({ error: "أحد حقول النص غير صحيح" });
    if (/[<>"']/.test(body[key] as string)) return res.status(400).json({error:"احذف رموز التنسيق من النص"});
    if (key === "title") updates.title = (body[key] as string).trim();
    if (key === "brand") updates.brand = (body[key] as string).trim();
    if (key === "seller") updates.seller = (body[key] as string).trim();
    if (key === "origin") updates.origin = body[key] as string;
    if (key === "condition") updates.condition = body[key] as string;
    if (key === "searchKeywords") updates.searchKeywords = body[key] as string;
  }
  if (body.price !== undefined) {
    if (!validPrice(body.price)) return res.status(400).json({ error: "السعر غير صحيح" });
    updates.price = body.price;
  }
  if (body.compareAtPrice !== undefined) {
    if (body.compareAtPrice !== null && !validPrice(body.compareAtPrice)) return res.status(400).json({ error: "السعر قبل الخصم غير صحيح" });
    updates.compareAtPrice = body.compareAtPrice as number | null;
  }
  if (updates.price !== undefined && updates.compareAtPrice !== undefined && updates.compareAtPrice !== null && updates.compareAtPrice < updates.price) return res.status(400).json({ error: "السعر قبل الخصم يجب ألا يقل عن السعر" });
  if (body.imageUrls !== undefined) {
    if (!Array.isArray(body.imageUrls) || body.imageUrls.length > 8 || !body.imageUrls.every(url => validText(url, 2048) && imageLink(url))) return res.status(400).json({ error: "قائمة الصور غير صحيحة" });
    updates.imageUrls = body.imageUrls as string[];
    if (body.imageUrls[0]) updates.legacyPath = body.imageUrls[0] as string;
  }
  if (body.categoryId !== undefined) {
    if (!Number.isSafeInteger(body.categoryId)) return res.status(400).json({ error: "القسم غير صحيح" });
    updates.categoryId = body.categoryId as number;
  }
  if (body.visible !== undefined) {
    if (typeof body.visible !== "boolean") return res.status(400).json({ error: "حالة الظهور غير صحيحة" });
    updates.visible = body.visible;
  }
  try {
    await seedIfEmpty();
    const db = getCatalogDb();
    if (updates.categoryId !== undefined) {
      const [category] = await db.select().from(storeCategories).where(eq(storeCategories.id, updates.categoryId)).limit(1);
      if (!category) return res.status(400).json({ error: "القسم غير موجود" });
    }
    const [updated] = await db.update(storeProducts).set(updates).where(eq(storeProducts.id, id)).returning();
    if (!updated) return res.status(404).json({ error: "المنتج غير موجود" });
    res.json(publicProduct(updated));
  } catch { res.status(503).json({ error: "تعذر تحديث المنتج" }); }
});
const receiveImage=express.raw({ type: [...ALLOWED_IMAGE_TYPES.keys()], limit: "2mb" });
router.post("/admin/images",sameOrigin,ownerOnly,receiveImage,saveImage);
router.post("/merchant/images",sameOrigin,merchantOnly,receiveImage,saveImage);
async function saveImage(req:Request,res:Response){
  const contentType = req.get("content-type") || "";
  const extension = ALLOWED_IMAGE_TYPES.get(contentType);
  const bytes = Buffer.isBuffer(req.body) ? req.body : Buffer.alloc(0);
  if (!extension || !bytes.length || bytes.length > 2 * 1024 * 1024) return res.status(400).json({ error: "الصورة يجب أن تكون JPG أو PNG أو WebP أو AVIF وبحجم لا يتجاوز ٢ ميغابايت" });
  const validMagic = extension === "jpg" ? bytes[0] === 0xff && bytes[1] === 0xd8 && bytes[2] === 0xff
    : extension === "png" ? bytes.subarray(0, 8).equals(Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]))
    : extension === "webp" ? bytes.toString("ascii", 0, 4) === "RIFF" && bytes.toString("ascii", 8, 12) === "WEBP"
    : bytes.toString("ascii", 4, 12).includes("ftyp") && /avif|avis/.test(bytes.toString("ascii", 8, 16));
  if (!validMagic) return res.status(400).json({ error: "محتوى الملف لا يطابق نوع الصورة" });
  const supabaseUrl = process.env.SUPABASE_URL;
  const serviceKey = process.env.SUPABASE_SERVICE_ROLE_KEY;
  const bucket = process.env.SUPABASE_STORAGE_BUCKET || "product-images";
  // Merchant images must have a stable, same-origin /api/photos URL.
  if (res.locals.merchant || !supabaseUrl || !serviceKey) {
    if(bytes.length>2*1024*1024)return res.status(400).json({error:"استخدم صورة بحجم ٢ ميغابايت أو أقل"});
    try{
      const [p]=await getCatalogDb().execute(sql`insert into nasj_ops.photos(mime,content) values(${contentType},decode(${bytes.toString("base64")},'base64')) returning id`);
      return res.status(201).json({url:"/api/photos/"+p.id});
    }catch{return res.status(503).json({error:"تعذّر حفظ الصورة"})}
  }
  const objectPath = `${randomBytes(16).toString("hex")}.${extension}`;
  try {
    const base = new URL(supabaseUrl);
    const uploadUrl = `${base.origin}/storage/v1/object/${encodeURIComponent(bucket)}/${objectPath}`;
    const response = await fetch(uploadUrl, { method: "POST", headers: { Authorization: `Bearer ${serviceKey}`, apikey: serviceKey, "Content-Type": contentType, "x-upsert": "false" }, body: new Uint8Array(bytes) });
    if (!response.ok) return res.status(502).json({ error: "تعذر رفع الصورة إلى مخزن الملفات" });
    const imageUrl = `${base.origin}/storage/v1/object/public/${encodeURIComponent(bucket)}/${objectPath}`;
    res.status(201).json({ url: imageUrl });
  } catch {
    res.status(502).json({ error: "تعذر الاتصال بمخزن الصور" });
  }
}

const api = express();
api.disable("x-powered-by");
api.set("trust proxy", 1);
api.use(express.json({ limit: "1mb" }));
api.use("/api", router);
// Vercel catch-all file routing may strip the /api prefix; support both URL forms.
api.use("/", router);
export default api;
