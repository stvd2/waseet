import { afterEach, beforeEach, expect, it, vi } from "vitest";
import { guest, cloud, sendSample } from "./cloud";
const key = "nasj.guest.v1";
const valid = {
  access_token: "test-access",
  refresh_token: "test-refresh",
  user: { id: "guest-1" },
  expires_at: Math.floor(Date.now() / 1000) + 3600,
};
let store, request;
const reply = (data, status = 200) =>
  new Response(JSON.stringify(data), { status });
beforeEach(() => {
  store = new Map();
  vi.stubGlobal("localStorage", {
    getItem: k => store.get(k) ?? null,
    setItem: (k, v) => store.set(k, v),
  });
  vi.stubGlobal("navigator", { locks: { request: (_key, fn) => fn() } });
  request = vi.fn();
  vi.stubGlobal("fetch", request);
});
afterEach(() => vi.unstubAllGlobals());
it("browses without creating anonymous users and reuses one session across concurrent saves", async () => {
  expect(await cloud.restore()).toBeNull();
  expect(request).not.toHaveBeenCalled();
  request.mockResolvedValueOnce(reply([]));
  await cloud.catalog();
  expect(request.mock.calls[0][1].headers.Authorization).toBeUndefined();
  request.mockResolvedValueOnce(reply(valid));
  const [a, b] = await Promise.all([guest(), guest()]);
  expect(a.user.id).toBe(b.user.id);
  expect(request).toHaveBeenCalledTimes(2);
  expect(request.mock.calls[1][0]).toMatch(/auth\/v1\/signup$/);
  request.mockResolvedValueOnce(reply([
    { owner_id: "guest-1", cart: [], fav: [45] },
  ], 201));
  await cloud.save({ cart: [], fav: [45], owner_id: "guest-2" });
  const [, options] = request.mock.calls[2];
  expect(options.headers.Authorization).toBe("Bearer test-access");
  expect(JSON.parse(options.body)).toEqual({
    owner_id: "guest-1",
    cart: [],
    fav: [45],
  });
  expect(options.headers.Prefer).toBe(
    "resolution=merge-duplicates,return=representation"
  );
});
it("rejects a basket write when Supabase returns no matching saved row", async () => {
  store.set(key, JSON.stringify(valid));
  request.mockResolvedValueOnce(reply([]));
  await expect(cloud.save({ cart: [], fav: [45] })).rejects.toThrow(
    "BASKET_NOT_SAVED"
  );
});
it("refreshes without creating a replacement guest on failure", async () => {
  const old = JSON.stringify({ ...valid, expires_at: 0 });
  store.set(key, old);
  request.mockResolvedValueOnce(reply({}, 401));
  await expect(guest()).rejects.toThrow("NASJ_UNAVAILABLE");
  expect(store.get(key)).toBe(old);
  expect(request).toHaveBeenCalledTimes(1);
  expect(request.mock.calls[0][0]).toContain("grant_type=refresh_token");
});
it("sends sample notes and file data with a verified reference", async () => {
  store.set(key, JSON.stringify(valid));
  const ref = "bcfee409-c603-4ec6-8b04-871201a0fa04";
  const details = { notes: "اختبار" },
    files = [{ name: "design.pdf", data: "JVBERi0xLjQK" }];
  request.mockResolvedValueOnce(reply(ref));
  await expect(sendSample(ref, details, files)).resolves.toEqual({
    reference: "NASJ-" + ref.toUpperCase(),
  });
  expect(JSON.parse(request.mock.calls[0][1].body)).toEqual({
    p_reference: ref,
    p_files: files,
    p_details: details,
  });
  request.mockResolvedValueOnce(reply("bad-reference"));
  await expect(sendSample(ref, details, files)).rejects.toThrow(
    "SAMPLE_NOT_SAVED"
  );
});
it("does not trust a stale order total", async () => {
  store.set(key, JSON.stringify(valid));
  request.mockResolvedValueOnce(reply({ message: "PRICE_CHANGED" }, 400));
  await expect(
    cloud.checkout("test", [], "جدة", "مدى", false, 1)
  ).rejects.toThrow("PRICE_CHANGED");
});

