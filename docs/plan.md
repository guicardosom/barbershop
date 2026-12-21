# Barbershop booking system plan

Last updated: Dec 20, 2026

## Goal and users

Customers of a barbershop book a haircut online in under a minute, and the shop never gets double-booked. This is a portfolio demo for a made-up shop with one location and several barbers.

| User     | What they need                                        | Login                             |
|----------|-------------------------------------------------------|-----------------------------------|
| Customer | Book, cancel or reschedule from a phone               | None (guest, with a private link) |
| Barber   | See the day’s schedule, block time off, mark no-shows | Yes                               |
| Owner    | Manage services, prices, barbers, hours and reports   | Yes                               |

## Main features and scope

Version 1 covers booking and daily shop management. Payments and extras come later.

| Feature                                                       | Version |
|---------------------------------------------------------------|---------|
| Service list with price and duration (cut, beard trim, combo) | 1       |
| Barber choice, including “any barber”                         | 1       |
| Live available time slots                                     | 1       |
| Email confirmation, reminder, cancel and reschedule link      | 1       |
| Barber day view, time off, walk-ins                           | 1       |
| Owner management of services, barbers and hours               | 1       |
| Deposits with Stripe (test mode)                              | 2       |
| Owner reports: bookings, revenue, no-shows                    | 2       |
| Text message reminders                                        | 2       |
| AI booking from a typed request                               | 3       |

Out of scope: multiple locations, product sales, payroll and a native mobile app.

## User flows

The customer flow is the heart of the app.

![Customer booking flow](media/image1.png)

**Cancel or reschedule:** the customer opens the link in their email. Changes are allowed up to 2 hours before the appointment, and the slot reopens.

**Barber:** log in, see today’s appointments, add a walk-in or block time, then mark each visit done or no-show.

**Owner:** log in, set up services, barbers and working hours, then review the week.

## Functional requirements

These are the version 1 behaviours to build and test.

| ID  | The system must                                                                                                    |
|-----|--------------------------------------------------------------------------------------------------------------------|
| F1  | Show active services with price and duration                                                                       |
| F2  | Offer only slots that fit the service length within a barber’s hours, minus breaks, time off and bookings          |
| F3  | Assign an available barber when the customer picks “any barber”                                                    |
| F4  | Prevent two overlapping appointments for the same barber, even with simultaneous requests                          |
| F5  | Let guests book with name, email and optional phone                                                                |
| F6  | Send a confirmation immediately and, each morning, a reminder for the next day’s appointments; retry failed emails |
| F7  | Let customers cancel or reschedule by private link until 2 hours before                                            |
| F8  | Restrict barbers to their own schedule and give the owner full access                                              |
| F9  | Let barbers add walk-ins, block time and mark done or no-show                                                      |
| F10 | Let the owner create, edit and deactivate services and barbers, and set hours                                      |

## Non-functional requirements

These targets set the quality bar for the demo.

| Area          | Target                                                                                     |
|---------------|--------------------------------------------------------------------------------------------|
| Mobile        | Every customer screen works at 360 px width                                                |
| Speed         | Available slots load in under 1 second                                                     |
| Security      | HTTPS, hashed passwords, role checks on the server, rate limits and a bot check on booking |
| Privacy       | Collect only contact details needed for booking; support deletion on request               |
| Messaging     | No marketing messages without consent                                                      |
| Accessibility | WCAG 2.1 AA: keyboard use, labels, contrast                                                |
| Time          | Store UTC, show shop local time (America/Toronto), test daylight saving changes            |
| Reliability   | A failed email never loses a booking; it is retried                                        |
| Quality       | Automated tests for availability and double booking, run in CI (see below)                 |
| Monitoring    | Error logging without personal data                                                        |

CI runs only for pushes to `development` and `master`, and for pull requests into them.

## Tech stack

The stack is TypeScript end to end, in one repository, so one language covers the screens, the API and the tests.

