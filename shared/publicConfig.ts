export type PublicPlatformConfig = {
  environment: string;
  dataMode: "synthetic" | "cloud" | "offline";
  cloudEnabled: boolean;
  externalServices: "disabled" | "configured";
  projectId: string;
  oauthPortalUrl: string;
  apiUrl: string;
  apiBrowserKey: string;
  supabaseUrl: string;
  supabasePublishableKey: string;
};

/** Resolve at call time: no browser process.env, cached credentials, or defaults. */
export function publicCloudConfig(): { url: string; publishableKey: string } | null {
  const config = typeof window === "undefined" ? undefined : window.__MANUS_CONFIG__;
  if (!config || config.environment === "preview" || config.dataMode !== "cloud" || config.cloudEnabled !== true) return null;
  if (!config.supabaseUrl || !config.supabasePublishableKey) return null;
  try {
    const url = new URL(config.supabaseUrl);
    if (url.protocol !== "https:" || url.username || url.password || url.search || url.hash || !["", "/"].includes(url.pathname)) return null;
    return { url: url.origin, publishableKey: config.supabasePublishableKey };
  } catch {
    return null;
  }
}
