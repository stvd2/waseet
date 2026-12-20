import postgres from "postgres";
import { drizzle } from "drizzle-orm/postgres-js";
import * as schema from "../drizzle/catalog-schema.js";

let client: ReturnType<typeof postgres> | null = null;
let db: ReturnType<typeof drizzle<typeof schema>> | null = null;

export function getCatalogDb() {
  const url = process.env.CATALOG_DATABASE_URL;
  if (!url) throw new Error("CATALOG_DATABASE_URL is not configured");
  if (!client) {
    client = postgres(url, {
      max: 1,
      idle_timeout: 20,
      connect_timeout: 10,
      prepare: false,
      ssl: "require",
    });
    db = drizzle(client, { schema });
  }
  return db!;
}