| Layer                | Choice                                                                            |
|----------------------|-----------------------------------------------------------------------------------|
| App framework        | Next.js (App Router) with TypeScript                                              |
| Styling              | Tailwind CSS                                                                      |
| Validation           | Zod, shared by forms and API                                                      |
| Data                 | PostgreSQL on Neon (free plan) with Drizzle ORM                                   |
| Login                | Better Auth, email and password, for barbers and the owner                        |
| Dates and time zones | Luxon                                                                             |
| Scheduled work       | Vercel Cron, once a day: sends the next day’s reminders and retries failed emails |
| Email                | Resend                                                                            |
| Bot protection       | Cloudflare Turnstile and rate limits on the booking form                          |
| Testing              | Vitest, Playwright                                                                |
| Delivery             | GitHub Actions and Vercel (free plan, demo only)                                  |

### Why these technologies

The choices favour a small demo that one person can build and run for free, while keeping the booking rules correct.

**Language and app**

- **TypeScript (strict).** One language and shared types for screens, server and tests. *Tradeoff:* it needs a type check step, and types do not validate data at run time, which is why Zod is also used.
- **Next.js (App Router).** Screens and API live in one app that deploys to Vercel with little setup. *Tradeoff:* server and client rules and caching (Cache Components) take learning, APIs change between major versions, and a separate API service or a simpler single-page app would have fewer moving parts.
- **Tailwind CSS.** Fast to build phone-first screens without naming and maintaining separate style sheets. *Tradeoff:* long class lists in the markup, and it gives no ready-made accessible components, so keyboard use, labels and contrast are our job.
- **Zod.** One schema checks input in the form and again on the server, and provides the TypeScript type. *Tradeoff:* it adds code to the browser bundle, and schemas are kept separately from the database schema, so the two can drift.

**Data**

- **PostgreSQL.** Bookings are relational, and an exclusion constraint stops overlapping appointments even when two requests arrive together. MySQL and document databases have no direct equivalent. *Tradeoff:* the rule ties the app to PostgreSQL, and the app must turn a rejected insert into a clear "slot taken" message.
- **Neon.** Hosted PostgreSQL with a free plan and database branches, so development and production stay separate. *Tradeoff:* an idle database on the free plan suspends, so the first request afterwards is slower, which can affect the 1 second slot target. Free limits on storage and compute apply.
- **Drizzle ORM.** Typed queries that stay close to SQL, with migrations as SQL files that can be reviewed. *Tradeoff:* it is younger than Prisma and not yet at version 1.0, and the exclusion constraint has to be written by hand.
- **node-postgres (`pg`).** The long-established PostgreSQL driver, which works the same against Neon and a local or CI database. *Tradeoff:* it needs a pooled connection when hosted on serverless functions, and unlike Neon's serverless driver it does not run over HTTP on edge runtimes.

**Services**

- **Better Auth.** Staff accounts live in our own database, with no charge per user. *Tradeoff:* we own the setup, security settings and upgrades, which a hosted service such as Clerk or Neon Auth would partly handle.
- **Luxon.** Clear handling of America/Toronto and daylight saving. *Tradeoff:* an extra dependency. The built-in `Temporal` API could replace it once every target browser and runtime supports it.
- **Resend.** A small API with a free plan, enough for demo email. *Tradeoff:* the free plan has daily and monthly limits, sending to customers needs a verified domain, and retries are our own job.
- **Vercel Cron.** Scheduled work without another service. *Tradeoff:* the free plan runs a job only once a day at an approximate time, set in UTC, so the local send time moves with daylight saving and a failed email may wait a day for its retry.
- **Cloudflare Turnstile and rate limits.** A free bot check that usually needs no puzzle from the customer. *Tradeoff:* booking depends on a third-party script, and rate limits on serverless functions need shared storage, not server memory, so the counts go in PostgreSQL, which adds database writes to each booking attempt.

**Testing and delivery**

