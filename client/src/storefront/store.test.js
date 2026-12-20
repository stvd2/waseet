import { afterEach, describe, expect, it, vi } from "vitest";
import { existsSync } from "node:fs";
import { resolve } from "node:path";
import { products } from "../lib/catalog";
import { mountStore } from "./store.js";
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
function setup(cloud) {
  vi.useFakeTimers();
  const storage = new Map();
  vi.stubGlobal("localStorage", {
    getItem: key => storage.get(key),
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
    location: { assign: vi.fn() },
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
    }
  );
  const start = () => {
    cleanup = mountStore(host, products, cloud);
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
  return { act, submit, find, read, start, handlers, storage };
}

describe("NASJ storefront", () => {
  it("keeps the enlarged logo, the quiet home layout, and all product images", () => {
    const { act, find } = setup();
    const header = find("#top").innerHTML;
    expect(header).toContain("/brand/nasj.png");
    expect(header).not.toContain("nasjType");
    expect(find("#main").innerHTML.match(/class="card"/g)).toHaveLength(8);
    act("all");
    const grid = find("#main").innerHTML;
    expect(grid.match(/class="card"/g)).toHaveLength(55);
    const paths = [...grid.matchAll(/<img [^>]*src="([^"]+)"/g)].map(
      match => match[1]
    );
    expect(new Set(paths).size).toBe(55);
    for (const src of [
      ...paths,
      "/catalog/p45.avif",
      "/terms/Waseet.pdf",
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
    expect(find("#main").innerHTML.match(/class="card"/g)).toHaveLength(6);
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
  it("opens the sample page from navigation or a catalog item", () => {
    const { act } = setup();
    act("sample");
    expect(window.location.assign).toHaveBeenCalledWith("/sample-request");
    act("sample:45");
    expect(window.location.assign).toHaveBeenCalledWith(
      "/sample-request?product=45"
    );
  });
  it("keeps existing local drafts readable and escapes notes", () => {
    const { act, storage, find, start } = setup();
    cleanup();
    storage.set(
      stateKey,
      JSON.stringify({
        samples: [{ id: 45, size: "2–3", notes: "<b>cotton</b>" }],
      })
    );
    start();
    act("samples");
    expect(find("#pop").innerHTML).toContain("&lt;b&gt;cotton&lt;/b&gt;");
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

it("keeps the cart on a network failure and retries with the same checkout key", async () => {
  const catalog = async () =>
    Array.from({ length: 55 }, (_, id) => ({
      id,
      price: 129,
      was: 149,
      cat: 11,
      title: "قطعة",
      seller: "مصنع",
      brand: "قطن",
      sizes: ["2–3"],
    }));
  const checkout = vi
    .fn()
    .mockRejectedValueOnce(Error("network"))
    .mockResolvedValueOnce({
      id: "10000123",
      items: [{ id: 45, qty: 1, size: "2–3", price: 129 }],
      amount: { goods: 129, ship: 25, fee: 0, total: 154 },
      city: "جدة",
      method: "مدى",
      step: 0,
      cloud: true,
      when: "today",
    });
  const cloud = {
    catalog,
    restore: async () => null,
    save: vi.fn().mockResolvedValue(null),
    checkout,
  };
  const { act, submit, read } = setup(cloud);
  await vi.advanceTimersByTimeAsync(0);
  act("product:45");
  act("size:2–3");
  act("add:45");
  act("checkout");
  submit("pay", { city: "جدة", method: "مدى" });
  await vi.advanceTimersByTimeAsync(0);
  expect(read().cart.length).toBe(1);
  expect(cloud.save).toHaveBeenCalledWith({
    cart: [{ id: 45, size: "2–3", qty: 1 }],
    fav: [],
  });
  submit("pay", { city: "جدة", method: "مدى" });
  await vi.advanceTimersByTimeAsync(0);
  expect(checkout).toHaveBeenCalledTimes(2);
  expect(checkout.mock.calls[0][0]).toBe(checkout.mock.calls[1][0]);
  expect(checkout.mock.calls[1][5]).toBe(154);
  expect(read().cart).toEqual([]);
  expect(read().orders[0].id).toBe("10000123");
});
