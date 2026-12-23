// Email settings from the environment. Without them nothing is sent and queued
// emails wait, so a missing setting never loses a booking.

export type EmailConfig = {
  apiKey: string;
  from: string;
  /** Where links in emails point, with no trailing slash. */
  baseUrl: string;
};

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

export function emailConfig(env: Env = process.env): EmailConfig | null {
  const apiKey = env.RESEND_API_KEY?.trim();
  const from = env.EMAIL_FROM?.trim();
  const url = baseUrl(env);
  return apiKey && from && url ? { apiKey, from, baseUrl: url } : null;
}
