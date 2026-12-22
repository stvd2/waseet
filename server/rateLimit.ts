import type { NextFunction, Request, Response } from "express";
import { sql } from "drizzle-orm";
import { getCatalogDb } from "./catalogDb.js";

function header(req: Request, name: string) {
  const value = req.headers[name];
  return (Array.isArray(value) ? value[0] : value)?.split(",")[0]?.trim();
}

/**
 * Trust Vercel's platform-managed header or an explicitly configured proxy.
 * Do not use req.ip as a fallback: Express' global trust-proxy setting can make
 * it depend on caller-supplied forwarding headers. Use the socket peer instead.
 */
export function clientIp(req: Request): string {
  if (process.env.VERCEL) {
    const vercel = header(req, "x-vercel-forwarded-for");
    if (vercel) return vercel;
    return req.socket.remoteAddress || "unknown";
  }
  if (process.env.TRUST_PROXY === "1") {
    const forwarded = header(req, "x-forwarded-for");
    if (forwarded) return forwarded;
  }
  return req.socket.remoteAddress || "unknown";
}

type Options = { name: string; limit: number; windowSeconds: number; message: string };

async function hit(bucket: string, limit: number, windowSeconds: number) {
  const rows = await getCatalogDb().execute(
    sql`select public.rate_limit_hit(${bucket}, ${limit}, ${windowSeconds}) as allowed`
  );
  return rows[0]?.allowed === true;
}

/** Express middleware: counts every request. Fails closed if the database is unreachable. */
export function rateLimit({ name, limit, windowSeconds, message }: Options) {
  return async (req: Request, res: Response, next: NextFunction) => {
    try {
      if (!(await hit(`${name}:${clientIp(req)}`, limit, windowSeconds))) {
        res.set("Retry-After", String(windowSeconds));
        return res.status(429).json({ error: message });
      }
    } catch {
      return res.status(503).json({ error: "الخدمة غير متاحة مؤقتًا؛ حاولي بعد قليل" });
    }
    next();
  };
}

/** For flows that should count failures only (admin login). */
export async function isBlocked(bucket: string, limit: number, windowSeconds: number) {
  const rows = await getCatalogDb().execute(
    sql`select public.rate_limit_blocked(${bucket}, ${limit}, ${windowSeconds}) as blocked`
  );
  return rows[0]?.blocked === true;
}
export async function recordFailure(bucket: string, limit: number, windowSeconds: number) {
  await hit(bucket, limit, windowSeconds);
}
export async function clearBucket(bucket: string) {
  await getCatalogDb().execute(sql`select public.rate_limit_clear(${bucket})`);
}
