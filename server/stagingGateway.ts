import type { IncomingMessage, ServerResponse } from "node:http";
import { assertPreviewDataMode, publicPlatformScript } from "./_core/publicConfig.js";
import { stagingStorefront } from "../shared/stagingFixtures.js";

function json(res: ServerResponse, status: number, body: unknown) {
  res.statusCode = status;
  res.setHeader("Content-Type", "application/json; charset=utf-8");
  res.setHeader("Cache-Control", "no-store");
  res.setHeader("X-Robots-Tag", "noindex, nofollow");
  res.end(JSON.stringify(body));
}

/** Never import the real application, DB, auth, or notification modules in Preview. */
export default async function stagingGateway(req: IncomingMessage, res: ServerResponse) {
  if (process.env.VERCEL_ENV !== "preview") {
    const { default: api } = await import("./catalogApi.js");
    return api(req, res);
  }
  try {
    assertPreviewDataMode();
  } catch (error) {
    const code = error instanceof Error && error.message === "STAGING_EXTERNAL_SERVICES_UNSUPPORTED"
      ? "STAGING_EXTERNAL_SERVICES_UNSUPPORTED" : "STAGING_DATA_MODE_UNSUPPORTED";
    return json(res, 503, { error: code, environment: "preview", cloudEnabled: false });
  }
  // Support both /api-prefixed and Vercel's stripped catch-all paths, without
  // changing the request or its query string on the nonpreview delegation path.
  const pathname = (req.url ?? "").split("?")[0].replace(/^\/api(?=\/)/, "");
  if (req.method === "GET" && pathname === "/storefront") {
    return json(res, 200, stagingStorefront);
  }
  if (req.method === "GET" && pathname === "/platform/config.js") {
    res.statusCode = 200;
    res.setHeader("Content-Type", "application/javascript; charset=utf-8");
    res.setHeader("Cache-Control", "no-store");
    res.setHeader("X-Robots-Tag", "noindex, nofollow");
    return res.end(publicPlatformScript());
  }
  if (req.method === "GET" && pathname === "/staging/status") {
    return json(res, 200, { environment: "preview", dataMode: "synthetic", externalServices: "disabled", cloudEnabled: false });
  }
  return json(res, 503, { error: "STAGING_OPERATION_DISABLED", environment: "preview", dataMode: "synthetic", cloudEnabled: false });
}
