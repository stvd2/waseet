import { afterEach, describe, expect, it, vi } from "vitest";
import { existsSync } from "node:fs";
import { resolve } from "node:path";
import { products } from "../lib/catalog";
import { checkoutErrorMessage, cleanOptions, mountStore } from "./store.js";
import { restoreStore } from "./storage.js";

const stateKey = "waseet.store.v1";
let cleanup;
afterEach(() => {
  cleanup?.();
  cleanup = undefined;
  vi.unstubAllGlobals();
  vi.useRealTimers();
});

// Exercise the actual event delegation and rendering with a minimal host,
// without making any requests to payment, account or shipping services.
function setup(cloud = null, storeData = null) {
  vi.useFakeTimers();
  const storage = new Map();
  const fetchMock = vi.fn().mockResolvedValue({ ok: true, json: async () => ({ id: 100, createdAt: new Date().toISOString() }) });
  vi.stubGlobal("fetch", fetchMock);
  vi.stubGlobal("localStorage", {
    getItem: key => storage.get(key),
    removeItem: key => storage.delete(key),
    setItem: (key, value) => storage.set(key, value),
  });
  const handlers = {};
  const elements = new Map();
  const element = () => ({
    classList: { toggle() {} },
    style: {},
    innerHTML: "",
    showModal() {
      this.open = true;
    },
    close() {
      this.open = false;
    },
    append() {},
    remove() {},
    addEventListener() {},
    setAttribute() {},
    removeAttribute() {},
  });
  const find = key => {
    if (!elements.has(key)) elements.set(key, element());
    return elements.get(key);
  };
  const host = {
    querySelector: find,
    querySelectorAll: () => [],
    addEventListener: (name, fn, options) => {
      handlers[name] = fn;
      options.signal.addEventListener("abort", () => delete handlers[name]);
    },
  };
  vi.stubGlobal("document", { createElement: element });
  vi.stubGlobal("window", {
    scrollTo: vi.fn(),
    matchMedia: () => ({ matches: false, addEventListener() {} }),
  });
  vi.stubGlobal(
    "FormData",
    class {
      constructor(form) {
        this.form = form;
      }
      get(key) {
        return this.form[key] ?? null;
      }
      getAll(key) {
        const value = this.form[key];
        return Array.isArray(value) ? value : value == null ? [] : [value];
      }
    }
  );
  const start = () => {
    cleanup = mountStore(host, products, storeData, cloud);
  };
  start();
  const act = action =>
    handlers.click({
      target: {
        closest: s => (s === "[data-do]" ? { dataset: { do: action } } : null),
      },
      preventDefault() {},
    });
  const submit = (id, fields) =>
    handlers.submit({ target: { id, ...fields }, preventDefault() {} });
  const read = () => JSON.parse(storage.get(stateKey));
  return { act, submit, find, read, start, handlers, storage, fetchMock };
}

