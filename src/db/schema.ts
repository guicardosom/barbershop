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
]);

export const emailStatus = pgEnum("email_status", ["pending", "sent", "failed", "skipped"]);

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

export const barbers = pgTable("barbers", {
  id: id(),
  name: text("name").notNull(),
  // Login user id. Its foreign key is added in step 6 (Better Auth).
  userId: text("user_id"),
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
    // cannot replay a submission id to get that token. Walk-ins have none.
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
// no address and no text: those are built from the appointment when sending.
export const emails = pgTable(
  "emails",
  {
    id: id(),
    appointmentId: uuid("appointment_id")
      .notNull()
      .references(() => appointments.id, { onDelete: "restrict" }),
    kind: emailKind("kind").notNull(),
    // The appointment time this email is about. If the booking has moved since,
    // the email is stale and is not sent.
    startsAt: instant("starts_at").notNull(),
    // For a "rescheduled" email: the time and barber the booking moved from.
    previousStartsAt: instant("previous_starts_at"),
    previousBarberId: uuid("previous_barber_id").references(() => barbers.id, {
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
    uniqueIndex("emails_one_reminder_key")
      .on(t.appointmentId, t.startsAt)
      .where(sql`${t.kind} = 'reminder'`),
    index("emails_appointment_idx").on(t.appointmentId),
    index("emails_pending_idx").on(t.createdAt).where(sql`${t.status} = 'pending'`),
  ],
);
