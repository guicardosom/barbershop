// Only the scheduler may run the daily job. Vercel Cron sends
// "Authorization: Bearer <CRON_SECRET>". With no secret set, or a short one,
// every call is refused.
import { createHash, timingSafeEqual } from "node:crypto";

const MIN_LENGTH = 32;
const digest = (value: string) => createHash("sha256").update(value).digest();

export function isScheduler(
  authorization: string | null,
  env: Record<string, string | undefined> = process.env,
): boolean {
  const secret = env.CRON_SECRET?.trim();
  if (!secret || secret.length < MIN_LENGTH || !authorization) return false;
  // Hashed first, so both sides are the same length whatever was sent.
  return timingSafeEqual(digest(authorization), digest(`Bearer ${secret}`));
}
