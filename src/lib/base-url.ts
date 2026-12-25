// The app's own address, for links in emails and for the login cookie.

type Env = Record<string, string | undefined>;

/**
 * APP_URL if set. Otherwise, on Vercel, the production domain in production and
 * the branch's URL in Preview, and localhost on a computer. Never taken from a
 * request's Host header, which the sender of the request controls.
 */
export function baseUrl(env: Env): string | null {
  const explicit = env.APP_URL?.trim();
  if (explicit) return explicit.replace(/\/+$/, "");
  if (!env.VERCEL) return "http://localhost:3000";
  const host =
    env.VERCEL_ENV === "production" ? env.VERCEL_PROJECT_PRODUCTION_URL : env.VERCEL_BRANCH_URL;
  return host?.trim() ? `https://${host.trim()}` : null;
}
