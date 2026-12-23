import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { publicPlatformConfig, publicPlatformScript } from "./_core/publicConfig";
import { nasjRequest } from "../shared/nasj";

const calls = vi.hoisted(() => ({ catalog: vi.fn(), catalogImport: vi.fn(), db: vi.fn(), fetch: vi.fn() }));
vi.mock("./catalogApi.js", () => { calls.catalogImport(); return { default: calls.catalog }; });
vi.mock("./catalogDb.js", () => ({ getCatalogDb: calls.db }));
const generic = {
  MANUS_PROJECT_ID: "generic-project-test-only",
  MANUS_OAUTH_PORTAL_URL: "https://generic-oauth.invalid",
  MANUS_API_URL: "https://generic-api.invalid",
  MANUS_API_BROWSER_KEY: "generic-browser-key-test-only",
  SUPABASE_URL: "https://generic-supabase.invalid",
  SUPABASE_PUBLISHABLE_KEY: "generic-publishable-test-only",
  SUPABASE_SERVICE_ROLE_KEY: "generic-service-role-test-only",
  SERVICE_ROLE: "generic-role-test-only",
  CATALOG_DATABASE_URL: "generic-database-test-only",
  STAGING_SUPABASE_URL: "https://unused-staging.invalid",
  STAGING_SUPABASE_PUBLISHABLE_KEY: "unused-staging-public-test-only",
  STAGING_SUPABASE_SERVICE_ROLE_KEY: "unused-staging-service-test-only",
  STAGING_CATALOG_DATABASE_URL: "unused-staging-database-test-only",
};
beforeEach(() => {
  vi.resetModules();
  calls.catalogImport.mockClear();
  vi.stubEnv("VERCEL_ENV", "preview");
  vi.stubEnv("STAGING_DATA_MODE", "synthetic");
  for (const [name, value] of Object.entries(generic)) vi.stubEnv(name, value);
  calls.fetch.mockReset().mockRejectedValue(new Error("TEST_OUTBOUND_BLOCKED"));
  calls.db.mockReset().mockImplementation(() => { throw new Error("TEST_DB_BLOCKED"); });
  calls.catalog.mockReset().mockImplementation((_req, res) => res.status(299).json({ delegated: true }));
  vi.stubGlobal("fetch", calls.fetch);
});
afterEach(() => { vi.unstubAllEnvs(); vi.unstubAllGlobals(); });
function response() {
  const result = { code: 200, body: undefined as any, headers: {} as Record<string, string>,
    get statusCode() { return this.code; },
    set statusCode(code: number) { this.code = code; },
    status(code: number) { this.code = code; return this; },
    setHeader(key: string, value: string) { this.headers[key] = value; return this; },
    json(value: unknown) { this.body = value; return this; },
    end(value: unknown) { this.body = typeof value === "string" && this.headers["Content-Type"]?.startsWith("application/json") ? JSON.parse(value) : value; return this; },
  };
  return result;
}
const entrypoints = [
  ["../api/[...path]", "/api/auth/login"],
  ["../api/admin/[action]", "/api/admin/orders"],
  ["../api/admin/[action]/[id]", "/api/admin/orders/1"],
  ["../api/admin/sample-requests/[id]/design", "/api/admin/sample-requests/1/design"],
  ["../api/design-ai/[action]", "/api/design-ai/generate"],
  ["../api/merchant/[action]", "/api/merchant/order-status?nasjId=1"],
  ["../api/photos/[id]", "/api/photos/1"],
] as const;

