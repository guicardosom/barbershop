import { drizzle } from "drizzle-orm/node-postgres";
import { Pool } from "pg";
import * as schema from "./schema";

// The app uses the pooled DATABASE_URL (Neon's PgBouncer endpoint).
// Each serverless instance keeps a tiny pool; Neon's pooler does the rest.
const globalForDb = globalThis as unknown as { pgPool?: Pool };

function createPool(): Pool {
  const connectionString = process.env.DATABASE_URL;
  if (!connectionString) {
    throw new Error("DATABASE_URL is not set");
  }
  return new Pool({
    connectionString,
    max: 5,
    connectionTimeoutMillis: 5_000,
  });
}

export function getPool(): Pool {
  // Reuse one pool across hot reloads in development.
  globalForDb.pgPool ??= createPool();
  return globalForDb.pgPool;
}

export function getDb() {
  return drizzle(getPool(), { schema });
}
