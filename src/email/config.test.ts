import { describe, expect, it } from "vitest";
import { baseUrl, emailConfig } from "./config";

const vercel = {
  VERCEL: "1",
  VERCEL_PROJECT_PRODUCTION_URL: "shop.vercel.app",
  VERCEL_BRANCH_URL: "shop-git-branch.vercel.app",
};

describe("baseUrl", () => {
  it("prefers APP_URL and drops a trailing slash", () => {
    expect(baseUrl({ ...vercel, APP_URL: "https://shop.example/" })).toBe("https://shop.example");
  });

  it("uses the production domain only in production", () => {
    expect(baseUrl({ ...vercel, VERCEL_ENV: "production" })).toBe("https://shop.vercel.app");
    expect(baseUrl({ ...vercel, VERCEL_ENV: "preview" })).toBe("https://shop-git-branch.vercel.app");
  });

  it("is localhost off Vercel, and unknown on Vercel without its URLs", () => {
    expect(baseUrl({})).toBe("http://localhost:3000");
    expect(baseUrl({ VERCEL: "1", VERCEL_ENV: "preview" })).toBeNull();
  });
});

describe("emailConfig", () => {
  it("is null until the key and sender are both set", () => {
    expect(emailConfig({ RESEND_API_KEY: "k" })).toBeNull();
    expect(emailConfig({ EMAIL_FROM: "a@example.com" })).toBeNull();
    expect(emailConfig({ RESEND_API_KEY: "k", EMAIL_FROM: "a@example.com" })).not.toBeNull();
  });
});
