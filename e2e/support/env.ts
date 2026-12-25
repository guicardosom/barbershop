// Settings shared by playwright.config.ts, the global setup and the tests.
// Everything here is for a throwaway local database and Cloudflare's public
// test keys. None of it is a secret.
import { assertSafeTestDatabaseUrl } from "../../src/db/test-db-guard";

export const E2E_PORT = 3100;
export const E2E_BASE_URL = `http://localhost:${E2E_PORT}`;
export const E2E_DB_NAME = "barbershop_e2e";
const E2E_LOGIN = "barbershop_e2e_web";
const E2E_LOGIN_PASSWORD = "e2e-only-not-a-secret";

// Cloudflare's published test keys (docs/deploy.md, section 7).
export const TURNSTILE_TEST_SITE_KEY = "1x00000000000000000000AA";
export const TURNSTILE_TEST_SECRET = "1x0000000000000000000000000000000AA";
export const TURNSTILE_DUMMY_TOKEN = "XXXX.DUMMY.TOKEN.XXXX";

// Fixed 32-byte values, base64url. Only the e2e server uses them.
export const E2E_MANAGE_TOKEN_SECRET = Buffer.alloc(32, 0x4d).toString("base64url");
export const E2E_RATE_LIMIT_SECRET = Buffer.alloc(32, 0x52).toString("base64url");

export const E2E_AUTH_SECRET = "e2e-only-better-auth-secret-not-a-secret";
export const E2E_OWNER_EMAIL = "owner@example.com";

export const E2E_CRON_SECRET = "e2e-only-cron-secret-not-a-secret";

/**
 * The three connection strings, derived from TEST_DATABASE_URL (the local
 * throwaway Postgres in docker-compose.yml, or CI's service container). The
 * guard refuses any host that is not local, so this can never reach Neon.
 */
export function e2eUrls() {
  const admin = new URL(assertSafeTestDatabaseUrl(process.env.TEST_DATABASE_URL));
  const owner = new URL(admin);
  owner.pathname = `/${E2E_DB_NAME}`;
  const app = new URL(owner);
  app.username = E2E_LOGIN;
  app.password = E2E_LOGIN_PASSWORD;
  return {
    admin: admin.toString(),
    owner: owner.toString(),
    app: app.toString(),
    login: { loginName: E2E_LOGIN, password: E2E_LOGIN_PASSWORD },
  };
}