describe("NASJ storefront", () => {
  const variantData = {
    categories: [{ id: 10, name: "عبايات", visible: true, sortOrder: 0 }],
    products: [{ id: 45, cat: 10, categoryId: 10, title: "عباية", price: 120, compareAtPrice: null, imageUrls: ["/catalog/p45.avif"], seller: "نَسْج", sizes: ["XS", "M"], colors: ["أسود", "كحلي"], designs: ["سادة", "مطرّز"] }],
  };
  it("requires size, color and design before adding a variant to the cart", () => {
    const { act, read } = setup(null, variantData);
    act("product:45");
    act("add:45");
    expect(read().cart).toHaveLength(0);
    act("size:M");
    act("add:45");
    expect(read().cart).toHaveLength(0);
    act("color:أسود");
    act("add:45");
    expect(read().cart).toHaveLength(0);
    act("design:سادة");
    act("add:45");
    expect(read().cart[0]).toMatchObject({ id: 45, size: "M", color: "أسود", design: "سادة", qty: 1 });
    act("design:مطرّز");
    act("add:45");
    expect(read().cart).toHaveLength(2);
    act("color:أسود");
    act("design:سادة");
    act("add:45");
    expect(read().cart[0].qty).toBe(2);
    expect(read().cart[1]).toMatchObject({ design: "مطرّز", qty: 1 });
  });
  it("reports a guest favorite saved only after the cloud confirms the write", async () => {
    const cloud = { restore: async () => null, save: vi.fn().mockResolvedValue(undefined) };
    const { act, find, read } = setup(cloud);
    act("like:45");
    expect(read().fav).toEqual([45]);
    expect(find("#msg").textContent).toBeUndefined();
    await vi.advanceTimersByTimeAsync(0);
    expect(cloud.save).toHaveBeenCalledWith({ cart: [], fav: [45] });
    expect(find("#msg").textContent).toBe("تم الحفظ في المفضلة");
  });
  it("keeps a failed favorite write pending and does not claim it was saved", async () => {
    const cloud = { restore: async () => null, save: vi.fn().mockRejectedValue(new Error("BASKET_NOT_SAVED")) };
    const { act, find, read, storage } = setup(cloud);
    act("like:45");
    await vi.advanceTimersByTimeAsync(0);
    expect(read().fav).toEqual([45]);
    expect(storage.get("nasj.pendingBasket.v2")).toBe(JSON.stringify({ cart: [], fav: [45] }));
    expect(find("#msg").textContent).toContain("تعذر حفظ المفضلة في حساب الضيف");
    expect(find("#msg").textContent).not.toBe("تم الحفظ في المفضلة");
  });
  it("sends size, color and design to the checkout RPC and shows stock errors", async () => {
    const calls = [];
    const cloud = {
      restore: async () => null,
      save: async () => {},
      catalog: async () => [],
      update: async () => ({}),
      checkout: async (...args) => {
        calls.push(args);
        if (calls.length === 1) throw new Error("OUT_OF_STOCK");
        return { id: "10000010", city: args[2], method: args[3], items: [], amount: { goods: 120, ship: 25, fee: 0, total: 145 }, step: 0, issue: null, when: "22/12/2026", cloud: true };
      },
    };
    const { act, submit, read } = setup(cloud, variantData);
    act("product:45");
    act("size:M");
    act("color:أسود");
    act("design:سادة");
    act("add:45");
    act("checkout");
    submit("pay", { city: "جدة", method: "مدى" });
    await vi.advanceTimersByTimeAsync(20);
    expect(calls[0][1]).toEqual([{ id: 45, size: "M", color: "أسود", design: "سادة", qty: 1 }]);
    expect(read().cart).toHaveLength(1);
    submit("pay", { city: "جدة", method: "مدى" });
    await vi.advanceTimersByTimeAsync(20);
    expect(calls).toHaveLength(2);
    expect(calls[1][0]).toBe(calls[0][0]);
    expect(read().cart).toHaveLength(0);
  });
  it("maps every checkout error code to a specific Arabic message", () => {
    expect(checkoutErrorMessage("OUT_OF_STOCK")).toContain("نفدت الكمية");
    expect(checkoutErrorMessage("INVALID_VARIANT")).toContain("غير متوفر");
    expect(checkoutErrorMessage("INVALID_ITEM")).toContain("حدّث السلة");
    expect(checkoutErrorMessage("INVALID_CART")).toContain("طريقة الدفع");
    expect(checkoutErrorMessage("AUTH_REQUIRED")).toContain("حدّث الصفحة");
    expect(checkoutErrorMessage("NASJ_UNAVAILABLE")).toBe("تعذر تأكيد الطلب التجريبي. سلتك محفوظة، أعد المحاولة.");
    expect(cleanOptions([" S ", "S", "", "مقاس موحد", 5], 80)).toEqual(["S", "مقاس موحد"]);
  });
  it("keeps the enlarged logo, the quiet home layout, and all product images", () => {
    const { act, find } = setup();
    const header = find("#top").innerHTML;
    expect(header).toContain("/brand/nasj-512.png");
    expect(header).not.toContain("أحذية");
    act("cats");
    expect(find("#pop").innerHTML).toContain("طلب عيّنة");
    expect(header).not.toContain("nasjType");
    expect(find("#main").innerHTML.match(/class="card"/g)).toHaveLength(3);
    act("all");
    const grid = find("#main").innerHTML;
    expect(grid.match(/class="card"/g)).toHaveLength(18);
    const paths = [...grid.matchAll(/<img [^>]*src="([^"]+)"/g)].map(
      match => match[1]
    );
    expect(new Set(paths).size).toBe(18);
    for (const src of [
      ...paths,
      "/catalog/p45.avif",
      "/terms/Nasj.pdf",
      "/brand/nasj.png",
      "/videos/waseet-hero.mp4",
    ]) {
      expect(
        existsSync(resolve(import.meta.dirname, "../../public", src.slice(1))),
        src
      ).toBe(true);
    }
  });
  it("searches by origin and escapes text in results", () => {
    const { find, submit } = setup();
    submit("search", { query: "تركيا" });
    expect(find("#main").innerHTML.match(/class="card"/g)).toHaveLength(4);
    submit("search", { query: "<b>اختبار</b>" });
    expect(find("#main").innerHTML).not.toContain("<b>اختبار</b>");
  });
  it("persists size and quantity, charges once per seller, and only simulates checkout", () => {
    const { act, submit, read, start, handlers } = setup();
    act("like:45");
    act("product:45");
    act("add:45");
    expect(read().cart).toHaveLength(0);
    act("size:2–3");
    act("add:45");
    act("plus:0");
    expect(read().cart[0]).toMatchObject({ qty: 2, id: 45, size: "2–3" });
    cleanup();
    expect(Object.keys(handlers)).toHaveLength(0);
    start();
    act("cart");
    act("checkout");
    submit("pay", { city: "جدة", method: "مدى" });
    expect(read().orders[0].amount).toMatchObject({
      goods: 238,
      ship: 25,
      total: 263,
    });
    expect(read().cart).toHaveLength(0);
    expect(read().fav).toEqual([45]);
    const id = read().orders[0].id;
    act("advance:" + id);
    expect(read().orders[0].step).toBe(1);
  });
  it("sends sample requests to the server and keeps an escaped local confirmation record", async () => {
    const { act, submit, read, find, fetchMock } = setup();
    act("sample");
    act("garment:45");
    act("sampleNext");
    await submit("sampleForm", { sampleSize: "2–3", sampleNotes: "<b>cotton</b>", designDescription: "فستان مريح بطول متوسط للاستخدام اليومي", designFabric: "قطن", designColors: ["أبيض"], designOption_silhouette: ["واسع"], customerName: "نوال", customerPhone: "+966501234567", customerCity: "الرياض" });
    expect(fetchMock).toHaveBeenCalledWith("/api/sample-requests", expect.objectContaining({
      method: "POST", credentials: "same-origin",
      body: JSON.stringify({ productId: 45, size: "2–3", notes: "<b>cotton</b>", designDescription: "فستان مريح بطول متوسط للاستخدام اليومي", designColor: "أبيض", designPrimaryColor: "", designFabric: "قطن", designOptions: { silhouette: ["واسع"], neckline: [], sleeves: [], construction: [], closure: [], embellishment: [], pattern: [] }, aiBrief: "", designUploadToken: undefined, designFileName: undefined, customerName: "نوال", customerPhone: "+966501234567", customerCity: "الرياض" }),
    }));
    expect(read().samples[0].id).toBe(45);
    expect(read().orders).toHaveLength(0);
    expect(find("#pop").innerHTML).toContain("&lt;b&gt;cotton&lt;/b&gt;");
  });
  it("does not record a sample request locally when the server rejects it", async () => {
    const { act, submit, storage, fetchMock } = setup();
    fetchMock.mockResolvedValueOnce({ ok: false, json: async () => ({ error: "تعذر إرسال طلب العينة" }) });
    act("sample");
    act("garment:45");
    act("sampleNext");
    await submit("sampleForm", { sampleSize: "2–3", sampleNotes: "", designDescription: "وصف لاختبار فشل الشبكة", customerName: "نوال", customerPhone: "0501234567", customerCity: "الرياض" });
    expect(storage.has(stateKey)).toBe(false);
  });
  it("ignores corrupted storage and products outside the catalog", () => {
    const { storage } = setup();
    storage.set(stateKey, "bad json");
    expect(restoreStore(stateKey, 55)).toEqual({});
    storage.set(
      stateKey,
      JSON.stringify({
        cart: [null, { id: 65, qty: 1, size: "" }],
        fav: [2, 2, 123],
        orders: [{}],
      })
    );
    expect(restoreStore(stateKey, 55)).toMatchObject({
      cart: [],
      orders: [],
      fav: [2],
    });
  });
});

