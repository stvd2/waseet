import { defineConfig } from "drizzle-kit";

const connectionString = process.env.CATALOG_DATABASE_URL;
if (!connectionString) throw new Error("CATALOG_DATABASE_URL is required for catalog migrations");

export default defineConfig({
  schema: "./drizzle/catalog-schema.ts",
  out: "./drizzle/catalog-migrations",
  dialect: "postgresql",
  dbCredentials: { url: connectionString },
});
