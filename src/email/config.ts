// Email settings from the environment. Without them nothing is sent and queued
// emails wait, so a missing setting never loses a booking.

import { baseUrl } from "../lib/base-url";

export type EmailConfig = {
  apiKey: string;
  from: string;
  /** Where links in emails point, with no trailing slash. */
  baseUrl: string;
};

type Env = Record<string, string | undefined>;

export function emailConfig(env: Env = process.env): EmailConfig | null {
  const apiKey = env.RESEND_API_KEY?.trim();
  const from = env.EMAIL_FROM?.trim();
  const url = baseUrl(env);
  return apiKey && from && url ? { apiKey, from, baseUrl: url } : null;
}
