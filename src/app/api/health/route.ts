import { connection } from "next/server";
import { sql } from "drizzle-orm";
import { getDb } from "@/db";
import { buildHealthPayload } from "@/lib/health";

export async function GET() {
  // Cache Components is on: wait for a real request before touching the
  // database, so a health check is never prerendered at build time.
  await connection();

  let databaseUp = false;
  try {
    await getDb().execute(sql`select 1`);
    databaseUp = true;
  } catch {
    // Log only a fixed message: error details could contain connection info.
    console.error("Health check: database query failed");
  }

  return Response.json(buildHealthPayload(databaseUp), {
    status: databaseUp ? 200 : 503,
    headers: { "Cache-Control": "no-store" },
  });
}