- **Vitest.** Fast TypeScript tests with little configuration. *Tradeoff:* a shorter history than Jest, and database tests still need a real PostgreSQL.
- **Playwright.** Tests the booking flow in real browser engines, including phone-sized screens. *Tradeoff:* slower than unit tests and more prone to flaky failures, so only key flows are covered.
- **GitHub Actions.** Runs the checks next to the code on every push to the main branches and on pull requests into them. *Tradeoff:* the workflow is specific to GitHub.
- **Vercel.** Built for Next.js, with a preview for each pull request. *Tradeoff:* the free plan is for non-commercial use, so a real shop would need a paid plan, and some features are harder to move to another host.

## Data model

| Table         | Key fields                                                         |
|---------------|--------------------------------------------------------------------|
| Service       | name, duration, price, active                                      |
| Barber        | name, linked user, active                                          |
| BarberService | barber, service                                                    |
| WorkingHours  | barber, weekday, start, end                                        |
| TimeOff       | barber, start, end, reason                                         |
| Customer      | name, email, phone                                                 |
| Appointment   | barber, service, customer (optional), walk-in name, source, start, end, status, price, manage token hash |

A PostgreSQL exclusion constraint on barber and time range enforces F4 in the database. It goes in as a hand-written SQL migration, since the ORM does not generate it.

## Decisions

All version 1 decisions are made. The build order below applies them.

### Product

- Guests book without accounts. Staff log in with email and password.
- One service or one combo per booking.
- Customers pay in the shop in version 1; deposits stay in version 2.
- The shop’s name, services, prices and hours are made up.
- Customers can cancel or reschedule online until 2 hours before the appointment.
- One reminder email goes out each morning for the next day’s appointments.

### Technology and hosting

- Next.js as one full-stack app, with Drizzle for database access and Better Auth for staff login.
- Vercel and Neon on free plans for the demo; move to a paid plan if a real shop uses it.
- No one-time codes for guests: a bot check and rate limits instead.

### Data model decisions

- **Time.** Instants (appointments, time off) are stored as `timestamptz` in UTC. Working hours are shop-local wall-clock times (`time`, meaning America/Toronto), so "9 am" stays 9 am across daylight saving. Step 3 converts them to UTC for each date.
- **Weekdays** use Luxon's convention: 1 to 7, Monday = 1. Never 0 to 6.
- **Breaks** are gaps between working hours. A barber can have several working-hours rows on the same weekday (for example 09:00–12:00 and 13:00–18:00). No separate breaks table. Rows that touch or overlap (09:00–10:00 and 10:00–11:00) count as one period, so a service can run across them.
- **Appointment status:** `booked`, `cancelled`, `completed`, `no_show`. The exclusion constraint ignores only `cancelled`, so a cancelled slot reopens.
- **Overlap rule:** `EXCLUDE USING gist (barber_id WITH =, tstzrange(starts_at, ends_at, '[)') WITH &&) WHERE (status <> 'cancelled')`, with the `btree_gist` extension. Ranges are half-open, so back-to-back bookings (10:00–10:30 and 10:30–11:00) are allowed.
- **Walk-ins** are appointments with `source = 'walk_in'`, an optional customer and a free-text walk-in name for the barber day view. A check constraint requires an `online` appointment to have a customer. The same overlap rule protects walk-ins.
- **Time off** is not covered by the overlap rule, because it lives in another table. Step 3 checks it inside the booking transaction, after locking the barber's row (`SELECT ... FOR UPDATE`). Every transaction that adds or moves an appointment, or adds time off, takes this lock before it checks, so a booking and time off created at the same moment cannot both succeed unnoticed. *Tradeoff:* bookings for the same barber wait for each other, and a code path that skips the lock brings the race back. In step 7, when a barber adds time off over existing appointments, the app must warn and ask what to do, never silently allow it.
- **Customers:** one row per booking, with an index on lowercased email. Rows are never matched or overwritten by email. Revisit in version 2.
- **Money** is stored in integer cents. An appointment copies the price and end time when it is booked, so later edits to a service do not change existing bookings.
- **Keys and history:** UUID primary keys (`gen_random_uuid()`), `created_at` and `updated_at` on every table. Foreign keys restrict deletes; services and barbers are deactivated, never deleted.
- **Linked user:** `barbers.user_id` is a nullable text column. Its foreign key to the login tables is added in step 6.
- **Later steps:** email retry and reminder fields are added in step 5.

