// Data model for step 2. Decisions are recorded in
// docs/decisions.md ("Data model", D-26 to D-37).
//
// The double-booking rule (exclusion constraint on barber and time range)
// is not here: Drizzle cannot express it, so it lives in the hand-written
// migration drizzle/0001_appointments_no_overlap.sql.
import { sql } from "drizzle-orm";
import {
  boolean,
  check,
  index,
  integer,
  pgEnum,
  pgTable,
  primaryKey,
  smallint,
  text,
  time,
  timestamp,
  unique,
  uniqueIndex,
  uuid,
} from "drizzle-orm/pg-core";

export const appointmentStatus = pgEnum("appointment_status", [
  "booked",
  "cancelled",
  "completed",
  "no_show",
]);

export const appointmentSource = pgEnum("appointment_source", [
  "online",
  "walk_in",
]);

export const emailKind = pgEnum("email_kind", [
  "confirmation",
  "reminder",
  "rescheduled",
  "cancelled",
  // To a customer whose barber will be away at their time.
  "barber_unavailable",
  // To the owner, about a barber's request.
  "time_off_request",
]);

export const emailStatus = pgEnum("email_status", ["pending", "sent", "failed", "skipped"]);

export const timeOffStatus = pgEnum("time_off_status", ["pending", "approved", "rejected"]);

export const staffRole = pgEnum("staff_role", ["owner", "barber"]);

// Shared columns. Instants are always timestamptz (stored as UTC).
const id = () => uuid("id").primaryKey().defaultRandom();
const instant = (name: string) => timestamp(name, { withTimezone: true });
const timestamps = () => ({
  createdAt: instant("created_at").notNull().defaultNow(),
  updatedAt: instant("updated_at")
    .notNull()
    .defaultNow()
    .$onUpdate(() => new Date()),
});

export const services = pgTable(
  "services",
  {
    id: id(),
    name: text("name").notNull(),
    durationMinutes: integer("duration_minutes").notNull(),
    priceCents: integer("price_cents").notNull(),
    // Order on the booking screen: lowest first, then by name.
    sortOrder: integer("sort_order").notNull().default(0),
    active: boolean("active").notNull().default(true),
    ...timestamps(),
  },
  (t) => [
    check("services_duration_positive", sql`${t.durationMinutes} > 0`),
    check("services_price_not_negative", sql`${t.priceCents} >= 0`),
  ],
);

// Staff logins (Better Auth). The property names must stay as Better Auth knows
// them; only customers book without an account. Its ids are text, not UUID.
// Migration 0008 adds a trigger so the app's role cannot create or remove an
// owner (docs/decisions.md).
export const user = pgTable(
  "user",
  {
    id: text("id").primaryKey(),
    name: text("name").notNull(),
    email: text("email").notNull().unique("user_email_key"),
    emailVerified: boolean("email_verified").notNull().default(false),
    image: text("image"),
    // Better Auth refuses a required column it does not write without a default.
    role: staffRole("role").notNull().default("barber"),
    ...timestamps(),
  },
  // Better Auth looks an email up in lower case.
  (t) => [check("user_email_lower_case", sql`${t.email} = lower(${t.email})`)],
);

export const session = pgTable(
  "session",
  {
    id: text("id").primaryKey(),
    expiresAt: instant("expires_at").notNull(),
    token: text("token").notNull().unique("session_token_key"),
    ipAddress: text("ip_address"),
    userAgent: text("user_agent"),
    userId: text("user_id")
      .notNull()
      .references(() => user.id, { onDelete: "cascade" }),
    ...timestamps(),
  },
  (t) => [index("session_user_idx").on(t.userId)],
);

// One row per way of signing in. Only email and password is used, so
// provider_id is always "credential" and password holds a scrypt hash.
export const account = pgTable(
  "account",
  {
    id: text("id").primaryKey(),
    accountId: text("account_id").notNull(),
    providerId: text("provider_id").notNull(),
    userId: text("user_id")
      .notNull()
      .references(() => user.id, { onDelete: "cascade" }),
    accessToken: text("access_token"),
    refreshToken: text("refresh_token"),
    idToken: text("id_token"),
    accessTokenExpiresAt: instant("access_token_expires_at"),
    refreshTokenExpiresAt: instant("refresh_token_expires_at"),
    scope: text("scope"),
    password: text("password"),
    ...timestamps(),
  },
  (t) => [unique("account_user_provider_key").on(t.userId, t.providerId)],
);