it("composes a local brief from the garment, size, fabric, colors and cut without customer data", () => {
  const { act, find, fetchMock } = setup();
  act("sample");
  act("garment:45");
  act("sampleNext");
  Object.assign(find("#sampleForm"), {
    sampleSize: "4–5", designFabric: "قطن", designPrimaryColor: "أزرق", designColors: ["وردي"],
    designOption_silhouette: ["واسع"], customerName: "خصوصي", customerPhone: "0000000000"
  });
  act("sampleAi");
  const brief = find("#sampleAIBrief").value;
  for (const word of ["طقم أطفال", "4–5", "قطن", "أزرق", "وردي", "واسع"]) expect(brief).toContain(word);
  expect(brief).not.toMatch(/خصوصي|0000000000/);
  expect(fetchMock).not.toHaveBeenCalled();
});

it("preserves a guest cart on decline or network failure and reuses the same checkout key on retry", async () => {
  const basket = { cart: [{ id:45, qty:1, size:"2–3" }], fav:[45] };
  const receipt = { id:"10000001", city:"جدة", method:"مدى", items:basket.cart, cloud:true,
    when:"today", amount:{ goods:119, ship:25, fee:0, total:144, simulation:true, payment:"DEMO-test", parcels:1 }, step:0 };
  const cloud = { restore:async()=>({basket, orders:[]}), save:vi.fn().mockResolvedValue(null),
    checkout:vi.fn().mockRejectedValueOnce(new Error("offline")).mockResolvedValueOnce(receipt),
    update:vi.fn().mockResolvedValue({...receipt,step:1}) };
  const { act, submit, read, find } = setup(cloud);
  await vi.advanceTimersByTimeAsync(0);
  expect(read().cart).toEqual(basket.cart);
  act("plus:0");
  act("minus:0");
  const pay = { city:"جدة", method:"مدى" };
  await submit("pay", {...pay,scenario:"declined"});
  expect(cloud.checkout).not.toHaveBeenCalled();
  await submit("pay",pay);
  expect(read().cart).toHaveLength(1);
  expect(cloud.save).toHaveBeenLastCalledWith(basket);
  await submit("pay",pay);
  expect(cloud.checkout).toHaveBeenCalledTimes(2);
  expect(cloud.checkout.mock.calls[0][0]).toBe(cloud.checkout.mock.calls[1][0]);
  expect(read().cart).toHaveLength(0);
  expect(read().orders[0].id).toBe(receipt.id);
  expect(find("#pop").innerHTML).toContain("SIM-10000001-1");
  act("advance:10000001");
  await vi.advanceTimersByTimeAsync(0);
  expect(cloud.update).toHaveBeenCalledWith(receipt.id,{step:1});
  expect(read().orders[0].step).toBe(1);
});
