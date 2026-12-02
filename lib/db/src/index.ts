import { drizzle } from "drizzle-orm/node-postgres";
import type { Pool as PgPool } from "pg";
import pg from "pg";
import * as schema from "./schema";

const { Pool } = pg;

let _pool: PgPool | null = null;
let _db: ReturnType<typeof drizzle> | null = null;

/**
 * Get (or create) the shared Postgres connection pool.
 * Lazily initializes so the module can be imported without a live database.
 * DATABASE_URL is validated on first use rather than at import time.
 */
export function getPool(): PgPool {
  if (_pool) return _pool;
  const url = process.env.DATABASE_URL;
  if (!url) {
    throw new Error(
      "DATABASE_URL must be set. Did you forget to provision a database?",
    );
  }
  _pool = new Pool({ connectionString: url });
  return _pool;
}

/**
 * Get (or create) the Drizzle DB client bound to the shared pool and schema.
 */
export function getDb() {
  if (_db) return _db;
  _db = drizzle(getPool(), { schema });
  return _db;
}

// Backward-compatible named exports (eager). These will throw at first access
// if DATABASE_URL is unset, matching prior behavior but only on use.
export const pool = new Proxy(
  {},
  {
    get() {
      return getPool();
    },
  },
) as unknown as PgPool;

export const db = new Proxy(
  {},
  {
    get() {
      return getDb();
    },
  },
) as unknown as ReturnType<typeof drizzle>;

export * from "./schema";
