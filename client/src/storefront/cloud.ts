import { nasjRequest, submitSample } from "@shared/nasj";
import { z } from "zod";
import { captchaToken } from "./captcha";

const sessionKey = "nasj.guest.v1";
type Session = {
  access_token: string;
  refresh_token: string;
  expires_at: number;
  user: { id: string };
};
let pending: Promise<Session> | undefined;
function stored(): Session | null {
  const raw = localStorage.getItem(sessionKey);
  return raw ? JSON.parse(raw) : null;
}
async function signupBody() {
  // Only new guests solve the CAPTCHA; refreshing an existing session never does.
  const token = await captchaToken().catch(() => {
    throw Error("NO_GUEST");
  });
  return token
    ? { data: {}, gotrue_meta_security: { captcha_token: token } }
    : { data: {} };
}
async function login(): Promise<Session> {
  const last = stored();
  if (last && last.expires_at > Date.now() / 1000 + 90) return last;
  // Never silently replace an existing guest when a refresh fails.
  const data = last
    ? await nasjRequest("/auth/v1/token?grant_type=refresh_token", undefined, {
        refresh_token: last.refresh_token,
      })
    : await nasjRequest("/auth/v1/signup", undefined, await signupBody());
  if (
    !data?.access_token ||
    !data?.refresh_token ||
    !data?.user?.id ||
    (last && last.user.id !== data.user.id)
  )
    throw Error("NO_GUEST");
  const session = {
    access_token: data.access_token,
    refresh_token: data.refresh_token,
    expires_at:
      data.expires_at ?? Math.floor(Date.now() / 1000) + data.expires_in,
    user: { id: data.user.id },
  };
  localStorage.setItem(sessionKey, JSON.stringify(session));
  return session;
}
async function acquire(): Promise<Session> {
  if (navigator.locks) return await navigator.locks.request("nasj-auth", login);
  return login();
}
export function guest(): Promise<Session> {
  if (!pending)
    pending = acquire().finally(() => {
      pending = undefined;
    });
  return pending;
}

const product = z.object({
  id: z.number().int().nonnegative(),
  title: z.string().max(240),
  brand: z.string().max(100),
  seller: z.string().max(100),
  price: z.number().int().positive(),
  was: z.number().int().positive(),
  cat: z.number().int().min(0).max(11),
  sizes: z.array(z.string().trim().min(1).max(80).regex(/^[\p{L}\p{N}–\-\s]{0,80}$/u)).max(40),
  colors: z.array(z.string().trim().min(1).max(80)).max(40).optional(),
  designs: z.array(z.string().trim().min(1).max(120)).max(40).optional(),
});
const line = z.object({
  id: z.number().int().min(0).max(2147483647),
  size: z.string().max(80),
  color: z.string().max(80).optional(),
  design: z.string().max(120).optional(),
  qty: z.number().int().min(1).max(10),
});
const basket = z.object({
  cart: z.array(line).max(150),
  fav: z.array(z.number().int().min(0).max(2147483647)).max(55),
});
const order = z
  .object({
    id: z.number().int().positive(),
    city: z.string(),
    method: z.string(),
    items: z.array(line.extend({ price: z.number().nonnegative(), title: z.string().optional(), seller: z.string().optional() })),
    amount: z.object({
      goods: z.number(),
      discount:z.number().optional(),coupon:z.string().optional(),
      ship: z.number(),
      fee: z.number(),
      total: z.number(),
      simulation: z.boolean().optional(),
      payment: z.string().optional(),
      parcels: z.number().int().min(1).max(150).optional(),
    }),
    step: z.number().int().min(0).max(7),
    issue: z.string().nullable(),
    created_at: z.string(),
  })
  .transform(r => ({
    ...r,
    id: String(r.id),
    when: new Date(r.created_at).toLocaleDateString("ar-SA-u-ca-gregory"),
    cloud: true,
  }));
