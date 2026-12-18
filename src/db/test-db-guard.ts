// Safety guard for database tests. Tests wipe data, so they may only run
// against a throwaway local Postgres (Docker on a computer, or the service
// container in CI, which is mapped to localhost).
//
// It is an allowlist: any host that is not listed is refused, which covers
// every Neon host, including ones that do not exist yet.
// It reads only TEST_DATABASE_URL and never DATABASE_URL.

export const ALLOWED_TEST_DB_HOSTS = ["localhost", "127.0.0.1", "::1"] as const;

export class UnsafeTestDatabaseError extends Error {
  constructor(reason: string) {
    super(
      `Refusing to run database tests: ${reason}. ` +
        `TEST_DATABASE_URL must point at a local throwaway Postgres ` +
        `(allowed hosts: ${ALLOWED_TEST_DB_HOSTS.join(", ")}). See docs/testing.md.`,
    );
    this.name = "UnsafeTestDatabaseError";
  }
}

/** Returns the URL if it is safe for tests, otherwise throws. */
export function assertSafeTestDatabaseUrl(value: string | undefined): string {
  if (!value) {
    throw new UnsafeTestDatabaseError("TEST_DATABASE_URL is not set");
  }

  let url: URL;
  try {
    url = new URL(value);
  } catch {
    // Never echo the value: it could be a real connection string.
    throw new UnsafeTestDatabaseError("TEST_DATABASE_URL is not a valid URL");
  }

  if (url.protocol !== "postgres:" && url.protocol !== "postgresql:") {
    throw new UnsafeTestDatabaseError("TEST_DATABASE_URL is not a postgres URL");
  }

  // URL keeps IPv6 hosts in brackets: [::1].
  const host = url.hostname.replace(/^\[(.*)\]$/, "$1").toLowerCase();
  if (!(ALLOWED_TEST_DB_HOSTS as readonly string[]).includes(host)) {
    throw new UnsafeTestDatabaseError(`host "${host}" is not allowed`);
  }

  // libpq query parameters can override the host and send the connection
  // elsewhere, so refuse them outright.
  for (const key of ["host", "hostaddr", "service"]) {
    if (url.searchParams.has(key)) {
      throw new UnsafeTestDatabaseError(`the "${key}" parameter is not allowed`);
    }
  }

  return value;
}
