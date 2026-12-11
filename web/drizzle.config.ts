import { defineConfig } from "drizzle-kit";

// drizzle-kit does not read .env.local on its own
process.loadEnvFile?.(".env.local");

/** Migrations run over DIRECT_URL (session pooler, port 5432), which supports DDL. */
export default defineConfig({
  dialect: "postgresql",
  schema: "./src/lib/db/schema.ts",
  out: "./drizzle",
  dbCredentials: { url: process.env.DIRECT_URL ?? "" },
  strict: true,
  verbose: true,
});
