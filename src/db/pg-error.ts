// Reads Postgres error details, also when Drizzle wraps the driver's error
// in `cause`. Returns only the SQLSTATE code and constraint name, never the
// message or detail, which can hold row values (personal data).

export const PG = {
  UNIQUE_VIOLATION: "23505",
  EXCLUSION_VIOLATION: "23P01",
  CHECK_VIOLATION: "23514",
  DEADLOCK_DETECTED: "40P01",
} as const;

export function pgErrorInfo(error: unknown): { code?: string; constraint?: string } {
  let current: unknown = error;
  for (let depth = 0; depth < 5 && current; depth++) {
    if (typeof current === "object" && current !== null && "code" in current) {
      const { code, constraint } = current as { code: unknown; constraint?: unknown };
      if (typeof code === "string") {
        return { code, constraint: typeof constraint === "string" ? constraint : undefined };
      }
    }
    current =
      typeof current === "object" && current !== null && "cause" in current
        ? (current as { cause: unknown }).cause
        : undefined;
  }
  return {};
}

/** Postgres error code (SQLSTATE), also when Drizzle wraps the error. */
export function pgErrorCode(error: unknown): string | undefined {
  return pgErrorInfo(error).code;
}
