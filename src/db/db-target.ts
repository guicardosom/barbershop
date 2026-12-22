// Describes which database a connection string points at, without ever
// returning the user, password, database name or query string.
// Used by check-db-target.ts (`pnpm db:target`, and `pnpm db:target --app` for
// DATABASE_URL, which the seed uses).

export type DbTarget = { host: string; pooled: boolean };

// Errors never include the value: it can hold a password.
export function describeDbTarget(
  value: string | undefined,
  name = "DATABASE_URL_UNPOOLED",
): DbTarget {
  if (!value) {
    throw new Error(`${name} is not set`);
  }

  let url: URL;
  try {
    url = new URL(value);
  } catch {
    throw new Error(`${name} is not a valid URL`);
  }

  // Without a user name, a mistyped string can parse with part of the
  // credentials as the host, so refuse it instead of printing that.
  if (
    (url.protocol !== "postgres:" && url.protocol !== "postgresql:") ||
    !url.username ||
    !url.hostname
  ) {
    throw new Error(`${name} is not a postgresql://user:password@host URL`);
  }

  // These query parameters can send the connection to another host.
  if (["host", "hostaddr", "service"].some((k) => url.searchParams.has(k))) {
    throw new Error(`${name} overrides the host in its query string`);
  }

  // The driver decodes "%xx" in the host before connecting, so an encoded
  // host would be classified differently from the one actually used.
  if (url.hostname.includes("%")) {
    throw new Error(`${name} has a percent-encoded host`);
  }

  const host = url.hostname.toLowerCase();
  // Neon marks pooled endpoints with "-pooler" on the first host label.
  return { host, pooled: host.split(".")[0].endsWith("-pooler") };
}
