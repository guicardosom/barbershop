// Staff sign-in and accounts, run as the app's limited database role (the owner
// account is made with the database owner, like `pnpm staff:owner`).
import { randomBytes } from "node:crypto";
import { eq, sql } from "drizzle-orm";
import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import { account, appointments, barberServices, barbers, customers, services, session, user } from "../db/schema";
import { createAppLoginDb, createTestDb, pgErrorCode, resetAndMigrate, truncateAll } from "../db/test-db";
import { lockBarber } from "../booking/queries";
import { LIMITS } from "../lib/rate-limit";
import { createAuth, type Auth } from "./auth";
import {
  createBarberAccount,
  createOwner,
  deleteBarberAccount,
  listBarberAccounts,
  resetBarberPassword,
  upcomingAppointments,
} from "./accounts";
import { changeOwnPassword } from "./password";
import { signIn, type SignInDeps } from "./sign-in";
import { getStaff, scheduleBarberId } from "./staff";

const INSUFFICIENT_PRIVILEGE = "42501";
const NOW = new Date("2027-01-04T15:00:00Z");

const { pool, db: owner } = createTestDb();
let app: Awaited<ReturnType<typeof createAppLoginDb>>;
let auth: Auth;
const secret = randomBytes(32).toString("base64url");
const rateLimitSecret = randomBytes(32);

let ana: string;
let serviceId: string;

beforeAll(async () => {
  await resetAndMigrate(pool, owner);
  app = await createAppLoginDb(pool, "barbershop_test_auth");
  auth = createAuth({ db: app.db, secret, baseURL: "http://localhost:3000" });
});

beforeEach(async () => {
  await truncateAll(pool);
  const [service] = await owner
    .insert(services)
    .values({ name: "Haircut", durationMinutes: 30, priceCents: 3500 })
    .returning();
  const [barber] = await owner.insert(barbers).values({ name: "Ana" }).returning();
  serviceId = service.id;
  ana = barber.id;
  await owner.insert(barberServices).values({ barberId: ana, serviceId });
});

afterAll(async () => {
  await app.close();
  await pool.end();
});

function deps(headers = new Headers()): SignInDeps {
  return { db: app.db, authOn: (db) => createAuth({ db, secret, baseURL: "http://localhost:3000" }), now: NOW, headers, rateLimitSecret, address: "test" };
}

/** Signs in and returns the headers a browser would send next. */
async function cookieFor(email: string, password: string): Promise<Headers> {
  const { headers } = await auth.api.signInEmail({ body: { email, password }, returnHeaders: true });
  const cookie = headers
    .getSetCookie()
    .map((c) => c.split(";")[0])
    .join("; ");
  return new Headers({ cookie, origin: "http://localhost:3000" });
}

async function makeBarber(email = "ana@example.com") {
  const result = await createBarberAccount(app.db, { barberId: ana, email });
  if (result.status !== "created") throw new Error(result.status);
  return result;
}

const staffFor = (headers: Headers) => getStaff({ db: app.db, auth }, headers);

describe("sign-in", () => {
  it("signs a barber in, as that barber only", async () => {
    const { password } = await makeBarber();
    expect(await signIn(deps(), { email: " Ana@Example.com ", password })).toEqual({ status: "signed_in" });
    const staff = await staffFor(await cookieFor("ana@example.com", password));
    expect(staff).toMatchObject({ role: "barber", barberId: ana, name: "Ana" });
  });

  it("signs the owner in", async () => {
    const { password } = await createOwner(owner, { email: "boss@example.com", name: "Boss" });
    const staff = await staffFor(await cookieFor("boss@example.com", password));
    expect(staff).toMatchObject({ role: "owner", barberId: null });
  });

  it("gives one answer for an unknown email and a wrong password, and logs no email", async () => {
    await makeBarber();
    const spies = (["log", "info", "warn", "error", "debug"] as const).map((method) => vi.spyOn(console, method));
    const wrong = { status: "wrong_details" };
    expect(await signIn(deps(), { email: "ana@example.com", password: "not the password" })).toEqual(wrong);
    expect(await signIn(deps(), { email: "nobody@example.com", password: "not the password" })).toEqual(wrong);
    expect(JSON.stringify(spies.flatMap((spy) => spy.mock.calls))).not.toContain("@example.com");
    spies.forEach((spy) => spy.mockRestore());
  });

  it("stops after the limit, even with the right password", async () => {
    const { password } = await makeBarber();
    for (let i = 0; i < LIMITS.login.limit; i++) {
      await signIn(deps(), { email: "ana@example.com", password: "not the password" });
    }
    expect(await signIn(deps(), { email: "ana@example.com", password })).toEqual({ status: "too_many_attempts" });
  });

  it("refuses public sign-up", async () => {
    await expect(
      auth.api.signUpEmail({ body: { email: "x@example.com", name: "X", password: "a long enough password" } }),
    ).rejects.toThrow();
    expect(await owner.select().from(user)).toEqual([]);
  });

  it("gives a barber with no barber row no schedule", async () => {
    const { password } = await makeBarber();
    await owner.update(barbers).set({ userId: null });
    const staff = await staffFor(await cookieFor("ana@example.com", password));
    expect(staff).toMatchObject({ role: "barber", barberId: null });
    expect(scheduleBarberId(staff!)).toBeNull();
    expect(scheduleBarberId(staff!, ana)).toBeNull();
  });

  it("gives nothing without a cookie", async () => {
    expect(await staffFor(new Headers())).toBeNull();
  });
});