// Part of Better Auth's core schema. Nothing uses it yet (no email links), so
// the app has no grant on it.
export const verification = pgTable(
  "verification",
  {
    id: text("id").primaryKey(),
    identifier: text("identifier").notNull(),
    value: text("value").notNull(),
    expiresAt: instant("expires_at").notNull(),
    ...timestamps(),
  },
  (t) => [index("verification_identifier_idx").on(t.identifier)],
);

export const barbers = pgTable("barbers", {
  id: id(),
  name: text("name").notNull(),
  // The barber's login, if they have one.
  userId: text("user_id")
    .unique("barbers_user_id_key")
    .references(() => user.id, { onDelete: "restrict" }),
  active: boolean("active").notNull().default(true),
  ...timestamps(),
});

export const barberServices = pgTable(
  "barber_services",
  {
    barberId: uuid("barber_id")
      .notNull()
      .references(() => barbers.id, { onDelete: "restrict" }),
    serviceId: uuid("service_id")
      .notNull()
      .references(() => services.id, { onDelete: "restrict" }),
    ...timestamps(),
  },
  (t) => [
    primaryKey({ columns: [t.barberId, t.serviceId] }),
    index("barber_services_service_idx").on(t.serviceId),
  ],
);

// Shop-local wall-clock hours (America/Toronto), on purpose: "9 am" must stay
// 9 am across daylight saving (docs/decisions.md, D-26). Step 3 converts them to UTC
// per date; instants elsewhere are timestamptz in UTC.
// Several rows on one weekday make breaks: 09:00-12:00 and 13:00-18:00 leave
// a lunch gap.
// Weekday follows Luxon: 1 = Monday ... 7 = Sunday.
export const workingHours = pgTable(
  "working_hours",
  {
    id: id(),
    barberId: uuid("barber_id")
      .notNull()
      .references(() => barbers.id, { onDelete: "restrict" }),
    weekday: smallint("weekday").notNull(),
    startTime: time("start_time").notNull(),
    endTime: time("end_time").notNull(),
    ...timestamps(),
  },
  (t) => [
    check("working_hours_weekday_range", sql`${t.weekday} BETWEEN 1 AND 7`),
    check("working_hours_start_before_end", sql`${t.startTime} < ${t.endTime}`),
    index("working_hours_barber_weekday_idx").on(t.barberId, t.weekday),
  ],
);

export const timeOff = pgTable(
  "time_off",
  {
    id: id(),
    barberId: uuid("barber_id")
      .notNull()
      .references(() => barbers.id, { onDelete: "restrict" }),
    startsAt: instant("starts_at").notNull(),
    endsAt: instant("ends_at").notNull(),
    reason: text("reason"),
    // Only approved time off closes slots. A barber's request is "pending".
    status: timeOffStatus("status").notNull().default("approved"),
    ...timestamps(),
  },
  (t) => [
    check("time_off_start_before_end", sql`${t.startsAt} < ${t.endsAt}`),
    index("time_off_barber_starts_idx").on(t.barberId, t.startsAt),
  ],
);

// One row per booking. Never matched or overwritten by email (see plan).
export const customers = pgTable(
  "customers",
  {
    id: id(),
    name: text("name").notNull(),
    email: text("email").notNull(),
    phone: text("phone"),
    ...timestamps(),
  },
  (t) => [index("customers_email_lower_idx").on(sql`lower(${t.email})`)],
);

export const appointments = pgTable(
  "appointments",
  {
    id: id(),
    barberId: uuid("barber_id")
      .notNull()
      .references(() => barbers.id, { onDelete: "restrict" }),
    serviceId: uuid("service_id")
      .notNull()
      .references(() => services.id, { onDelete: "restrict" }),
    // Required for online bookings, optional for walk-ins (check below).
    customerId: uuid("customer_id").references(() => customers.id, {
      onDelete: "restrict",
    }),
    walkInName: text("walk_in_name"),
    source: appointmentSource("source").notNull(),
    status: appointmentStatus("status").notNull().default("booked"),
    startsAt: instant("starts_at").notNull(),
    endsAt: instant("ends_at").notNull(),
    // Copied from the service at booking time.
    priceCents: integer("price_cents").notNull(),
    // SHA-256 hex of the customer's manage token (32+ random bytes).
    // The token itself is never stored. Walk-ins have none.
    manageTokenHash: text("manage_token_hash").unique(
      "appointments_manage_token_hash_key",
    ),
    // SHA-256 hex of the one-time submission id sent by the booking form. A
    // double tap or a retried request finds the first booking instead of
    // making a second (docs/decisions.md, D-42), and gets its manage
    // token back. Only the hash is stored, so someone who read the database
    // cannot replay a submission id to get that token. A walk-in stores one
    // too, against a double tap; it has no token to give back.
    submissionHash: text("submission_hash").unique("appointments_submission_hash_key"),
    ...timestamps(),
  },
  (t) => [
    check("appointments_start_before_end", sql`${t.startsAt} < ${t.endsAt}`),
    check("appointments_price_not_negative", sql`${t.priceCents} >= 0`),
    check(
      "appointments_online_has_customer",
      sql`${t.source} = 'walk_in' OR ${t.customerId} IS NOT NULL`,
    ),
    check(
      "appointments_manage_token_hash_format",
      sql`${t.manageTokenHash} IS NULL OR ${t.manageTokenHash} ~ '^[0-9a-f]{64}$'`,
    ),
    check(
      "appointments_submission_hash_format",
      sql`${t.submissionHash} IS NULL OR ${t.submissionHash} ~ '^[0-9a-f]{64}$'`,
    ),
    index("appointments_barber_starts_idx").on(t.barberId, t.startsAt),
    index("appointments_customer_idx").on(t.customerId),
  ],
);

