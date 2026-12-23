import { afterEach, beforeEach, expect, it, vi } from "vitest";
import { publicPlatformScript } from "./_core/publicConfig";
beforeEach(() => {
  vi.resetModules();
  vi.stubEnv("VERCEL_ENV", "preview");
  vi.stubEnv("NODE_ENV", "production");
  vi.stubEnv("STAGING_DATA_MODE", "synthetic");
  vi.stubEnv("STAGING_EXTERNAL_SERVICES", "disabled");
  vi.stubEnv("MANUS_API_URL", "https://generic-service.invalid");
  vi.stubEnv("SUPABASE_URL", "https://generic-supabase.invalid");
  vi.stubEnv("SUPABASE_PUBLISHABLE_KEY", "fake-generic-key-test-only");
  vi.stubEnv("VITE_TURNSTILE_SITE_KEY", "fake-inherited-key-test-only");
  vi.stubGlobal("fetch", vi.fn().mockRejectedValue(new Error("TEST_OUTBOUND_BLOCKED")));
});
afterEach(() => { vi.unstubAllEnvs(); vi.unstubAllGlobals(); });
async function config(): Promise<any> { return (await import("../vite.config")).default; }
it("Preview config disables root env loading and inherited VITE public values", async () => {
  const result = await config();
  expect(result.envDir).toBe(false);
  expect(result.envPrefix).toEqual([]);
  expect(result.plugins.some((plugin: any) => plugin.name === "synthetic-preview-isolation")).toBe(true);
  expect(result.plugins.some((plugin: any) => plugin.name === "manus-debug-collector")).toBe(false);
  expect(vi.mocked(fetch).mock.calls.length).toBe(0);
});
it("Preview generated public config uses the same sanitized server whitelist", async () => {
  const result = await config();
  const plugin = result.plugins.find((entry: any) => entry.name === "manus-public-platform-config");
  const emitFile = vi.fn();
  plugin.generateBundle.call({ emitFile });
  expect(emitFile.mock.calls[0][0]).toEqual({ type: "asset", fileName: "api/platform/config.js", source: publicPlatformScript() });
  const source = emitFile.mock.calls[0][0].source;
  expect(source.includes("generic-service")).toBe(false);
  expect(source.includes("generic-supabase")).toBe(false);
  expect(source.includes("fake-inherited-key-test-only")).toBe(false);
});
it("Preview metadata removes production canonical and external fonts and adds same-origin CSP", async () => {
  const result = await config();
  const plugin = result.plugins.find((entry: any) => entry.name === "synthetic-preview-isolation");
  const html = plugin.transformIndexHtml('<head><link rel="canonical" href="https://production-seo.invalid/" /><meta property="og:url" content="https://production-seo.invalid/" /><link href="https://external-fonts.invalid/font" rel="stylesheet" /></head>');
  expect(html.includes("production-seo.invalid")).toBe(false);
  expect(html.includes("external-fonts.invalid")).toBe(false);
  expect(html).toContain('rel="canonical" href="/"');
  expect(html).toContain('property="og:url" content="/"');
  expect(html).toContain("connect-src 'self'");
  expect(html).toContain("noindex,nofollow");
  expect(vi.mocked(fetch).mock.calls.length).toBe(0);
});
it.each([["STAGING_DATA_MODE", "database", "STAGING_DATA_MODE_UNSUPPORTED"], ["STAGING_EXTERNAL_SERVICES", "enabled", "STAGING_EXTERNAL_SERVICES_UNSUPPORTED"]])("Preview build fails closed for %s", async (name, value, error) => {
  vi.stubEnv(name, value);
  await expect(config()).rejects.toThrow(error);
  expect(vi.mocked(fetch).mock.calls.length).toBe(0);
});
it("nonpreview build retains existing env directory and debug plugin settings", async () => {
  vi.stubEnv("VERCEL_ENV", "production");
  const result = await config();
  expect(result.envDir).toBe(import.meta.dirname.replace(/\/server$/, ""));
  expect(result.plugins.some((plugin: any) => plugin.name === "manus-debug-collector")).toBe(true);
  expect(result.plugins.some((plugin: any) => plugin.name === "synthetic-preview-isolation")).toBe(false);
  expect(result.envPrefix).toBeUndefined();
});