it("passes size, color and design variants to the checkout RPC", async () => {
  store.set(key, JSON.stringify(valid));
  request.mockResolvedValueOnce(reply({
    id: 10000009,
    city: "جدة",
    method: "مدى",
    items: [{ id: 45, size: "2–3", color: "أسود", design: "كلاسيكي", qty: 1, price: 120 }],
    amount: { goods: 120, ship: 25, fee: 0, total: 145 },
    step: 0,
    issue: null,
    created_at: new Date().toISOString(),
  }));
  request.mockResolvedValueOnce(reply(true));
  await cloud.checkout("variant-test", [{ id: 45, size: "2–3", color: "أسود", design: "كلاسيكي", qty: 1 }], "جدة", "مدى", false, 145);
  const body = JSON.parse(request.mock.calls[0][1].body);
  expect(body.p_items).toEqual([{ id: 45, size: "2–3", color: "أسود", design: "كلاسيكي", qty: 1 }]);
  expect(request.mock.calls[0][0]).toContain("nasj_demo_checkout");
});

it("accepts confirmation for a product without inventory variants", async () => {
  store.set(key, JSON.stringify(valid));
  request.mockResolvedValueOnce(reply({
    id: 10000010, city: "جدة", method: "مدى", items: [{ id: 0, qty: 1, size: "", color: "", design: "", price: 120 }],
    amount: { goods: 120, ship: 25, fee: 0, total: 145 }, step: 0, issue: null, created_at: new Date().toISOString(),
  }));
  request.mockResolvedValueOnce(reply(true));
  await expect(cloud.checkout("no-inventory-test", [{ id: 0, qty: 1 }], "جدة", "مدى", false, 145)).resolves.toBeDefined();
  expect(request.mock.calls[1][0]).toContain("nasj_demo_payment_confirm");
});

it("accepts an idempotent confirmation when retrying an already confirmed request", async () => {
  store.set(key, JSON.stringify(valid));
  const receipt = { id: 10000011, city: "جدة", method: "مدى", items: [{ id: 0, qty: 1, size: "", color: "", design: "", price: 120 }], amount: { goods: 120, ship: 25, fee: 0, total: 145 }, step: 0, issue: null, created_at: new Date().toISOString() };
  request.mockResolvedValueOnce(reply(receipt)).mockResolvedValueOnce(reply(true));
  await cloud.checkout("retry-test", [{ id: 0, qty: 1 }], "جدة", "مدى", false, 145);
  request.mockResolvedValueOnce(reply(receipt)).mockResolvedValueOnce(reply(true));
  await expect(cloud.checkout("retry-test", [{ id: 0, qty: 1 }], "جدة", "مدى", false, 145)).resolves.toBeDefined();
});

it("creates a cash-on-delivery order without simulated payment confirmation", async () => {
  store.set(key, JSON.stringify(valid));
  request.mockResolvedValueOnce(reply({
    id: 10000012, city: "جدة", method: "الدفع عند الاستلام", items: [{ id: 0, qty: 1, size: "", color: "", design: "", price: 120 }],
    amount: { goods: 120, ship: 25, fee: 0, total: 145 }, step: 0, issue: null, created_at: new Date().toISOString(),
  }));
  await expect(cloud.checkout("cod-test", [{ id: 0, qty: 1 }], "جدة", "الدفع عند الاستلام", false, 145)).resolves.toBeDefined();
  expect(request.mock.calls.some(call => String(call[0]).includes("nasj_demo_payment_confirm"))).toBe(false);
});

it("accepts Arabic sizes and product color/design options in the catalog", async () => {
  request.mockResolvedValueOnce(reply([
    { id: 55, title: "عبايات", brand: "نَسْج", seller: "نَسْج", price: 120, was: 180, cat: 1, sizes: ["M", "مقاس موحد"], colors: ["أسود"], designs: ["سادة"] },
  ]));
  const rows = await cloud.catalog();
  expect(rows[0].sizes).toEqual(["M", "مقاس موحد"]);
  expect(rows[0].colors).toEqual(["أسود"]);
  expect(rows[0].designs).toEqual(["سادة"]);
});
