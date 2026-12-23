import { afterEach, beforeEach, expect, it, vi } from "vitest";
import { cloud, guest } from "../client/src/storefront/cloud";
import { startLogin } from "../client/src/const";
const browser: any = { location: { href: "/", origin: "https://staging-fixture.invalid" } };
let fetchMock: any, append: any, read: any;
beforeEach(() => {
  delete browser.__MANUS_CONFIG__;
  browser.location.href = "/";
  browser.self = browser;
  browser.top = browser;
  fetchMock = vi.fn().mockRejectedValue(new Error("TEST_OUTBOUND_BLOCKED"));
  append = vi.fn();
  read = vi.fn().mockReturnValue(JSON.stringify({ access_token: "fake-old-token", expires_at: 0, refresh_token: "fake-refresh-test-only" }));
  vi.stubEnv("VITE_TURNSTILE_SITE_KEY", "fake-inherited-key-test-only");
  vi.stubGlobal("window", browser);
  vi.stubGlobal("fetch", fetchMock);
  vi.stubGlobal("navigator", {});
  vi.stubGlobal("localStorage", { getItem: read });
  vi.stubGlobal("document", { head: { appendChild: append }, body: { appendChild: append }, createElement: vi.fn() });
});
afterEach(() => { vi.unstubAllEnvs(); vi.unstubAllGlobals(); });
it("CAPTCHA returns before rendering or reading an inherited site key in Preview", async () => {
  browser.__MANUS_CONFIG__ = { environment: "preview", dataMode: "synthetic", cloudEnabled: true, supabaseUrl: "https://staging-fixture.invalid", supabasePublishableKey: "fake-publishable-test-only" };
  vi.resetModules();
  const { captchaToken } = await import("../client/src/storefront/captcha");
  await expect(captchaToken()).resolves.toBeUndefined();
  expect(append.mock.calls.length).toBe(0);
  expect(fetchMock.mock.calls.length).toBe(0);
});
it("offline guest acquisition rejects before reading saved auth or fetching", async () => {
  await expect(guest()).rejects.toThrow("NASJ_UNAVAILABLE");
  expect(read.mock.calls.length).toBe(0);
  expect(fetchMock.mock.calls.length).toBe(0);
  expect(append.mock.calls.length).toBe(0);
});
it("Preview cloud restoration never reads old sessions or restores a guest", async () => {
  browser.__MANUS_CONFIG__ = { environment: "preview", dataMode: "synthetic", cloudEnabled: false };
  await expect(cloud.restore()).resolves.toBeNull();
  expect(read.mock.calls.length).toBe(0);
  expect(fetchMock.mock.calls.length).toBe(0);
});
it.each(["google", "microsoft", "github", "manus"] as const)("Preview blocks %s login without navigating or calling external auth", provider => {
  browser.__MANUS_CONFIG__ = { environment: "preview", dataMode: "synthetic", oauthPortalUrl: "https://generic-oauth.invalid", projectId: "fake-generic-project" };
  expect(() => startLogin(provider)).toThrow("AUTH_UNAVAILABLE");
  expect(browser.location.href).toBe("/");
  expect(fetchMock.mock.calls.length).toBe(0);
});
it("missing runtime config blocks direct Google login", () => {
  expect(() => startLogin("google")).toThrow("AUTH_UNAVAILABLE");
  expect(browser.location.href).toBe("/");
});