describe("changing your own password", () => {
  it.each(["barber", "owner"] as const)("works for the %s and signs out other sessions", async (role) => {
    const email = `${role}@example.com`;
    const { password } =
      role === "owner" ? await createOwner(owner, { email, name: "Boss" }) : await makeBarber(email);
    const here = await cookieFor(email, password);
    const elsewhere = await cookieFor(email, password);
    const newPassword = "a brand new password";

    const result = await changeOwnPassword(deps(here), {
      currentPassword: password,
      newPassword,
      confirmPassword: newPassword,
    });

    expect(result).toEqual({ status: "changed" });
    expect(await staffFor(elsewhere)).toBeNull();
    expect(await signIn(deps(), { email, password })).toEqual({ status: "wrong_details" });
    expect(await signIn(deps(), { email, password: newPassword })).toEqual({ status: "signed_in" });
  });

  it("changes nothing when it fails half-way", async () => {
    const { password } = await makeBarber();
    const here = await cookieFor("ana@example.com", password);
    await owner.execute(sql`CREATE FUNCTION fail_session() RETURNS trigger LANGUAGE plpgsql AS
      'BEGIN RAISE EXCEPTION ''no new sessions''; END'`);
    await owner.execute(sql`CREATE TRIGGER fail_session BEFORE INSERT ON session
      FOR EACH ROW EXECUTE FUNCTION fail_session()`);
    try {
      await expect(
        changeOwnPassword(deps(here), {
          currentPassword: password,
          newPassword: "a brand new password",
          confirmPassword: "a brand new password",
        }),
      ).rejects.toThrow();
    } finally {
      await owner.execute(sql`DROP FUNCTION fail_session() CASCADE`);
    }
    expect(await staffFor(here)).not.toBeNull();
    expect(await signIn(deps(), { email: "ana@example.com", password })).toEqual({ status: "signed_in" });
  });

  it("needs the current password, a long enough new one and a signed-in person", async () => {
    const { password } = await makeBarber();
    const here = await cookieFor("ana@example.com", password);
    const next = { newPassword: "a brand new password", confirmPassword: "a brand new password" };

    expect(await changeOwnPassword(deps(here), { currentPassword: "wrong", ...next })).toEqual({
      status: "wrong_password",
    });
    expect(
      await changeOwnPassword(deps(here), { currentPassword: password, newPassword: "short", confirmPassword: "short" }),
    ).toMatchObject({ status: "invalid" });
    expect(await changeOwnPassword(deps(), { currentPassword: password, ...next })).toEqual({ status: "signed_out" });
  });
});

describe("the owner's actions", () => {
  it("creates one login per barber and email", async () => {
    await makeBarber();
    expect(await createBarberAccount(app.db, { barberId: ana, email: "other@example.com" })).toEqual({
      status: "barber_unavailable",
    });
    const [ben] = await owner.insert(barbers).values({ name: "Ben" }).returning();
    expect(await createBarberAccount(app.db, { barberId: ben.id, email: "ANA@example.com" })).toEqual({
      status: "email_taken",
    });
    expect(await listBarberAccounts(app.db)).toMatchObject([
      { name: "Ana", email: "ana@example.com" },
      { name: "Ben", email: null },
    ]);
  });

  it("resets a barber's password and signs them out", async () => {
    const { password, userId } = await makeBarber();
    const before = await cookieFor("ana@example.com", password);

    const result = await resetBarberPassword(app.db, userId);

    if (result.status !== "reset") throw new Error(result.status);
    expect(await staffFor(before)).toBeNull();
    expect(await signIn(deps(), { email: "ana@example.com", password })).toEqual({ status: "wrong_details" });
    expect(await signIn(deps(), { email: "ana@example.com", password: result.password })).toEqual({
      status: "signed_in",
    });
  });

  it("cannot reset or delete the owner", async () => {
    await createOwner(owner, { email: "boss@example.com", name: "Boss" });
    const [{ id }] = await owner.select().from(user);
    expect(await resetBarberPassword(app.db, id)).toEqual({ status: "not_found" });
    expect(await deleteBarberAccount(app.db, id, NOW)).toEqual({ status: "not_found" });
  });

  it("deletes a login, stops bookings and lists what is still booked", async () => {
    const { password, userId } = await makeBarber();
    const before = await cookieFor("ana@example.com", password);
    const [customer] = await owner
      .insert(customers)
      .values({ name: "Cal", email: "cal@example.com", phone: "416-555-0100" })
      .returning();
    const at = (iso: string, status: "booked" | "cancelled" = "booked") => ({
      barberId: ana,
      serviceId,
      customerId: customer.id,
      source: "online" as const,
      status,
      startsAt: new Date(iso),
      endsAt: new Date(new Date(iso).getTime() + 30 * 60_000),
      priceCents: 3500,
    });
    await owner
      .insert(appointments)
      .values([at("2027-01-03T15:00Z"), at("2027-01-06T15:00Z"), at("2027-01-07T15:00Z", "cancelled")]);

    const result = await deleteBarberAccount(app.db, userId, NOW);

    expect(result).toMatchObject({
      status: "deleted",
      upcoming: [
        {
          startsAt: new Date("2027-01-06T15:00Z"),
          endsAt: new Date("2027-01-06T15:30Z"),
          walkIn: false,
          serviceName: "Haircut",
          customerName: "Cal",
          phone: "416-555-0100",
        },
      ],
    });
    expect(await staffFor(before)).toBeNull();
    expect(await owner.select().from(account)).toEqual([]);
    expect(await owner.select().from(session)).toEqual([]);
    expect(await app.db.transaction((tx) => lockBarber(tx, ana, serviceId))).toBe(false);
    expect(await owner.select().from(appointments)).toHaveLength(3);
    // The list can be read again later.
    expect(await upcomingAppointments(app.db, ana, NOW)).toHaveLength(1);

    // A new login for the same barber makes them bookable again.
    await makeBarber("new@example.com");
    expect(await app.db.transaction((tx) => lockBarber(tx, ana, serviceId))).toBe(true);
  });
});

