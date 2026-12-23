import React from "react";
import { afterEach, beforeEach, expect, it, vi } from "vitest";
const state = vi.hoisted(() => ({ effect: undefined as undefined | (() => (() => void)), host: undefined as any, mount: vi.fn(), cloud: { catalog: vi.fn() } }));
vi.mock("react", async original => ({ ...await original<any>(), useRef: () => ({ current: state.host }), useLayoutEffect: (fn: any) => { state.effect = fn; } }));
vi.mock("../client/src/storefront/store.js", () => ({ mountStore: state.mount }));
vi.mock("../client/src/storefront/cloud", () => ({ cloud: state.cloud }));
import Home from "../client/src/pages/Home";
let cleanup: (() => void) | undefined;
const data = { categories: [], products: [], synthetic: true };
function element() {
  return { className: "", textContent: "", innerHTML: "", content: { cloneNode: () => ({}) }, append() {}, remove() {}, setAttribute() {}, replaceChildren() {} };
}
beforeEach(() => {
  state.mount.mockReset().mockReturnValue(vi.fn());
  state.cloud.catalog.mockClear();
  state.host = { shadowRoot: element() };
  vi.stubGlobal("React", React);
  vi.stubGlobal("window", {});
  vi.stubGlobal("document", { createElement: element });
  vi.stubGlobal("fetch", vi.fn().mockResolvedValue({ ok: true, json: async () => data }));
});
afterEach(() => { cleanup?.(); cleanup = undefined; vi.unstubAllGlobals(); });
async function mount() {
  Home();
  cleanup = state.effect?.();
  await vi.waitFor(() => expect(state.mount.mock.calls.length).toBe(1));
  return state.mount.mock.calls[0];
}
it("never passes a cloud adapter when runtime config is unavailable", async () => {
  const args = await mount();
  expect(args[3] === undefined || args[3] === null).toBe(true);
  expect(state.cloud.catalog.mock.calls.length).toBe(0);
});
it("never passes a cloud adapter in Preview even with accidentally populated cloud fields", async () => {
  vi.stubGlobal("window", { __MANUS_CONFIG__: { environment: "preview", dataMode: "synthetic", cloudEnabled: true, supabaseUrl: "https://staging-fixture.invalid", supabasePublishableKey: "fake-test-only" } });
  const args = await mount();
  expect(args[3] === undefined || args[3] === null).toBe(true);
  expect(args[1]).toEqual([]);
  expect(args[2].synthetic).toBe(true);
});
it("falls back only to local synthetic fixtures when storefront fails", async () => {
  vi.stubGlobal("fetch", vi.fn().mockRejectedValue(new Error("TEST_STORE_UNAVAILABLE")));
  const args = await mount();
  expect(args[3] === undefined || args[3] === null).toBe(true);
  expect(args[2]?.synthetic).toBe(true);
  expect(args[2]?.products.length > 0).toBe(true);
  expect(state.cloud.catalog.mock.calls.length).toBe(0);
});
it("retains explicitly configured nonpreview cloud behavior", async () => {
  vi.stubGlobal("window", { __MANUS_CONFIG__: { environment: "production", dataMode: "cloud", cloudEnabled: true, supabaseUrl: "https://staging-fixture.invalid", supabasePublishableKey: "fake-test-only" } });
  const args = await mount();
  expect(args[3] === state.cloud).toBe(true);
});
it("checks runtime config after the storefront request resolves", async () => {
  const browser: any = {};
  vi.stubGlobal("window", browser);
  vi.stubGlobal("fetch", vi.fn().mockImplementation(async () => {
    browser.__MANUS_CONFIG__ = { environment: "preview", dataMode: "synthetic", cloudEnabled: false };
    return { ok: true, json: async () => data };
  }));
  const args = await mount();
  expect(args[3] === undefined || args[3] === null).toBe(true);
});