### Booking rules

- **Slot spacing:** slots start every 15 minutes, on the quarter hour.
- **Booking window:** customers book at least 1 hour and at most 30 days ahead. Walk-ins are not limited by this.
- **Any barber:** among the barbers who offer the service and are free, pick the one with the fewest appointments that day (cancelled ones not counted). Ties go by barber name. The barbers are tried one at a time in that order, each under its own row lock; if one turns out to be busy once locked (a booking or time off just landed), the next is tried. "Slot just taken" comes only when none is left.
- **Reschedule:** updates the same appointment, so the private link stays the same. The new time follows the booking window. The price is kept unless the service changes.
- **Repeat submits:** the booking form sends a one-time submission ID, stored on the appointment as a unique SHA-256 hash. A repeat gets the first booking's manage link back, so only the hash is kept: reading the database is not enough to replay a submission. A double tap or a retried request returns the first booking instead of a "slot taken" message or, with "any barber", a second booking.

### Security and privacy

- **Manage token:** HMAC-SHA256 of the appointment ID, keyed with a server secret of at least 32 random bytes (`MANAGE_TOKEN_SECRET`). The database stores only the token's SHA-256 hash, with a unique index, so a database leak cannot be used to change bookings. Reminders and retried emails can rebuild the link from the ID. *Tradeoff:* someone with both the secret and an appointment ID could forge a link, and changing the secret means rewriting the stored hashes and breaks links already sent.
- **Database role:** the app connects with a role that can read and write rows, granted table by table, but cannot change the schema. Only migrations use the owner role, so a leaked app connection string cannot drop the tables or the overlap rule.
- **Bot check and rate limits:** Turnstile, plus counts kept in a PostgreSQL table (`rate_limits`: scope, client hash, window start, count). Windows are fixed, so a client can spend its limit at the end of one window and again at the start of the next. The limits are 5 booking attempts per 10 minutes and 60 slot lookups per minute. *Tradeoff:* every attempt and every lookup is a database write, and a fixed window allows a short burst of up to twice the limit.
- **Client address:** the first value of the `x-forwarded-for` header, read only when the app runs on Vercel (`VERCEL` is set). Vercel's docs say it overwrites that header and does not forward outside values, to prevent spoofing; they say this about no other header, so no other header is read. Anywhere else the header is ignored and all requests share one key. The address is never stored or logged. The counter key is an HMAC-SHA256 of the scope and address, keyed with `RATE_LIMIT_SECRET` (at least 32 random bytes), and rows older than a day are deleted. *Tradeoff:* people behind one network address (an office, a mobile carrier) share a limit.
- **Turnstile check:** the server posts the token to Cloudflare's `siteverify` and does not send the visitor's address. A token lasts 300 seconds and is meant to be used once, so the form renders a fresh widget after every attempt. If Cloudflare cannot be reached or answers with a fault, nothing is booked and the customer sees the generic error. Cloudflare's test keys accept a dummy token, so in production (`VERCEL_ENV` is `production`) a test secret or test site key makes the server refuse every booking. This depends on Vercel exposing `VERCEL_ENV` to the app (a project setting, on by default; see `docs/deploy.md`). *Tradeoff:* the response's `hostname` is not compared. The widget only renders on the hostnames listed for its site key, and Preview URLs change with every branch.
- **Error logging:** server errors are logged without personal data.
- **Deletion on request:** the owner anonymizes the customer's details. Appointment rows stay, because foreign keys restrict deletes.

