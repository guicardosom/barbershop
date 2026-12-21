// Error logging without personal data (docs/plan.md, "Error logging").
// Booking errors can carry a customer's name, email or phone in their message
// or in the query parameters of a database error, so only these are logged:
// where it happened, the error's type, and a Postgres code if there is one.
// Never the message, the stack, the cause or the input.
import { pgErrorInfo } from "@/db/pg-error";

export function logError(scope: string, error: unknown): void {
  const name = error instanceof Error ? error.name : typeof error;
  const { code } = pgErrorInfo(error);
  console.error(`${scope}: ${name}${code ? ` (Postgres ${code})` : ""}`);
}
