// Creates the login the app connects with, as a member of the "barbershop_app"
// role from migration 0002. Used by create-app-login.ts and the database tests.
//
// The login is made with SQL on purpose: roles created in Neon's console, CLI
// or API join "neon_superuser", which is far more than the app may have.
import type { ClientBase } from "pg";

export const APP_GROUP_ROLE = "barbershop_app";
export const APP_LOGIN_ROLE = "barbershop_web";

export async function createAppLogin(
  client: ClientBase,
  options: { loginName: string; password: string; reset?: boolean },
): Promise<"created" | "reset"> {
  const { loginName, password, reset = false } = options;

  const group = await client.query("SELECT 1 FROM pg_roles WHERE rolname = $1", [
    APP_GROUP_ROLE,
  ]);
  if (group.rowCount === 0) {
    throw new Error(`Role "${APP_GROUP_ROLE}" is missing. Run pnpm db:migrate first.`);
  }

  // CREATE and ALTER ROLE take no query parameters, so escape the values.
  const name = client.escapeIdentifier(loginName);
  const secret = client.escapeLiteral(password);

  const existing = await client.query<{ privileged: boolean; other_roles: boolean }>(
    `SELECT r.rolsuper OR r.rolcreaterole OR r.rolcreatedb OR r.rolbypassrls
              AS privileged,
            EXISTS (
              SELECT 1 FROM pg_auth_members m
              JOIN pg_roles g ON g.oid = m.roleid
              WHERE m.member = r.oid AND g.rolname <> $2
            ) AS other_roles
     FROM pg_roles r WHERE r.rolname = $1`,
    [loginName, APP_GROUP_ROLE],
  );

  const role = existing.rows[0];
  if (!role) {
    await client.query(
      `CREATE ROLE ${name} LOGIN PASSWORD ${secret} IN ROLE ${APP_GROUP_ROLE}`,
    );
    return "created";
  }

  if (role.privileged || role.other_roles) {
    throw new Error(
      `Role "${loginName}" already exists with more than app permissions. ` +
        "Delete it, then run this again.",
    );
  }
  if (!reset) {
    throw new Error(
      `Role "${loginName}" already exists. Use --reset to give it a new password.`,
    );
  }
  await client.query(`ALTER ROLE ${name} LOGIN PASSWORD ${secret}`);
  await client.query(`GRANT ${APP_GROUP_ROLE} TO ${name}`);
  return "reset";
}