### Database changes and testing

- **Migrations only.** Schema changes go through migration files. Never use `drizzle-kit push`.
- **No drift.** `pnpm db:generate` produces no changes after the overlap migration, unless `schema.ts` was edited on purpose.
- **Releases.** Vercel does not deploy `development` or `master` by itself. After the checks pass, CI applies migrations to that branch's database and then triggers the deployment through a deploy hook. `production` also waits for a manual approval. *Tradeoff:* GitHub holds the owner connection strings, and a broken workflow stops deployments until it is fixed. See `docs/deploy.md`.
- **Migrations** can also be run from a computer against the Neon `development` branch while working on them. `production` gets them only through a release.
- **Tests** that need a database use a local or CI Postgres 18 through `TEST_DATABASE_URL` only, and refuse any host other than localhost. See `docs/testing.md`.

## Build order

Build one working slice at a time, in this order. Each step is its own branch and pull request into `development`, and ends with something working and deployed. Accessibility and 360 px width are checked on every screen as it is built.

### Step 1: Setup (done)

1. Create the repository, app and database.
2. Run automated tests on GitHub.
3. Deploy a blank page.

### Step 2: Data model (done)

1. Create the tables and the double-booking constraint.
2. Seed the made-up shop.
3. Test the constraint against a real PostgreSQL.

### Before step 3: limited database role (done)

1. Add a migration that creates a role with read and write access only, granted table by table, and a script that creates the app's login.
2. Test that this role cannot change the schema.
3. Update `docs/deploy.md`.
4. On `development`, then `production`: run the migration and script, point `DATABASE_URL` at the new login, redeploy and check, then reset the owner password and update `DATABASE_URL_UNPOOLED`.

### Step 3: Availability and booking logic (no screens) (done)

1. Calculate free slots from working hours, service length, time off and bookings, following the slot spacing and booking window (F2).
2. Assign a barber for "any barber" (F3).
3. Create a booking in one transaction: lock the barber's row, check time off, save the customer and appointment, and set the manage token hash. Add the submission ID by migration.
4. On `40P01` (deadlock), retry a few times with a short delay. If it then gets `23P01` (overlap) or still deadlocks, or on a first `23P01`, answer "slot just taken" (F4). A deadlock rolls everything back, so nothing is lost, and the customer's next move is the same as for a taken slot: pick another time.
5. Test simultaneous requests, repeat submits, time off and daylight saving changes.

A time that was never a slot (outside working hours, off the quarter hour, or outside the booking window) gets "time not offered" instead of "slot just taken". Step 4's time list shows only real slots, so customers see it only when the page went stale. The code is in `src/booking/`. The database tests run it as the app's limited role.

### Step 4: Customer booking screens (first demo)

1. Service list, barber choice, date and time, then name, email and optional phone (F1, F5).
2. Confirmation screen, and a "slot just taken" path back to the times.
3. Turnstile, rate limits and error logging. Before a booking is attempted, the server action counts the attempt (5 per 10 minutes per client) and then checks the Turnstile token with Cloudflare, in that order, so a script cannot use up Cloudflare checks. Any answer other than "success" means no booking. Slot lookups are limited to 60 a minute per client. In production the server refuses every booking if the Turnstile secret (or site key) is one of Cloudflare's test keys. See "Security and privacy".
4. End-to-end tests with Playwright: a full booking at 360 px, browser Back going one step, the dates and times with the browser in another time zone, every recovery and bot-check screen, and axe checks on the main screens and error states. They run against their own database and stub Cloudflare, so no test calls it (the build still downloads the Google fonts; see `docs/testing.md`).

### Step 5: Emails, cancel and reschedule

1. Verify a sending domain in Resend.
2. Add the email retry and reminder fields.
3. Send the confirmation right after booking. A failed send never loses the booking (F6).
4. Build the private-link page to cancel or reschedule, up to 2 hours before (F7).
5. Add the daily Vercel Cron job for reminders and retries, callable only by the scheduler.

