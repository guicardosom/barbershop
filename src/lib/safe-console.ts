// Next.js logs a page that fails to load by itself, past log-error.ts, and a
// database error holds the query and its values (docs/decisions.md, D-105).
// This takes such an error out of whatever console.error is given.
import { pgErrorCode } from "../db/pg-error";

const QUERY_FAILED = "Failed query:";

/** Drizzle's error, or one that wraps it. Read by shape: a build renames the class. */
function holdsQuery(value: unknown): boolean {
  let current = value;
  for (let depth = 0; depth < 5 && typeof current === "object" && current !== null; depth++) {
    const { query, params, message, cause } = current as Record<string, unknown>;
    if (typeof query === "string" && Array.isArray(params)) return true;
    if (typeof message === "string" && message.includes(QUERY_FAILED)) return true;
    current = cause;
  }
  return false;
}

/** The same value, or for a failed query its Postgres code and Next's error id. */
export function withoutQuery(value: unknown): unknown {
  if (typeof value === "string") {
    return value.includes(QUERY_FAILED) ? "Database query failed" : value;
  }
  if (!holdsQuery(value)) return value;
  const code = pgErrorCode(value);
  const { digest } = value as { digest?: unknown };
  return [
    "Database query failed",
    code ? `(Postgres ${code})` : "",
    typeof digest === "string" ? `digest ${digest}` : "",
  ]
    .filter(Boolean)
    .join(" ");
}
