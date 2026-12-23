import { describe, expect, it, vi } from "vitest";
import { resendSender } from "./resend";

const email = {
  to: "sam@example.com",
  subject: "Booking confirmed",
  html: "<p>Hi</p>",
  text: "Hi",
  idempotencyKey: "email/1",
};

function sender(respond: () => Promise<Response>) {
  const fetch = vi.fn(respond);
  return { fetch, send: resendSender({ apiKey: "key", from: "shop@example.com", fetch }) };
}

describe("resendSender", () => {
  it("posts the email with its idempotency key", async () => {
    const { fetch, send } = sender(async () => Response.json({ id: "x" }));
    expect(await send(email)).toEqual({ kind: "sent" });
    const [url, init] = fetch.mock.calls[0] as unknown as [string, RequestInit];
    expect(url).toBe("https://api.resend.com/emails");
    expect(init.headers).toMatchObject({
      Authorization: "Bearer key",
      "Idempotency-Key": "email/1",
    });
    expect(JSON.parse(init.body as string)).toMatchObject({ to: ["sam@example.com"] });
  });

  it.each([
    [401, "validation_error", "blocked"],
    [403, "invalid_api_key", "blocked"],
    [403, "validation_error", "failed"],
    [422, "missing_required_field", "failed"],
    [409, "concurrent_idempotent_requests", "retry"],
    [409, "invalid_idempotent_request", "failed"],
    [429, "rate_limit_exceeded", "retry"],
    [429, "daily_quota_exceeded", "blocked"],
    [429, "monthly_quota_exceeded", "blocked"],
    [500, "application_error", "retry"],
  ])("reads %i %s as %s", async (status, name, kind) => {
    const { send } = sender(async () =>
      Response.json({ name, message: "sam@example.com is wrong" }, { status }),
    );
    // The message is never kept: it can hold the address.
    expect(await send(email)).toEqual({ kind, code: `${status} ${name}` });
  });

  it("retries when Resend cannot be reached", async () => {
    const { send } = sender(async () => {
      throw new TypeError("fetch failed");
    });
    expect(await send(email)).toEqual({ kind: "retry", code: "network" });
  });
});