describe("Preview public config isolation", () => {
  it("blanks every cloud field despite generic live-shaped settings", () => {
    const env = { ...generic, VERCEL_ENV: "preview", NODE_ENV: "production", STAGING_DATA_MODE: "synthetic" };
    const script = publicPlatformScript(env);
    for (const value of Object.values(generic)) expect(script.includes(value)).toBe(false);
    expect(publicPlatformConfig(env)).toMatchObject({ environment: "preview", dataMode: "synthetic", cloudEnabled: false, projectId: "", oauthPortalUrl: "", apiUrl: "", apiBrowserKey: "", supabaseUrl: "", supabasePublishableKey: "" });
  });
  it("does not even read generic config in Preview", () => {
    const env = new Proxy({ VERCEL_ENV: "preview", STAGING_DATA_MODE: "synthetic" }, { get(target, name) {
      if (name in generic) throw new Error("GENERIC_CONFIG_WAS_READ");
      return Reflect.get(target, name);
    } });
    expect(() => publicPlatformConfig(env)).not.toThrow();
  });
  it("fails closed for an unsupported Preview data mode", () => {
    expect(() => publicPlatformConfig({ ...generic, VERCEL_ENV: "preview", STAGING_DATA_MODE: "database" })).toThrow("STAGING_DATA_MODE_UNSUPPORTED");
  });
  it("keeps the nonpreview whitelist and exposes only explicit public Supabase settings", () => {
    const config = publicPlatformConfig({ ...generic, VERCEL_ENV: "production", NODE_ENV: "production" });
    expect(config).toMatchObject({ projectId: generic.MANUS_PROJECT_ID, environment: "production", supabaseUrl: generic.SUPABASE_URL, supabasePublishableKey: generic.SUPABASE_PUBLISHABLE_KEY, cloudEnabled: true });
    const serialized = JSON.stringify(config);
    for (const name of ["SERVICE_ROLE", "SUPABASE_SERVICE_ROLE_KEY", "STAGING_SUPABASE_SERVICE_ROLE_KEY", "CATALOG_DATABASE_URL"]) expect(serialized.includes(generic[name as keyof typeof generic])).toBe(false);
  });
});

describe("nasj call-time fail-closed configuration", () => {
  it("does not fetch when the browser config is missing", async () => {
    vi.stubGlobal("window", {});
    await expect(nasjRequest("/rest/v1/test")).rejects.toThrow(/NASJ_(UNAVAILABLE|CONFIG)/);
    expect(calls.fetch.mock.calls.length).toBe(0);
  });
  it("does not fetch for Preview even if cloud fields are accidentally present", async () => {
    vi.stubGlobal("window", { __MANUS_CONFIG__: { environment: "preview", dataMode: "synthetic", cloudEnabled: true, supabaseUrl: "https://staging-fixture.invalid", supabasePublishableKey: "fake-publishable-test-only" } });
    await expect(nasjRequest("/auth/v1/signup", undefined, {})).rejects.toThrow(/NASJ_(UNAVAILABLE|CONFIG)/);
    expect(calls.fetch.mock.calls.length).toBe(0);
  });
  it("uses newly supplied public config at call time, never an import-time fallback", async () => {
    const browser: any = {};
    vi.stubGlobal("window", browser);
    browser.__MANUS_CONFIG__ = { environment: "production", dataMode: "cloud", cloudEnabled: true, supabaseUrl: "https://staging-fixture.invalid", supabasePublishableKey: "fake-publishable-test-only" };
    calls.fetch.mockResolvedValue(new Response("[]"));
    await nasjRequest("/rest/v1/test");
    // Compare booleans: baseline failures must never print the previous endpoint/key.
    expect(calls.fetch.mock.calls[0][0] === "https://staging-fixture.invalid/rest/v1/test").toBe(true);
    expect(calls.fetch.mock.calls[0][1].headers.apikey === "fake-publishable-test-only").toBe(true);
    delete browser.__MANUS_CONFIG__;
    calls.fetch.mockClear();
    await expect(nasjRequest("/rest/v1/test")).rejects.toThrow(/NASJ_(UNAVAILABLE|CONFIG)/);
    expect(calls.fetch.mock.calls.length).toBe(0);
  });
});