describe("the app's database role and the owner", () => {
  async function refused(work: Promise<unknown>) {
    await expect(work.then(() => "no error", pgErrorCode)).resolves.toBe(INSUFFICIENT_PRIVILEGE);
  }

  it("cannot create, promote or remove an owner", async () => {
    await createOwner(owner, { email: "boss@example.com", name: "Boss" });
    const [boss] = await owner.select().from(user);
    await makeBarber();

    await refused(
      app.db.insert(user).values({ id: "intruder", name: "X", email: "x@example.com", role: "owner" }),
    );
    await refused(app.db.update(user).set({ role: "owner" }).where(eq(user.role, "barber")));
    await refused(app.db.delete(user).where(eq(user.id, boss.id)));
    await refused(app.db.delete(account).where(eq(account.userId, boss.id)));
  });

  it("cannot move an owner's login or give the owner another one", async () => {
    await createOwner(owner, { email: "boss@example.com", name: "Boss" });
    const [boss] = await owner.select().from(user);
    const { userId } = await makeBarber();

    await refused(app.db.update(account).set({ providerId: "other" }).where(eq(account.userId, boss.id)));
    await refused(app.db.update(account).set({ userId: boss.id }).where(eq(account.userId, userId)));
    await refused(
      app.db.insert(account).values({ id: "x", accountId: boss.id, providerId: "other", userId: boss.id }),
    );
    await refused(app.db.execute(sql`ALTER TABLE "user" DISABLE TRIGGER user_protect_owner`));
  });
});

describe("things happening at the same moment", () => {
  /**
   * Runs `first` in a transaction, starts `second` while that is still open,
   * then commits. Returns what `second` got.
   */
  async function during<T>(first: (db: typeof app.db) => Promise<unknown>, second: () => Promise<T>) {
    let running: Promise<T> | undefined;
    await app.db.transaction(async (tx) => {
      await first(tx as unknown as typeof app.db);
      running = second();
      // Long enough for it to reach the rows the transaction holds.
      await new Promise((resolve) => setTimeout(resolve, 500));
    });
    return running!;
  }

  it("refuses a sign-in with the old password while it is being reset", async () => {
    const { password, userId } = await makeBarber();
    const result = await during(
      (db) => resetBarberPassword(db, userId),
      () => signIn(deps(), { email: "ana@example.com", password }),
    );
    expect(result).toEqual({ status: "wrong_details" });
    expect(await owner.select().from(session)).toEqual([]);
  });

  it("does not let a password change overwrite a reset", async () => {
    const { password, userId } = await makeBarber();
    const here = await cookieFor("ana@example.com", password);
    let reset = "";
    const result = await during(
      async (db) => {
        const done = await resetBarberPassword(db, userId);
        if (done.status === "reset") reset = done.password;
      },
      () =>
        changeOwnPassword(deps(here), {
          currentPassword: password,
          newPassword: "a brand new password",
          confirmPassword: "a brand new password",
        }),
    );
    expect(result).toEqual({ status: "signed_out" });
    expect(await signIn(deps(), { email: "ana@example.com", password: reset })).toEqual({ status: "signed_in" });
  });

  it("shows no new password for a login that is being deleted", async () => {
    const { userId } = await makeBarber();
    const result = await during(
      (db) => deleteBarberAccount(db, userId, NOW),
      () => resetBarberPassword(app.db, userId),
    );
    expect(result).toEqual({ status: "not_found" });
  });

  it("does not report a second deletion as one with nothing booked", async () => {
    const { userId } = await makeBarber();
    const result = await during(
      (db) => deleteBarberAccount(db, userId, NOW),
      () => deleteBarberAccount(app.db, userId, NOW),
    );
    expect(result).toEqual({ status: "not_found" });
  });
});
