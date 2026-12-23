import { publicCloudConfig } from "./publicConfig";

export class NasjError extends Error {
  constructor(
    public status: number,
    code: string
  ) {
    super(code);
  }
}
export async function nasjRequest(
  path: string,
  token?: string,
  body?: unknown,
  method = body === undefined ? "GET" : "POST",
  prefer?: string
) {
  const config = publicCloudConfig();
  if (!config) throw new NasjError(503, "NASJ_UNAVAILABLE");
  if (!path.startsWith("/") || path.startsWith("//")) throw new NasjError(503, "NASJ_CONFIG");
  const response = await fetch(config.url + path, {
    method,
    cache: "no-store",
    redirect: "error",
    credentials: "omit",
    headers: {
      apikey: config.publishableKey,
      ...(token ? { Authorization: "Bearer " + token } : {}),
      ...(body !== undefined ? { "Content-Type": "application/json" } : {}),
      ...(prefer ? { Prefer: prefer } : {}),
    },
    body: body === undefined ? undefined : JSON.stringify(body),
    signal: AbortSignal.timeout(path.includes("submit_sample") ? 90000 : 12000),
  });
  if (!response.ok) {
    const reason = await response.json().catch(() => null);
    const known = ["PRICE_CHANGED", "INVALID_ATTACHMENT", "SAMPLE_LIMIT", "OUT_OF_STOCK", "INVALID_VARIANT", "INVALID_ITEM", "INVALID_CART", "AUTH_REQUIRED"];
    throw new NasjError(
      response.status,
      known.includes(reason?.message) ? reason.message : "NASJ_UNAVAILABLE"
    );
  }
  const text = await response.text();
  return text ? JSON.parse(text) : null;
}
export async function submitSample(
  token: string,
  reference: string,
  details: unknown,
  files: unknown
) {
  const result = await nasjRequest("/rest/v1/rpc/nasj_submit_sample", token, {
    p_reference: reference,
    p_details: details,
    p_files: files,
  });
  if (result !== reference) throw new Error("SAMPLE_NOT_SAVED");
  return { reference: "NASJ-" + reference.toUpperCase() };
}
