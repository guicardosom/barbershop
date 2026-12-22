// Sends one email through Resend's HTTP API
// (https://resend.com/docs/api-reference/emails/send-email). Nothing here logs,
// and no outcome carries Resend's message, which can quote an address.
import type { EmailContent } from "./render";

const SEND_URL = "https://api.resend.com/emails";
const TIMEOUT_MS = 10_000;

export type SendOutcome =
  | { kind: "sent" }
  /** Worth trying again later. */
  | { kind: "retry"; code: string }
  /** The daily or monthly limit is used up: stop sending for now. */
  | { kind: "quota"; code: string }
  /** This email will never be accepted as it is. */
  | { kind: "failed"; code: string };

export type OutgoingEmail = EmailContent & {
  to: string;
  /** Resend sends once per key for 24 hours, so a retry cannot double-send. */
  idempotencyKey: string;
};

export type Send = (email: OutgoingEmail) => Promise<SendOutcome>;

export function resendSender(config: {
  apiKey: string;
  from: string;
  fetch?: typeof fetch;
}): Send {
  return async (email) => {
    const doFetch = config.fetch ?? fetch;
    let response: Response;
    try {
      response = await doFetch(SEND_URL, {
        method: "POST",
        headers: {
          Authorization: `Bearer ${config.apiKey}`,
          "Content-Type": "application/json",
          "Idempotency-Key": email.idempotencyKey,
        },
        body: JSON.stringify({
          from: config.from,
          to: [email.to],
          subject: email.subject,
          html: email.html,
          text: email.text,
        }),
        signal: AbortSignal.timeout(TIMEOUT_MS),
        cache: "no-store",
      });
    } catch {
      return { kind: "retry", code: "network" };
    }
    if (response.ok) return { kind: "sent" };

    const name = await errorName(response);
    const code = `${response.status} ${name}`;
    if (name === "daily_quota_exceeded" || name === "monthly_quota_exceeded") {
      return { kind: "quota", code };
    }
    // 401 is a wrong or missing API key: fixing the setting fixes every email,
    // so none is given up on for it.
    if (
      response.status === 401 ||
      response.status === 429 ||
      response.status >= 500 ||
      name === "concurrent_idempotent_requests" ||
      name === "resource_locked"
    ) {
      return { kind: "retry", code };
    }
    return { kind: "failed", code };
  };
}

/** Resend's short error name, or "unknown". Never the message. */
async function errorName(response: Response): Promise<string> {
  try {
    const body: unknown = await response.json();
    const name = (body as { name?: unknown } | null)?.name;
    return typeof name === "string" && /^[a-z_]{1,64}$/.test(name) ? name : "unknown";
  } catch {
    return "unknown";
  }
}