export const cloud = {
  async catalog() {
    return z
      .array(product)
      .parse(
        await nasjRequest(
          "/rest/v1/nasj_products?select=id,title,brand,seller,price,was,cat,sizes&order=id.asc"
        )
      );
  },
  async restore() {
    if (!stored()) return null;
    const { access_token } = await guest();
    const [b, orders, replies] = await Promise.all([
      nasjRequest(
        "/rest/v1/nasj_baskets?select=cart,fav&limit=1",
        access_token
      ),
      nasjRequest(
        "/rest/v1/nasj_orders?select=id,city,method,items,amount,step,issue,created_at&order=created_at.desc",
        access_token
      ),
      nasjRequest("/rest/v1/nasj_support?select=order_id,response,resolved",access_token).catch(()=>[]),
    ]);
    const support=z.array(z.object({order_id:z.number(),response:z.string(),resolved:z.boolean()})).parse(replies);
    return {
      basket: b[0] ? basket.parse(b[0]) : null,
      orders: z.array(order).parse(orders).map(o=>({...o,reply:support.find(s=>String(s.order_id)===o.id)})),
    };
  },
  async save(state: z.infer<typeof basket>) {
    const { access_token, user } = await guest();
    const expected = basket.parse(state);
    const rows = await nasjRequest(
      "/rest/v1/nasj_baskets?on_conflict=owner_id",
      access_token,
      { owner_id: user.id, ...expected },
      "POST",
      "resolution=merge-duplicates,return=representation"
    );
    const saved = z
      .array(
        z.object({
          owner_id: z.string(),
          cart: basket.shape.cart,
          fav: basket.shape.fav,
        })
      )
      .parse(rows);
    if (
      saved.length !== 1 ||
      saved[0].owner_id !== user.id ||
      JSON.stringify(saved[0].cart) !== JSON.stringify(expected.cart) ||
      JSON.stringify(saved[0].fav) !== JSON.stringify(expected.fav)
    )
      throw new Error("BASKET_NOT_SAVED");
  },
  async checkout(
    request: string,
    items: unknown[],
    city: string,
    method: string,
    protect: boolean,
    total: number, coupon?:string
  ) {
    const { access_token } = await guest();
    const saved = await nasjRequest(
      coupon ? "/rest/v1/rpc/nasj_coupon_checkout" : "/rest/v1/rpc/nasj_demo_checkout",
      access_token,
      {
        p_request: request,
        p_items: items,
        p_city: city,
        p_method: method,
        p_protect: protect,
        p_total: total,
        ...(coupon?{p_code:coupon}:{}),
      }
    );
    if (method !== "الدفع عند الاستلام") {
      const confirmed = await nasjRequest(
        "/rest/v1/rpc/nasj_demo_payment_confirm",
        access_token,
        { p_request: request }
      );
      if (confirmed !== true && !(Array.isArray(confirmed) && confirmed[0] === true)) throw new Error("DEMO_PAYMENT_NOT_CONFIRMED");
    }
    return order.parse(Array.isArray(saved) ? saved[0] : saved);
  },
  async failPayment(request: string) {
    const { access_token } = await guest();
    const released = await nasjRequest(
      "/rest/v1/rpc/nasj_demo_payment_failed",
      access_token,
      { p_request: request }
    );
    return released === true || (Array.isArray(released) && released[0] === true);
  },
  async update(id: string, change: { step: number } | { issue: string }) {
    const { access_token } = await guest();
    const rows = await nasjRequest(
      "/rest/v1/nasj_orders?id=eq." + encodeURIComponent(id),
      access_token,
      change,
      "PATCH",
      "return=representation"
    );
    if (rows?.length !== 1) throw new Error("NOT_SAVED");
    return order.parse(rows[0]);
  },
};
export async function sendSample(
  reference: string,
  details: unknown,
  files: unknown
) {
  const { access_token } = await guest();
  return submitSample(access_token, reference, details, files);
}