// Fixed-window counters for the rate limits (docs/decisions.md,
// D-45). One row per scope, client and window. The client is only ever a
// keyed hash of the address (src/lib/client-address.ts), never the address.
// Rows older than a day are deleted by the code that writes them.
export const rateLimits = pgTable(
  "rate_limits",
  {
    scope: text("scope").notNull(),
    keyHash: text("key_hash").notNull(),
    windowStart: instant("window_start").notNull(),
    count: integer("count").notNull(),
  },
  (t) => [
    primaryKey({ columns: [t.scope, t.keyHash, t.windowStart] }),
    check("rate_limits_key_hash_format", sql`${t.keyHash} ~ '^[0-9a-f]{64}$'`),
    check("rate_limits_count_positive", sql`${t.count} > 0`),
    index("rate_limits_window_start_idx").on(t.windowStart),
  ],
);

// The email queue. A row is written in the same transaction as the change it
// reports, so a failed send never loses a booking and can be retried. It holds
// no address and no text: those are built when sending. A row is about an
// appointment (to the customer) or a time off request (to an owner).
export const emails = pgTable(
  "emails",
  {
    id: id(),
    appointmentId: uuid("appointment_id").references(() => appointments.id, {
      onDelete: "restrict",
    }),
    // A withdrawn request takes its unsent email with it.
    timeOffId: uuid("time_off_id").references(() => timeOff.id, { onDelete: "cascade" }),
    recipientUserId: text("recipient_user_id").references(() => user.id, { onDelete: "cascade" }),
    kind: emailKind("kind").notNull(),
    // The appointment (or time off) start this email is about. If the booking
    // has moved since, the email is stale and is not sent.
    startsAt: instant("starts_at").notNull(),
    // For a "rescheduled" email: the time and barber the booking moved from.
    // For "barber_unavailable": the barber who will be away.
    previousStartsAt: instant("previous_starts_at"),
    previousBarberId: uuid("previous_barber_id").references(() => barbers.id, {
      onDelete: "restrict",
    }),
    // For "barber_unavailable": who is offered instead, if anyone is free.
    proposedBarberId: uuid("proposed_barber_id").references(() => barbers.id, {
      onDelete: "restrict",
    }),
    status: emailStatus("status").notNull().default("pending"),
    attempts: integer("attempts").notNull().default(0),
    // A sender holds the row until this time, so two cannot send it at once.
    claimedUntil: instant("claimed_until"),
    sentAt: instant("sent_at"),
    // A status and error name only, never a message (it can hold an address).
    lastError: text("last_error"),
    ...timestamps(),
  },
  (t) => [
    check("emails_attempts_not_negative", sql`${t.attempts} >= 0`),
    check(
      "emails_one_subject",
      sql`(${t.appointmentId} IS NOT NULL AND ${t.timeOffId} IS NULL AND ${t.recipientUserId} IS NULL)
        OR (${t.appointmentId} IS NULL AND ${t.timeOffId} IS NOT NULL AND ${t.recipientUserId} IS NOT NULL)`,
    ),
    uniqueIndex("emails_one_reminder_key")
      .on(t.appointmentId, t.startsAt)
      .where(sql`${t.kind} = 'reminder'`),
    index("emails_appointment_idx").on(t.appointmentId),
    index("emails_pending_idx").on(t.createdAt).where(sql`${t.status} = 'pending'`),
  ],
);