### Step 6: Staff login

1. Set up Better Auth and add the foreign key from `barbers.user_id`.
2. Create the owner and barber accounts, with no public sign-up.
3. Check roles on the server: barbers see only their own schedule, the owner sees everything (F8).

### Step 7: Barber day view

1. Show today's appointments.
2. Add walk-ins.
3. Block time off, taking the same barber row lock as booking, and warning and asking what to do if it covers existing appointments.
4. Mark visits done or no-show (F9).

### Step 8: Owner management

1. Create, edit and deactivate services and barbers (F10).
2. Set which services each barber offers, and their working hours.
3. Anonymize a customer's details on request.

### Step 9: Final polish

1. Check accessibility across the whole app (WCAG 2.1 AA).
2. Finish the README, screenshots and case study.

## If this became a SaaS

This section is a thought exercise, not part of the plan: the stack above stays as decided. It assumes a large company sells the product to many shops, with paying customers, uptime promises and several engineering teams. That changes the priority from low cost and simplicity to reliability, security and support.

### What would change

- **Login.** A managed identity provider (for example Auth0, WorkOS or Amazon Cognito) instead of Better Auth in our database. It brings multi-factor login, single sign-on for chains, breach protection and compliance reports. *Tradeoff:* a fee that grows with users, less control over the login screens and data, and a hard migration if we leave.
- **Many shops.** Every shop's rows would carry a tenant ID, enforced by PostgreSQL row-level security as well as by the app. Each shop would also have its own time zone, replacing the fixed America/Toronto. *Tradeoff:* every query and test must account for tenants. A database per shop isolates better but is much harder to migrate and run.
- **Booking rules per shop.** Slot spacing, booking window and the cancellation cut-off become shop settings instead of fixed values. *Tradeoff:* more combinations to build and test.
- **Database.** A paid, highly available PostgreSQL (for example Amazon Aurora or a paid Neon plan) with standby copies, point-in-time recovery and tested restores. *Tradeoff:* higher cost and more setup.
- **Hosting.** Containers on a major cloud (for example AWS), or an enterprise Vercel plan, chosen for uptime promises, private networking and data residency. *Tradeoff:* containers give control and steadier costs at scale, but need people to run them.
- **API.** A separate, versioned API service once there are mobile apps or partner integrations. *Tradeoff:* more deployments and contracts to maintain. Until then, one Next.js app is still reasonable.
- **Background jobs.** A queue with workers (for example Amazon SQS, or a service such as Inngest) instead of a daily cron, so emails retry within minutes and reminders go out in each shop's time zone. *Tradeoff:* jobs can run twice, so each one must be safe to repeat.
- **Messaging.** A high-volume email provider and an SMS provider (for example Amazon SES and Twilio), with bounce handling and consent records. *Tradeoff:* cost per message and more rules to follow.
- **Payments.** Stripe Connect, so each shop receives its own deposits and payouts. *Tradeoff:* onboarding, refunds and disputes become product work.
- **Secrets.** A secrets manager with scheduled rotation, and versioned keys for emailed links so a key can change without breaking links already sent. *Tradeoff:* more setup, and old keys must be kept until their links expire.
- **Rate limits and bots.** A web application firewall, with counts in a store such as Redis instead of PostgreSQL. *Tradeoff:* another service, and strict rules can block real customers.
- **Monitoring.** Central logs, metrics, tracing and on-call alerts (for example Datadog or Sentry), with personal data removed. *Tradeoff:* log volume gets expensive.
- **Releases.** A staging environment, infrastructure as code (for example Terraform), feature flags and load tests. *Tradeoff:* safer releases, but a slower path for small changes.
- **Privacy and compliance.** Audit logs, data export and deletion, retention rules, and audits such as SOC 2 to meet customer and legal requirements (PIPEDA, GDPR). *Tradeoff:* ongoing process work, not only code.
