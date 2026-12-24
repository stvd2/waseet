import type { Request, Response } from "express";
import { sql } from "drizzle-orm";
import { getCatalogDb } from "../../server/catalogDb.js";
import { sdk } from "../../server/_core/sdk.js";

/** Cron-only maintenance: release expired checkout reservations. */
export default async function handler(req: Request, res: Response) {
  if (req.method !== "POST") return res.status(405).json({ error: "method_not_allowed" });
  try {
    const actor = await sdk.authenticateRequest(req);
    if (!actor.isCron) return res.status(403).json({ error: "cron_required" });
    const rows = await getCatalogDb().execute(sql`select public.nasj_expire_checkout_reservations() as expired`);
    return res.status(200).json({ expired: Number((rows as unknown as Array<{ expired: number }>)[0]?.expired ?? 0) });
  } catch (error) {
    console.error("NASJ maintenance failed:", error instanceof Error ? error.message : error);
    return res.status(503).json({ error: "maintenance_unavailable" });
  }
}
