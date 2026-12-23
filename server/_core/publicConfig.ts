import type { PublicPlatformConfig } from "../../shared/publicConfig";

/** Only synthetic Preview data is implemented. Unknown modes must never delegate. */
export function assertPreviewDataMode(env: NodeJS.ProcessEnv = process.env): void {
  if (env.VERCEL_ENV === "preview" && (env.STAGING_DATA_MODE ?? "synthetic") !== "synthetic") {
    throw new Error("STAGING_DATA_MODE_UNSUPPORTED");
  }
  if (env.VERCEL_ENV === "preview" && (env.STAGING_EXTERNAL_SERVICES ?? "disabled") !== "disabled") {
    throw new Error("STAGING_EXTERNAL_SERVICES_UNSUPPORTED");
  }
}

// Only these public values may reach the browser. Never serialize process.env.
export function publicPlatformConfig(env: NodeJS.ProcessEnv = process.env): PublicPlatformConfig {
  if (env.VERCEL_ENV === "preview") {
    assertPreviewDataMode(env);
    // Return before accessing any generic MANUS / Supabase / database settings.
    return {
      environment: "preview", dataMode: "synthetic", cloudEnabled: false, externalServices: "disabled",
      projectId: "", oauthPortalUrl: "", apiUrl: "", apiBrowserKey: "",
      supabaseUrl: "", supabasePublishableKey: "",
    };
  }
  const supabaseUrl = env.SUPABASE_URL ?? "";
  const supabasePublishableKey = env.SUPABASE_PUBLISHABLE_KEY ?? "";
  const cloudEnabled = Boolean(supabaseUrl && supabasePublishableKey);
  return {
    environment: env.VERCEL_ENV ?? "local",
    dataMode: cloudEnabled ? "cloud" : "offline",
    cloudEnabled,
    externalServices: "configured",
    projectId: env.MANUS_PROJECT_ID ?? "",
    oauthPortalUrl: env.MANUS_OAUTH_PORTAL_URL ?? "",
    apiUrl: env.MANUS_API_URL ?? "",
    apiBrowserKey: env.MANUS_API_BROWSER_KEY ?? "",
    supabaseUrl,
    supabasePublishableKey,
  };
}

export function publicPlatformScript(env: NodeJS.ProcessEnv = process.env): string {
  const json = JSON.stringify(publicPlatformConfig(env)).replaceAll("<", "\\u003c");
  return `window.__MANUS_CONFIG__=${json};`;
}
