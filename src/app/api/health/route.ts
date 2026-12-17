import { sql } from "drizzle-orm";
import { getDb } from "@/db";
import { buildHealthPayload } from "@/lib/health";

// Always run at request time: a health check must never be prerendered.
export const dynamic = "force-dynamic";

export async function GET() {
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
