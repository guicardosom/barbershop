import { DrizzleQueryError } from "drizzle-orm/errors";
import { describe, expect, it } from "vitest";
import { withoutQuery } from "./safe-console";

const failed = () =>
  new DrizzleQueryError(
    'select * from "customers" where "email" = $1',
    ["alex@example.com"],
    Object.assign(new Error("detail with alex@example.com"), { code: "42P01" }),
  );

describe("withoutQuery", () => {
  it("keeps only the Postgres code and the error id of a failed query", () => {
    const error = Object.assign(failed(), { digest: "123" });
    expect(withoutQuery(error)).toBe("Database query failed (Postgres 42P01) digest 123");
  });

  it("finds a failed query wrapped in another error, or written out as text", () => {
    expect(withoutQuery(new Error("page failed", { cause: failed() }))).toBe(
      "Database query failed (Postgres 42P01)",
    );
    expect(withoutQuery(String(failed()))).toBe("Database query failed");
  });

  it("leaves everything else as it is", () => {
    for (const value of ["GET /api/slots: Error", new Error("boom"), { code: "X" }, null, 4]) {
      expect(withoutQuery(value)).toBe(value);
    }
  });
});
