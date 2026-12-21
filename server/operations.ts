import { createHash, randomBytes, scrypt, timingSafeEqual } from "node:crypto";

import { parse } from "cookie";
import { sql } from "drizzle-orm";
import { z } from "zod";
import type { Request, Response, RequestHandler, Router } from "express";
import { getCatalogDb } from "./catalogDb.js";

const digest = (s: string) => createHash("sha256").update(s).digest("hex");
async function passwordHash(
  password: string,
  salt = randomBytes(16).toString("hex")
) {
  const key = await new Promise<Buffer>((resolve, reject) =>
    scrypt(
      password,
      salt,
      64,
      { N: 32768, r: 8, p: 3, maxmem: 67108864 },
      (e, key) => (e ? reject(e) : resolve(key))
    )
  );
  return salt + ":" + key.toString("hex");
}
const post =
  <T extends z.ZodTypeAny>(
    schema: T,
    work: (body: z.infer<T>, req: Request, res: Response) => Promise<unknown>
  ): RequestHandler =>
  async (req, res) => {
    const parsed = schema.safeParse(req.body ?? {});
    if (!parsed.success) {
      res.status(400).json({ error: "راجع الحقول المطلوبة والقيم المدخلة" });
      return;
    }
    try {
      const result = await work(parsed.data, req, res);
      if (!res.headersSent)
        res.set("Cache-Control", "no-store").json(result ?? { ok: true });
    } catch (e) {
      if (!res.headersSent)
        res
          .status((e as { code?: string }).code === "23505" ? 409 : 503)
          .json({
            error:
              (e as { code?: string }).code === "23505"
                ? "الاسم أو المعرّف مستخدم مسبقًا"
                : "تعذّر إتمام العملية، راجع الاتصال وإعدادات المتجر",
          });
    }
  };
const empty = z.object({});
const password = z
  .string()
  .min(16)
  .max(128)
  .refine(v => v.trim().length >= 16);
const login = z
  .string()
  .trim()
  .toLowerCase()
  .regex(/^[a-z0-9_-]{3,40}$/)
  .refine(v => v !== "owner");
