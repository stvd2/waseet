// Cloudflare Turnstile token for Supabase anonymous sign-ins.
// Without VITE_TURNSTILE_SITE_KEY nothing is shown and no token is sent, so local
// development and tests are unaffected. In production, set the key first, deploy,
// and only then enable "Captcha protection" in Supabase Auth > Attack Protection.

import { publicCloudConfig } from "@shared/publicConfig";

type TurnstileApi = {
  render(
    host: HTMLElement,
    options: {
      sitekey: string;
      appearance?: "always" | "execute" | "interaction-only";
      callback: (token: string) => void;
      "error-callback": () => void;
      "expired-callback": () => void;
      "timeout-callback": () => void;
    }
  ): string;
  remove(widgetId: string): void;
};
declare global {
  interface Window {
    turnstile?: TurnstileApi;
  }
}

const scriptUrl = "https://challenges.cloudflare.com/turnstile/v0/api.js?render=explicit";
let script: Promise<void> | undefined;

function loadScript() {
  if (window.turnstile) return Promise.resolve();
  script ??= new Promise<void>((resolve, reject) => {
    const element = document.createElement("script");
    element.src = scriptUrl;
    element.async = true;
    element.onload = () => resolve();
    element.onerror = () => {
      script = undefined;
      reject(new Error("CAPTCHA_LOAD"));
    };
    document.head.appendChild(element);
  });
  return script;
}

/** Returns a single-use token, or undefined when CAPTCHA is not configured. */
export async function captchaToken(): Promise<string | undefined> {
  if (!publicCloudConfig()) return undefined;
  const siteKey = (import.meta as { env?: Record<string, string | undefined> }).env
    ?.VITE_TURNSTILE_SITE_KEY;
  if (!siteKey) return undefined;
  await loadScript();
  const turnstile = window.turnstile;
  if (!turnstile) throw new Error("CAPTCHA_LOAD");
  return new Promise<string>((resolve, reject) => {
    const host = document.createElement("div");
    host.style.cssText =
      "position:fixed;inset-inline-end:16px;bottom:16px;z-index:2147483647";
    document.body.appendChild(host);
    let widgetId = "";
    const finish = (done: () => void) => {
      try {
        turnstile.remove(widgetId);
      } catch {
        /* already gone */
      }
      host.remove();
      done();
    };
    widgetId = turnstile.render(host, {
      sitekey: siteKey,
      appearance: "interaction-only",
      callback: token => finish(() => resolve(token)),
      "error-callback": () => finish(() => reject(new Error("CAPTCHA_FAILED"))),
      "expired-callback": () => finish(() => reject(new Error("CAPTCHA_EXPIRED"))),
      "timeout-callback": () => finish(() => reject(new Error("CAPTCHA_TIMEOUT"))),
    });
  });
}
