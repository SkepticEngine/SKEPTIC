/**
 * Database client (server only). Uses DATABASE_URL, Supabase's transaction pooler
 * (port 6543): fine for short serverless requests, but it does not support prepared
 * statements, hence `prepare: false`. Migrations use DIRECT_URL (see drizzle.config.ts).
 *
 * `db()` is lazy so modules can import it without a database being configured
 * (`hasDatabase()` says whether one is).
 */
import { drizzle, type PostgresJsDatabase } from "drizzle-orm/postgres-js";
import postgres from "postgres";
import * as schema from "./schema";

type Db = PostgresJsDatabase<typeof schema>;

// One pool per module instance; after a dev hot reload the old pool closes its idle
// connections after `idle_timeout`.
let instance: Db | undefined;

export function hasDatabase(): boolean {
  return !!process.env.DATABASE_URL;
}

export function db(): Db {
  if (instance) return instance;
  const url = process.env.DATABASE_URL;
  if (!url) throw new Error("DATABASE_URL is not set");
  // max_pipeline: 1 — postgres-js normally pipelines queries onto a busy connection once
  // all `max` are in use, and the transaction pooler (Supavisor) never answers pipelined
  // queries: with 6+ queries in flight they hung until the statement timeout. One query
  // per connection at a time; the rest wait in postgres-js's queue.
  const client = postgres(url, { prepare: false, max: 5, max_pipeline: 1, idle_timeout: 20, connect_timeout: 15 });
  instance = drizzle({ client, schema });
  return instance;
}

export { schema };