const title = z
  .string()
  .trim()
  .min(2)
  .max(150)
  .regex(/^[^<>"'&\x00-\x1f]+$/);
const code = z
  .string()
  .trim()
  .toUpperCase()
  .regex(/^[A-Z0-9_-]{3,24}$/);
const key = (_merchant: boolean) => "nasj_vendor";
function cookie(req: Request, merchant: boolean) {
  const token = parse(req.headers.cookie || "")[key(merchant)];
  return token?.match(/^[a-f0-9]{64}$/) ? digest(token) : null;
}
export async function principal(req: Request, merchant = true) {
  const hash = cookie(req, merchant);
  if (!hash) return null;
  const [a] = await getCatalogDb().execute(
    sql`select id,name,login from nasj_ops.accounts where session_hash=${hash} and active and expires>now() and (login='owner')=${!merchant}`
  );
  return a as { id: string; name: string; login: string } | undefined;
}
function setCookie(res: Response, merchant: boolean, value = "") {
  res.cookie(key(merchant), value, {
    httpOnly: true,
    sameSite: "strict",
    secure: process.env.NODE_ENV === "production",
    path: "/",
    maxAge: value ? 43200000 : 0,
  });
}
export async function revoke(req: Request, res: Response, merchant = true) {
  const hash = cookie(req, merchant);
  setCookie(res, merchant);
  if (hash)
    await getCatalogDb().execute(
      sql`update nasj_ops.accounts set session_hash=null,expires=null where session_hash=${hash}`
    );
}
const limits = new Map<string, { start: number; n: number }>();
const throttle: RequestHandler = (req, res, next) => {
  const now = Date.now(),
    ip = req.ip || "";
  for (const [k, v] of limits) if (now - v.start > 900000) limits.delete(k);
  const rec = limits.get(ip) ?? { start: now, n: 0 };
  limits.set(ip, rec);
  if (++rec.n > 15) {
    res.status(429).json({ error: "انتظر ١٥ دقيقة قبل المحاولة مجددًا" });
    return;
  }
  next();
};
const vendor: RequestHandler = async (req, res, next) => {
  try {
    const a = await principal(req, true);
    if (a) {
      res.locals.merchant = a;
      next();
      return;
    }
  } catch {}
  res.status(401).json({ error: "سجّل دخول التاجر أولًا" });
};
export const readTerms = () =>
  getCatalogDb().execute(
    sql`select topic,sections from nasj_ops.terms order by topic`
  );
export function mountOperations(
  router: Router,
  origin: RequestHandler,
  admin: RequestHandler
) {
  router.post(
    "/admin/advice",
    origin,
    admin,
    throttle,
    post(empty, async (_, req, res) => {
      const key = process.env.OPENROUTER_API_KEY;
      if (!key)
        return res
          .status(503)
          .json({
            error:
              "أضف OPENROUTER_API_KEY في إعدادات الإنتاج ثم أعد النشر لتفعيل التحليل الخارجي المجاني.",
          });
      const [totals] = await getCatalogDb().execute(sql`select
   (select count(*) from public.sample_requests where status='new') as new_samples,
   count(o.id) filter(where o.step<7) as pending_orders,
   count(o.id) filter(where o.issue is not null and not coalesce(s.resolved,false)) as complaints,
   (select count(*) from public.store_products where visible) as visible_products,
   (select count(*) from nasj_ops.coupons where active and until_date>=current_date) as active_coupons
   from public.nasj_orders o left join public.nasj_support s on o.id=s.order_id and o.issue=s.issue`);
      const response = await fetch(
        "https://openrouter.ai/api/v1/chat/completions",
        {
          method: "POST",
          redirect: "error",
          signal: AbortSignal.timeout(30000),
          headers: {
            Authorization: "Bearer " + key,
            "Content-Type": "application/json",
          },
          body: JSON.stringify({
            model: "openrouter/free",
            max_tokens: 650,
            messages: [
              {
                role: "system",
                content:
                  "أنت مساعد تشغيل متجر نَسْج التجريبي. قدم بالعربية ثلاث أولويات محددة لليوم مبنية على الأعداد التالية فقط. لا تخترع أرقامًا ولا تدع تنفيذ أي إجراء. لا توصي بتحصيل حقيقي. استخدم نصا بسيطا.",
              },
              { role: "user", content: JSON.stringify(totals) },
            ],
          }),
        }
      );
      const advice = response.ok
        ? (await response.json()).choices?.[0]?.message?.content
        : null;
      if (typeof advice !== "string" || !advice.trim())
        return res
          .status(503)
          .json({
            error:
              "تعذّر التحليل المجاني الآن. راجع المفتاح أو الحصة المجانية، ثم حاول لاحقًا.",
          });
      return { advice: advice.slice(0, 3000) };
    })
  );
  router.post(
    "/merchant/login",
    origin,
    throttle,
    post(z.object({ login, password }), async (b, req, res) => {
      const merchant = true,
        user = b.login;
      const db = getCatalogDb();
      const [row] = await db.execute(
        sql`select id,password_hash from nasj_ops.accounts where login=${user} and active`
      );
      const stored = String(row?.password_hash ?? "");
      const test = await passwordHash(
        b.password,
        stored.split(":")[0] || undefined
      );
      if (
        !row ||
        stored.length !== test.length ||
        !timingSafeEqual(Buffer.from(stored), Buffer.from(test))
      )
        return res
          .status(401)
          .json({ error: "تعذّر الدخول، راجع بيانات الحساب" });
      const token = randomBytes(32).toString("hex");
      await db.execute(
        sql`update nasj_ops.accounts set session_hash=${digest(token)},expires=now()+interval '12 hours' where id=${row.id} and active`
      );
      setCookie(res, merchant, token);
    })
  );
  router.post(
    "/merchant/logout",
    origin,
    post(empty, async (_, req, res) => revoke(req, res, true))
  );
  router.get(
    "/admin/operations",
    admin,
    post(empty, async () => {
      const db = getCatalogDb();
      const orders =
        await db.execute(sql`select o.id,o.city,o.items,o.amount,o.created_at,o.issue,o.step,s.response,s.resolved
    from public.nasj_orders o left join public.nasj_support s on s.order_id=o.id and s.issue=o.issue order by o.created_at desc`);
      const merchants = await db.execute(
        sql`select id,name,login,active from nasj_ops.accounts where login<>'owner' order by created_at desc`
      );
      const coupons = await db.execute(
        sql`select code,percent,active,until_date::text as expiry from nasj_ops.coupons order by until_date desc`
      );
      return { orders, merchants, coupons, terms: await readTerms() };
    })
  );
  router.post(
    "/admin/merchants",
    origin,
    admin,
    post(z.object({ login, name: title, password }), async b => {
      if (b.name === "نَسْج" || b.name === "إدارة نَسْج")
        return Promise.reject();
      const hash = await passwordHash(b.password);
      await getCatalogDb().execute(
        sql`insert into nasj_ops.accounts(login,name,password_hash) values(${b.login},${b.name},${hash})`
      );
    })
  );
  router.post(
    "/admin/merchant-status",
    origin,
    admin,
    post(z.object({ id: z.string().uuid(), active: z.boolean() }), async b => {
      await getCatalogDb().execute(
        sql`update nasj_ops.accounts set active=${b.active},session_hash=null where id=${b.id} and login<>'owner'`
      );
    })
  );
  router.post(
    "/admin/terms",
    origin,
    admin,
    post(
      z.object({
        topic: z.enum(["ship", "seller", "about", "protect", "return"]),
        sections: z
          .array(
            z.tuple([
              z.string().trim().min(1).max(120),
              z.string().trim().min(1).max(3000),
            ])
          )
          .min(1)
          .max(50),
      }),
      async b => {
        await getCatalogDb().execute(
          sql`insert into nasj_ops.terms(topic,sections) values(${b.topic},${JSON.stringify(b.sections)}::jsonb) on conflict(topic) do update set sections=excluded.sections,updated=now()`
        );
      }
    )
  );
  router.post(
    "/admin/coupons",
    origin,
    admin,
    post(
      z.object({
        code,
        percent: z.number().int().min(1).max(95),
        active: z.boolean(),
        expiry: z.string().regex(/^\d{4}-\d\d-\d\d$/),
      }),
      async b => {
        await getCatalogDb().execute(
          sql`insert into nasj_ops.coupons(code,percent,active,until_date) values(${b.code},${b.percent},${b.active},${b.expiry}) on conflict(code) do update set percent=excluded.percent,active=excluded.active,until_date=excluded.until_date`
        );
      }
    )
  );
  router.post(
    "/coupon",
    origin,
    post(z.object({ code }), async (b, _, res) => {
      const [found] = await getCatalogDb().execute(
        sql`select code,percent from nasj_ops.coupons where code=${b.code} and active and until_date>=(now() at time zone 'Asia/Riyadh')::date`
      );
      return (
        found || res.status(404).json({ error: "الكود غير صالح أو منتهي" })
      );
    })
  );
  const id = z.coerce.number().int().positive().safe();
  router.post(
    "/admin/order",
    origin,
    admin,
    post(
      z.object({ id, step: z.number().int().min(0).max(6) }),
      async (b, _, res) => {
        const saved = await getCatalogDb().execute(
          sql`update public.nasj_orders set step=step+1 where id=${b.id} and step=${b.step} and (issue is null or exists(select 1 from public.nasj_support s where s.order_id=nasj_orders.id and s.issue=nasj_orders.issue and s.resolved)) returning id`
        );
        if (!saved.length)
          return res
            .status(409)
            .json({ error: "حدّث القائمة وتأكد من إغلاق الشكوى أولًا" });
      }
    )
  );
  router.post(
    "/admin/support",
    origin,
    admin,
    post(
      z.object({
        id,
        issue: z.string().min(1),
        response: z.string().trim().min(1).max(1500),
        resolved: z.boolean(),
      }),
      async (b, _, res) => {
        const saved = await getCatalogDb()
          .execute(sql`insert into public.nasj_support(order_id,issue,response,resolved)
   select id,issue,${b.response},${b.resolved} from public.nasj_orders where id=${b.id} and issue=${b.issue}
   on conflict(order_id) do update set issue=excluded.issue,response=excluded.response,resolved=excluded.resolved,updated_at=now() returning order_id`);
        if (!saved.length)
          return res.status(409).json({ error: "تغيّر البلاغ، حدّث القائمة" });
      }
    )
  );

  router.get(
    "/merchant/dashboard",
    vendor,
    post(empty, async (_, req, res) => {
      const db = getCatalogDb(),
        a = res.locals.merchant;
      const products = await db.execute(
        sql`select p.id,p.title,p.sizes,p.colors,p.designs,p.origin,p.price::float8,p.compare_at_price::float8 as before,p.image_urls->>0 as image,p.visible,p.category_id as category from public.store_products p inner join nasj_ops.listings l on l.product=p.id where l.merchant=${a.id} order by p.id desc`
      );
      const categories = await db.execute(
        sql`select id,name from public.store_categories where visible order by sort_order,id`
      );
      const orders = await db.execute(
        sql`select o.id,o.step,o.created_at,jsonb_agg(line.item) as items from public.nasj_orders o cross join lateral jsonb_array_elements(o.items) line(item) join nasj_ops.listings l on l.product=(line.item->>'id')::int where l.merchant=${a.id} group by o.id,o.step,o.created_at order by o.created_at desc`
      );
      return { name: a.name, products, categories, orders };
    })
  );
  const option = z.string().trim().min(1).max(48).regex(/^[^<>"'&:\x00-\x1f]+$/);
  const choices = (item: typeof option) => z.array(item).max(40)
    .transform(values => [...new Set(values)]).optional();
  const price = z.number().positive().max(9999999).multipleOf(0.01);
  router.post(
    "/merchant/product",
    origin,
    vendor,
    post(
      z
        .object({
          title,
          price,
          before: price.nullable(),
          origin: z.string().trim().max(80).regex(/^[^<>"'&\x00-\x1f]*$/).optional(),
          sizes: choices(option.max(16)),
          colors: choices(option),
          designs: choices(option),
          image: z.string().max(2048).refine(imageLink),
          category: z.number().int().nonnegative(),
          id: id.optional(),
        })
        .refine(b => b.before === null || b.before > b.price),
      async (b, _, res) => {
        const a = res.locals.merchant,
          db = getCatalogDb();
        const photos = JSON.stringify([b.image]);
        const sizes = JSON.stringify(b.sizes) ?? null;
        const colors = JSON.stringify(b.colors) ?? null;
        const designs = JSON.stringify(b.designs) ?? null;
        const rows = b.id
          ? await db.execute(sql`update public.store_products p set
    origin=coalesce(${b.origin ?? null}::text,p.origin),
    sizes=coalesce(${sizes}::jsonb,p.sizes),
    colors=coalesce(${colors}::jsonb,p.colors),
    designs=coalesce(${designs}::jsonb,p.designs),title=${b.title},price=${b.price},compare_at_price=${b.before},image_urls=${photos}::jsonb,legacy_path=${b.image},category_id=${b.category},updated_at=now()
  from nasj_ops.listings l where l.product=p.id and l.merchant=${a.id} and p.id=${b.id} and exists(select 1 from public.store_categories where id=${b.category} and visible) returning p.id`)
          : await db.execute(sql`with added as (insert into public.store_products(category_id,brand,title,price,compare_at_price,image_urls,seller,legacy_path,visible,origin,sizes,colors,designs,sort_order)
    select id,${a.name},${b.title},${b.price},${b.before},${photos}::jsonb,${a.name},${b.image},true,${b.origin ?? ""},${sizes ?? "[]"}::jsonb,${colors ?? "[]"}::jsonb,${designs ?? "[]"}::jsonb,coalesce((select max(sort_order) from public.store_products),0)+1 from public.store_categories where id=${b.category} and visible returning id)
   insert into nasj_ops.listings(product,merchant) select id,${a.id} from added returning product`);
        if (!rows.length)
          return res.status(404).json({ error: "المنتج أو القسم غير متاح" });
      }
    )
  );
  router.get("/photos/:id", async (req, res) => {
    if (!z.string().uuid().safeParse(req.params.id).success)
      return res.sendStatus(404);
    try {
      const [p] = await getCatalogDb().execute(
        sql`select mime,content from nasj_ops.photos where id=${req.params.id}`
      );
      if (!p) return res.sendStatus(404);
      res
        .set({
          "X-Content-Type-Options": "nosniff",
          "Cache-Control": "public,max-age=86400",
          "Content-Type": String(p.mime),
        })
        .send(p.content);
    } catch {
      res.sendStatus(503);
    }
  });
}
export const merchantOnly = vendor;
export function imageLink(link: string) {
  return (
    /^\/api\/photos\/[a-f0-9-]{36}$/.test(link) ||
    /^\/catalog\/[\w.-]+$/.test(link) ||
    (/^https:\/\/[^<>\s"'\\]+$/i.test(link) && URL.canParse(link))
  );
}
