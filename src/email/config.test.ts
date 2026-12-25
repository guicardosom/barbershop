import { describe, expect, it } from "vitest";
import { emailConfig } from "./config";

describe("emailConfig", () => {
  it("is null until the key and sender are both set", () => {
    expect(emailConfig({ RESEND_API_KEY: "k" })).toBeNull();
    expect(emailConfig({ EMAIL_FROM: "a@example.com" })).toBeNull();
    expect(emailConfig({ RESEND_API_KEY: "k", EMAIL_FROM: "a@example.com" })).not.toBeNull();
  });
});