describe("real Vercel entrypoint isolation", () => {
  it.each(entrypoints)("%s blocks Preview operations before importing the real API", async (path, url) => {
    const handler = (await import(path)).default;
    const res = response();
    await handler({ method: "POST", url }, res);
    expect(res.code).toBe(503);
    expect(calls.catalog.mock.calls.length).toBe(0);
    expect(calls.catalogImport.mock.calls.length).toBe(0);
    expect(calls.db.mock.calls.length).toBe(0);
    expect(calls.fetch.mock.calls.length).toBe(0);
  });
  it.each(["/api/storefront", "/storefront"])("%s serves synthetic fixtures without delegation", async url => {
    const handler = (await import("../api/[...path]")).default;
    const res = response();
    await handler({ method: "GET", url }, res);
    expect(res.code).toBe(200);
    expect(res.body).toMatchObject({ environment: "preview", dataMode: "synthetic", synthetic: true });
    expect(res.body.products.length > 0).toBe(true);
    for (const product of res.body.products) {
      expect(product.synthetic).toBe(true);
      expect(product.seller).toContain("اختبار");
      expect(product.rating).toBe(0);
      expect(product.reviewCount).toBe(0);
      for (const image of product.imageUrls) expect(image.startsWith("/")).toBe(true);
    }
    expect(calls.catalog.mock.calls.length).toBe(0);
    expect(calls.catalogImport.mock.calls.length).toBe(0);
    expect(calls.db.mock.calls.length).toBe(0);
    expect(calls.fetch.mock.calls.length).toBe(0);
  });
  it("blocks even storefront for unsupported Preview modes", async () => {
    vi.stubEnv("STAGING_DATA_MODE", "database");
    const handler = (await import("../api/[...path]")).default;
    const res = response();
    await handler({ method: "GET", url: "/api/storefront" }, res);
    expect(res.code).toBe(503);
    expect(calls.catalog.mock.calls.length).toBe(0);
    expect(calls.catalogImport.mock.calls.length).toBe(0);
  });
  it("delegates nonpreview requests unchanged", async () => {
    vi.stubEnv("VERCEL_ENV", "production");
    const handler = (await import("../api/[...path]")).default;
    const res = response();
    const req = { method: "GET", url: "/api/merchant/order-status?nasjId=7" };
    await handler(req, res);
    expect(res.code).toBe(299);
    expect(calls.catalog.mock.calls.length).toBe(1);
    expect(calls.catalog.mock.calls[0][0] === req).toBe(true);
  });
  it("fails closed for unsupported external-services config", async () => {
    vi.stubEnv("STAGING_EXTERNAL_SERVICES", "enabled");
    expect(() => publicPlatformConfig(process.env)).toThrow("STAGING_EXTERNAL_SERVICES_UNSUPPORTED");
    const handler = (await import("../api/[...path]")).default;
    const res = response();
    await handler({ method: "GET", url: "/api/storefront" }, res);
    expect(res.code).toBe(503);
    expect(res.body.error).toBe("STAGING_EXTERNAL_SERVICES_UNSUPPORTED");
    expect(calls.catalogImport.mock.calls.length).toBe(0);
    expect(calls.fetch.mock.calls.length).toBe(0);
    expect(calls.db.mock.calls.length).toBe(0);
  });
  it.each(["/api/platform/config.js", "/platform/config.js"])("%s exposes only sanitized public config", async url => {
    const handler = (await import("../api/[...path]")).default;
    const res = response();
    await handler({ method: "GET", url }, res);
    expect(res.code).toBe(200);
    const browser: any = {};
    new Function("window", res.body)(browser);
    expect(browser.__MANUS_CONFIG__).toMatchObject({ environment: "preview", dataMode: "synthetic", cloudEnabled: false });
    for (const value of Object.values(generic)) expect(res.body.includes(value)).toBe(false);
    expect(calls.catalogImport.mock.calls.length).toBe(0);
    expect(calls.fetch.mock.calls.length).toBe(0);
  });
  it("status includes only environment metadata and no configuration values", async () => {
    const handler = (await import("../api/[...path]")).default;
    const res = response();
    await handler({ method: "GET", url: "/api/staging/status" }, res);
    expect(res.body).toEqual({ environment: "preview", dataMode: "synthetic", externalServices: "disabled", cloudEnabled: false });
    expect(calls.catalogImport.mock.calls.length).toBe(0);
  });
});
