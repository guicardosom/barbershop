# Decisions

Last updated: Dec 26, 2026 (through step 9)

Every decision made for this project, with why it was made and what it costs. `docs/plan.md` says what to build and in what order, `docs/architecture.md` shows how the code is laid out, and this file says why it is that way.

## How to use this file

- **Each decision has an ID and a heading**, like `D-26 Time is stored in UTC`. IDs are never reused or renumbered, so code comments, pull requests and other docs can cite them.
- **Each entry says what was decided, why, the tradeoff, the step it came from and its status.** Status is `Active`, `Replaced by D-nn` or `Dropped`. A replaced or dropped decision stays here, so the history is readable.
- **Considered but not chosen** options use IDs that start with `C-`. They are a thought exercise (what would change for a large company) and are not part of the plan.
- **Keep it current.** A change that adds, changes or drops a decision, or changes the layout or a request flow, updates this file and `docs/architecture.md` in the same pull request (see `CLAUDE.md`). Add new decisions at the end of their area with the next free ID.

## Index


**Product**

| ID | Decision | Step | Status |
|----|----------|------|--------|
| D-01 | Guests book without accounts; staff log in | 1 | Active |
| D-02 | One service or one combo per booking | 1 | Active |
| D-03 | Customers pay in the shop in version 1 | 1 | Active |
| D-04 | The shop is made up | 1 | Active |
| D-05 | Cancel or reschedule online until 2 hours before | 5 | Active |
| D-06 | One reminder email each morning | 5 | Active |
| D-07 | A bot check and rate limits instead of one-time codes | 1 | Active |
| D-08 | Free plans on Vercel and Neon for the demo | 1 | Active |

**Stack**

| ID | Decision | Step | Status |
|----|----------|------|--------|
| D-09 | TypeScript (strict) | 1 | Active |
| D-10 | Next.js (App Router) as one full-stack app | 1 | Active |
| D-11 | Tailwind CSS, no component library | 1 | Active |
| D-12 | Zod, on the form and again on the server | 1 | Active |
| D-13 | PostgreSQL | 1 | Active |
| D-14 | Neon | 1 | Active |
| D-15 | Drizzle ORM | 1 | Active |
| D-16 | node-postgres (`pg`) | 1 | Active |
| D-17 | Better Auth | 6 | Active |
| D-18 | Luxon | 3 | Active |
| D-19 | Resend | 5 | Active |
| D-20 | Vercel Cron | 5 | Active |
| D-21 | Cloudflare Turnstile and rate limits | 4 | Active |
| D-22 | Vitest | 1 | Active |
| D-23 | Playwright | 4 | Active |
| D-24 | GitHub Actions | 1 | Active |
| D-25 | Vercel | 1 | Active |

**Data model**

| ID | Decision | Step | Status |
|----|----------|------|--------|
| D-26 | Time is stored in UTC; working hours are shop-local | 2 | Active |
| D-27 | Weekdays follow Luxon: 1 to 7, Monday = 1 | 2 | Active |
| D-28 | Breaks are gaps between working-hours rows | 2 | Active |
| D-29 | Appointment status values | 2 | Active |
| D-30 | Double booking is stopped by a PostgreSQL exclusion constraint | 2 | Replaced by D-93 |
| D-31 | Walk-ins are appointments | 2 | Active |
| D-32 | Time off is checked under a barber row lock | 3 | Active |
| D-33 | One customer row per booking | 2 | Active |
| D-34 | Money in integer cents, copied onto the appointment | 2 | Active |
| D-35 | UUID keys; deactivate, never delete | 2 | Active |
| D-36 | `barbers.user_id` is a nullable text column | 2 | Active |
| D-37 | Services have a `sort_order` | 4 | Active |
| D-93 | A no-show frees its time | 7 | Active |

**Booking rules**

| ID | Decision | Step | Status |
|----|----------|------|--------|
| D-38 | Slots start every 15 minutes | 3 | Active |
| D-39 | Booking window: 1 hour to 30 days ahead | 3 | Active |
| D-40 | "Any barber" picks the least busy free barber | 3 | Active |
| D-41 | Reschedule updates the same appointment | 5 | Active |
| D-42 | A repeat submit returns the first booking | 3 | Active |
| D-43 | A time that was never a slot is "time not offered" | 3 | Active |
| D-83 | A reschedule changes the time and barber only | 5 | Active |
| D-94 | Time off is requested by the barber and approved by the owner | 7 | Active |
| D-95 | The shop never cancels; it offers another barber | 7 | Replaced by D-99 |
| D-96 | No cut-off when the barber will be away | 7 | Active |
| D-97 | Walk-ins are for today, and can be removed | 7 | Active |
| D-99 | A booking that no longer fits its barber is offered another | 8 | Active |
| D-100 | Barber hours stay inside the opening hours | 8 | Active |

**Email**

| ID | Decision | Step | Status |
|----|----------|------|--------|
| D-79 | Emails are queued in the database | 5 | Active |
| D-80 | No customer-typed text in emails | 5 | Active |
| D-81 | A cancel or reschedule is also emailed | 5 | Active |
| D-82 | No sending domain yet | 5 | Active |
| D-85 | An email stores where a booking moved from | 5 | Active |

**Security and privacy**

| ID | Decision | Step | Status |
|----|----------|------|--------|
| D-44 | The manage token is an HMAC, and only its hash is stored | 3 | Active |
| D-45 | Rate limits are counted in PostgreSQL | 4 | Active |
| D-46 | The client address comes from `x-forwarded-for`, only on Vercel | 4 | Active |
| D-47 | The Turnstile token is checked on the server and fails closed | 4 | Active |
| D-48 | The app connects as a limited database role | 2 | Active |
| D-49 | Error logging holds no personal data | 4 | Active |
| D-50 | Database errors leave `createBooking` with only the Postgres code | 3 | Active |
| D-51 | Deletion on request anonymizes the customer | 8 | Replaced by D-103 |
| D-52 | The confirmation link is the only key to a booking | 4 | Active |
| D-86 | Staff login has no public auth endpoints | 6 | Active |
| D-87 | The owner is made by a script; barbers by the owner | 6 | Active |
| D-88 | A database trigger keeps the app away from owners | 6 | Active |
| D-89 | Roles are a column, checked on every request | 6 | Active |
| D-90 | Staff sign-in is rate limited and logs nothing | 6 | Active |
| D-91 | Staff pages move by full page loads | 6 | Active |
| D-92 | The login row is locked while a password is used or changed | 6 | Active |
| D-98 | Staff see a phone number, and an email only when there is none | 7 | Active |
| D-101 | Details are deleted only when no visit is left to come | 8 | Replaced by D-103 |
| D-103 | Customers' details are erased 30 days after the visit | 8 | Active |
| D-104 | No page can be framed | 9 | Active |
| D-105 | Failed queries are stripped from the server log | 9 | Active |

**Booking screens**

| ID | Decision | Step | Status |
|----|----------|------|--------|
| D-53 | One check for the time list and the booking | 4 | Active |
| D-54 | A retry after a lost answer is compared with the first booking | 4 | Active |
| D-55 | Choice cards advance with a Continue button | 4 | Active |
| D-56 | A week strip for the date, with no availability marks | 4 | Active |
| D-57 | Times are a grouped list | 4 | Active |
| D-58 | One `/book` route with a history entry per step | 4 | Active |
| D-59 | The server decides the date | 4 | Active |
| D-60 | Turnstile runs in interaction-only mode, from Cloudflare's script | 4 | Active |
| D-61 | An unavailable service or barber is hidden on the client | 4 | Active (replaces the first version, which used `router.refresh()`) |
| D-62 | "Any barber" is first and pre-selected | 4 | Active |
| D-63 | An unknown confirmation token returns status 200 | 4 | Active |
| D-64 | The shop's name, phone and address live in one constant | 4 | Active |
| D-65 | Light theme only in version 1 | 4 | Active |
| D-76 | The home page is about booking and visiting | Before 5 | Active |
| D-77 | Shop opening hours are a constant in code | Before 5 | Active |
| D-78 | Open or closed is worked out on the server per request | Before 5 | Active |
| D-84 | The manage page has a rate limit and no bot check | 5 | Active |

**Database changes, testing and delivery**

| ID | Decision | Step | Status |
|----|----------|------|--------|
| D-66 | Schema changes go only through migrations | 1 | Active |
| D-67 | No drift | 2 | Active |
| D-68 | Releases go through CI and deploy hooks | 1 | Active |
| D-69 | Migrations by hand only against `development` | 2 | Active |
| D-70 | Database tests use only a local database | 2 | Active |
| D-71 | End-to-end tests run a production build against their own database | 4 | Active |
| D-72 | Cloudflare is stubbed in end-to-end tests, with no switch in production code | 4 | Active |
| D-73 | End-to-end tests have no retries | 4 | Active |
| D-74 | Accessibility: axe on the main screens, plus a manual pass | 4 | Active |
| D-75 | One branch and one pull request per build step | 1 | Active |
| D-102 | The seed only adds what is missing | 8 | Active |

**Considered, not chosen**

| ID | Decision | Step | Status |
|----|----------|------|--------|
| C-01 | A managed identity provider for login | - | Not chosen |
| C-02 | Many shops | - | Not chosen |
| C-03 | Booking rules per shop | - | Not chosen |
| C-04 | A highly available database | - | Not chosen |
| C-05 | Hosting on a major cloud | - | Not chosen |
| C-06 | A separate API | - | Not chosen |
| C-07 | A job queue | - | Not chosen |
| C-08 | High-volume messaging | - | Not chosen |
| C-09 | Payments for many shops | - | Not chosen |
| C-10 | A secrets manager with rotation | - | Not chosen |
| C-11 | A firewall and a shared counter store | - | Not chosen |
| C-12 | Central monitoring | - | Not chosen |
| C-13 | A heavier release process | - | Not chosen |
| C-14 | Privacy and compliance work | - | Not chosen |

## Product

### D-01 Guests book without accounts; staff log in
- **Decision:** guests book with no account and get a private link. Staff log in with email and password.
- **Why:** the goal is a booking in under a minute from a phone.
- **Tradeoff:** a guest can come back to a booking only through the private link, so step 5 must deliver it by email. Until then the confirmation page says to call the shop.
- **Step:** 1 · **Status:** Active

### D-02 One service or one combo per booking
- **Why:** slot calculation stays simple.
- **Tradeoff:** two separate services mean two bookings.
- **Step:** 1 · **Status:** Active

### D-03 Customers pay in the shop in version 1
- **Decision:** payment happens in the shop. Deposits stay in version 2.
- **Why:** it avoids payments, refunds and disputes in the demo.
- **Step:** 1 · **Status:** Active

### D-04 The shop is made up
- **Decision:** the shop's name, services, prices and hours are made up. See `docs/brand.md`.
- **Step:** 1 · **Status:** Active

### D-05 Cancel or reschedule online until 2 hours before
- **Decision:** customers can cancel or reschedule online until 2 hours before the appointment. Exactly 2 hours before is still allowed. It is checked again after the rows are locked. The cut-off does not apply when the barber will be away (D-96).
- **Step:** 5 · **Status:** Active

### D-06 One reminder email each morning
- **Decision:** one reminder email goes out each morning for the next day's booked online appointments, by the shop's calendar.
- **Tradeoff:** a booking made after that morning's run for the next day gets no reminder, only its confirmation. A day when the job does not run gets no reminders: the next run looks only at its own tomorrow.
- **Step:** 5 · **Status:** Active

### D-07 A bot check and rate limits instead of one-time codes
- **Decision:** no one-time codes for guests.
- **Why:** the booking stays quick and needs no email round trip.
- **Tradeoff:** weaker proof that the email address is real.
- **Step:** 1 · **Status:** Active

### D-08 Free plans on Vercel and Neon for the demo
- **Decision:** Vercel and Neon on free plans. Move to a paid plan if a real shop uses it.
- **Step:** 1 · **Status:** Active

## Stack

The choices favour a small demo that one person can build and run for free, while keeping the booking rules correct.

### D-09 TypeScript (strict)
- **Why:** one language and shared types for screens, server and tests.
- **Tradeoff:** it needs a type check step, and types do not validate data at run time, which is why Zod is also used.
- **Step:** 1 · **Status:** Active

### D-10 Next.js (App Router) as one full-stack app
- **Why:** screens and API live in one app that deploys to Vercel with little setup.
- **Tradeoff:** server and client rules and caching (Cache Components) take learning, APIs change between major versions, and a separate API service or a simpler single-page app would have fewer moving parts.
- **Step:** 1 · **Status:** Active

### D-11 Tailwind CSS, no component library
- **Why:** fast to build phone-first screens without naming and maintaining separate style sheets.
- **Tradeoff:** long class lists in the markup, and no ready-made accessible components, so keyboard use, labels and contrast are our job.
- **Step:** 1 · **Status:** Active

### D-12 Zod, on the form and again on the server
- **Why:** one schema checks input in the form and again on the server, and provides the TypeScript type.
- **Tradeoff:** it adds code to the browser bundle, and schemas are kept separately from the database schema, so the two can drift.
- **Step:** 1 · **Status:** Active

### D-13 PostgreSQL
- **Why:** bookings are relational, and an exclusion constraint stops overlapping appointments even when two requests arrive together. MySQL and document databases have no direct equivalent.
- **Tradeoff:** the rule ties the app to PostgreSQL, and the app must turn a rejected insert into a clear "slot taken" message.
- **Step:** 1 · **Status:** Active

### D-14 Neon
- **Why:** hosted PostgreSQL with a free plan and database branches, so development and production stay separate.
- **Tradeoff:** an idle database on the free plan suspends, so the first request afterwards is slower, which can affect the 1 second slot target. Free limits on storage and compute apply.
- **Step:** 1 · **Status:** Active

### D-15 Drizzle ORM
- **Why:** typed queries that stay close to SQL, with migrations as SQL files that can be reviewed.
- **Tradeoff:** it is younger than Prisma and not yet at version 1.0, and the exclusion constraint has to be written by hand.
- **Step:** 1 · **Status:** Active

### D-16 node-postgres (`pg`)
- **Why:** the long-established PostgreSQL driver, which works the same against Neon and a local or CI database.
- **Tradeoff:** it needs a pooled connection when hosted on serverless functions, and unlike Neon's serverless driver it does not run over HTTP on edge runtimes.
- **Step:** 1 · **Status:** Active

### D-17 Better Auth
- **Why:** staff accounts live in our own database, with no charge per user.
- **Tradeoff:** we own the setup, security settings and upgrades, which a hosted service such as Clerk or Neon Auth would partly handle.
- **Step:** 6 · **Status:** Active

### D-18 Luxon
- **Why:** clear handling of America/Toronto and daylight saving.
- **Tradeoff:** an extra dependency. The built-in `Temporal` API could replace it once every target browser and runtime supports it.
- **Step:** 3 · **Status:** Active

### D-19 Resend
- **Why:** a small API with a free plan, enough for demo email.
- **Tradeoff:** the free plan has daily and monthly limits, sending to customers needs a verified domain (D-82), and retries are our own job. The app calls Resend's HTTP API with `fetch`, not their package, so the request and its errors are ours to keep up to date.
- **Step:** 5 · **Status:** Active

### D-20 Vercel Cron
- **Why:** scheduled work without another service.
- **Tradeoff:** the free plan runs a job only once a day at an approximate time, set in UTC, so the local send time moves with daylight saving and a failed email may wait a day for its retry. The job runs at 12:00 UTC (7 to 9 am in Toronto), only on the production deployment, is not retried if it fails, and can run twice, so it is safe to repeat. It is allowed only with `Authorization: Bearer $CRON_SECRET`.
- **Step:** 5 · **Status:** Active

### D-21 Cloudflare Turnstile and rate limits
- **Why:** a free bot check that usually needs no puzzle from the customer.
- **Tradeoff:** booking depends on a third-party script, and rate limits on serverless functions need shared storage, not server memory, so the counts go in PostgreSQL, which adds database writes to each booking attempt. Details are in D-45 to D-47.
- **Step:** 4 · **Status:** Active

### D-22 Vitest
- **Why:** fast TypeScript tests with little configuration.
- **Tradeoff:** a shorter history than Jest, and database tests still need a real PostgreSQL.
- **Step:** 1 · **Status:** Active

### D-23 Playwright
- **Why:** tests the booking flow in real browser engines, including phone-sized screens.
- **Tradeoff:** slower than unit tests and more prone to flaky failures, so only key flows are covered.
- **Step:** 4 · **Status:** Active

### D-24 GitHub Actions
- **Why:** runs the checks next to the code on every push to the main branches and on pull requests into them.
- **Tradeoff:** the workflow is specific to GitHub.
- **Step:** 1 · **Status:** Active

### D-25 Vercel
- **Why:** built for Next.js, with a preview for each pull request.
- **Tradeoff:** the free plan is for non-commercial use, so a real shop would need a paid plan, and some features are harder to move to another host.
- **Step:** 1 · **Status:** Active

## Data model

### D-26 Time is stored in UTC; working hours are shop-local
- **Decision:** instants (appointments, time off) are stored as `timestamptz` in UTC. Working hours are shop-local wall-clock times (`time`, meaning America/Toronto), so "9 am" stays 9 am across daylight saving. Step 3 converts them to UTC for each date.
- **Tradeoff:** hours must be converted to UTC for every date, which is why daylight saving has its own tests.
- **Step:** 2 · **Status:** Active

### D-27 Weekdays follow Luxon: 1 to 7, Monday = 1
- **Decision:** never 0 to 6.
- **Tradeoff:** it differs from JavaScript's 0 to 6.
- **Step:** 2 · **Status:** Active

### D-28 Breaks are gaps between working-hours rows
- **Decision:** a barber can have several working-hours rows on the same weekday (for example 09:00 to 12:00 and 13:00 to 18:00). There is no separate breaks table. Rows that touch or overlap (09:00 to 10:00 and 10:00 to 11:00) count as one period, so a service can run across them.
- **Step:** 2 · **Status:** Active

### D-29 Appointment status values
- **Decision:** `booked`, `cancelled`, `completed`, `no_show`. A `cancelled` or `no_show` slot reopens (D-93).
- **Step:** 2 · **Status:** Active

### D-30 Double booking is stopped by a PostgreSQL exclusion constraint
- **Decision:** `EXCLUDE USING gist (barber_id WITH =, tstzrange(starts_at, ends_at, '[)') WITH &&) WHERE (status <> 'cancelled')`, with the `btree_gist` extension. Ranges are half-open, so back-to-back bookings (10:00 to 10:30 and 10:30 to 11:00) are allowed.
- **Tradeoff:** the rule is hand-written SQL that Drizzle does not generate (`drizzle/0001_appointments_no_overlap.sql`).
- **Step:** 2 · **Status:** Replaced by D-93

### D-31 Walk-ins are appointments
- **Decision:** walk-ins are appointments with `source = 'walk_in'`, an optional customer and a free-text walk-in name for the barber day view. A check constraint requires an `online` appointment to have a customer. The same overlap rule protects walk-ins.
- **Step:** 2 · **Status:** Active

### D-32 Time off is checked under a barber row lock
- **Decision:** time off is not covered by the overlap rule, because it lives in another table. Step 3 checks it inside the booking transaction, after locking the barber's row (`SELECT ... FOR UPDATE`). Every transaction that adds or moves an appointment, or adds time off, takes this lock before it checks, so a booking and time off created at the same moment cannot both succeed unnoticed.
- **Tradeoff:** bookings for the same barber wait for each other, and a code path that skips the lock brings the race back. Time off over existing appointments is never silently allowed: the owner sees them before approving (D-94).
- **Step:** 3 · **Status:** Active

### D-33 One customer row per booking
- **Decision:** customers get one row per booking, with an index on lowercased email. Rows are never matched or overwritten by email. Revisit in version 2.
- **Tradeoff:** returning customers are not recognised.
- **Step:** 2 · **Status:** Active

### D-34 Money in integer cents, copied onto the appointment
- **Decision:** money is stored in integer cents. An appointment copies the price and end time when it is booked, so later edits to a service do not change existing bookings.
- **Tradeoff:** data is duplicated on purpose.
- **Step:** 2 · **Status:** Active

### D-35 UUID keys; deactivate, never delete
- **Decision:** UUID primary keys (`gen_random_uuid()`), `created_at` and `updated_at` on every table. Foreign keys restrict deletes. Services and barbers are deactivated, never deleted.
- **Tradeoff:** inactive rows accumulate.
- **Step:** 2 · **Status:** Active

### D-36 `barbers.user_id` is a nullable text column
- **Decision:** it references `user.id`, is unique and restricts deletes (migration `0008_staff_login`). The login tables use Better Auth's text ids, not UUIDs.
- **Step:** 2 · **Status:** Active

### D-37 Services have a `sort_order`
- **Decision:** `services.sort_order` (integer, not null, default 0) sets the order on the booking screen: lowest first, then by name. The seed sets Haircut 1, Beard trim 2, Haircut and beard trim 3, Kids cut 4. Migration `0004_services_sort_order`.
- **Why:** without it the services would come out alphabetical, with Beard trim first.
- **Tradeoff:** a migration, and on production a seed run to set the values after the migration. The checklist in `.github/pull_request_template.md` lists it.
- **Step:** 4 · **Status:** Active

### D-93 A no-show frees its time
- **Decision:** as D-30, but the exclusion constraint ignores `no_show` as well as `cancelled`: `WHERE (status NOT IN ('cancelled','no_show'))` (migration `0009`). Availability ignores both too.
- **Why:** the chair is empty, so the barber can take a walk-in in that time.
- **Tradeoff:** undoing a no-show is refused once something else fills the time. Hand-written SQL, as before.
- **Step:** 7 · **Status:** Active

## Booking rules

### D-38 Slots start every 15 minutes
- **Decision:** slots start every 15 minutes, on the quarter hour.
- **Tradeoff:** a fixed value. It would become a shop setting in a real product (C-03).
- **Step:** 3 · **Status:** Active

### D-39 Booking window: 1 hour to 30 days ahead
- **Decision:** customers book at least 1 hour and at most 30 days ahead. Walk-ins are not limited by this.
- **Step:** 3 · **Status:** Active

### D-40 "Any barber" picks the least busy free barber
- **Decision:** among the barbers who offer the service and are free, pick the one with the fewest appointments that day (cancelled ones not counted). Ties go by barber name. The barbers are tried one at a time in that order, each under its own row lock. If one turns out to be busy once locked (a booking or time off just landed), the next is tried. "Slot just taken" comes only when none is left.
- **Step:** 3 · **Status:** Active

### D-41 Reschedule updates the same appointment
- **Decision:** the private link stays the same. The new time follows the booking window. The price is kept unless the service changes (online it cannot, D-83).
- **Step:** 5 · **Status:** Active

### D-42 A repeat submit returns the first booking
- **Decision:** the booking form sends a one-time submission ID, stored on the appointment as a unique SHA-256 hash. A repeat gets the first booking's manage link back, so only the hash is kept: reading the database is not enough to replay a submission. A double tap or a retried request returns the first booking instead of a "slot just taken" message or, with "any barber", a second booking.
- **Step:** 3 · **Status:** Active

### D-43 A time that was never a slot is "time not offered"
- **Decision:** a time outside working hours, off the quarter hour, or outside the booking window gets "time not offered", not "slot just taken".
- **Why:** the message matches what happened. The step 4 time list shows only real slots, so customers see it only when a page is stale.
- **Step:** 3 · **Status:** Active

### D-83 A reschedule changes the time and barber only
- **Decision:** a customer can move a booking to another time or barber. The service, price and booked length stay, even if the service has been edited since. Another service means cancel and book again. If the service is no longer offered, the booking can only be cancelled.
- **Why:** it reuses the barber and time screens.
- **Tradeoff:** changing service takes two actions, and the old slot is given up first.
- **Step:** 5 · **Status:** Active

### D-94 Time off is requested by the barber and approved by the owner
- **Decision:** a barber's request is `pending` and closes no slots, so customers can still book. Only `approved` time off counts. The owner is emailed about each new request and approves or refuses it. A barber can withdraw a request; only the owner removes approved time off. The owner can enter time off for a barber (a sick call), or for themselves if they are a barber, approved at once. Approval saves nothing unless the owner was shown exactly the bookings it affects.
- **Why:** time off changes what customers were promised, so one person decides it.
- **Tradeoff:** even a short break needs approval. Bookings can land while a request waits. Until there is a sending domain (D-82) the owner gets the email only if their account uses the Resend account's address; the request shows in the app either way.
- **Step:** 7 · **Status:** Active

### D-95 The shop never cancels; it offers another barber
- **Decision:** approving time off cancels and moves nothing. Each affected online booking is emailed that the barber is not available, naming a barber who is free at the same time (ranked as in D-40), or asking for another time if nobody is. The customer accepts, picks something else or cancels by their private link. Until then the booking shows as needing a new barber. That state is worked out (booked, not started, overlapped by the barber's approved time off), never stored. The owner can move it to a free barber at the same time, after trying to reach the customer; a booking changed since the screen showed it is not moved. The offered barber is checked again before the email's first try. No reminder goes out meanwhile.
- **Why:** only the customer gives up a booking.
- **Tradeoff:** with no answer and nobody free, the booking stays and the customer finds out at the shop. The offered barber is not held. Removing the time off later sends no second email.
- **Step:** 7 · **Status:** Replaced by D-99

### D-96 No cut-off when the barber will be away
- **Decision:** such a booking can be changed or cancelled online until it starts, not 2 hours before. Keeping the same time also skips the booking window (D-39).
- **Why:** the shop caused the change, often at short notice. "Will be away" covers every cause in D-99.
- **Step:** 7 · **Status:** Active

### D-97 Walk-ins are for today, and can be removed
- **Decision:** staff add a walk-in for today, with a service that barber offers, an optional name and the service's price. Never over another appointment. Staff type the time as text. A form sent again with other details adds nothing and says what was saved. Outside working hours or during time off it asks first, then saves. A walk-in can be removed, which marks it `cancelled`; an online booking cannot be removed by staff.
- **Why:** the customer is already in the chair, and a mistake must not block the time.
- **Tradeoff:** phone bookings for a later day are not possible.
- **Step:** 7 · **Status:** Active

### D-99 A booking that no longer fits its barber is offered another
- **Decision:** a booked online appointment that has not started needs a new barber when approved time off overlaps it, its barber is inactive or no longer does the service, or it falls outside their working hours. It is worked out (`needsNewBarber` in `src/booking/queries.ts`), never stored. An owner change that causes this shows the affected bookings first and saves only if each was shown, under the barber's row lock (D-32). Each newly affected customer is emailed an offer, as D-95 did for time off: a barber free at the same time (ranked as in D-40), or a request to pick another time. They accept, pick something else or cancel by their private link, and the owner can move the booking. The shop never cancels. Deactivating a service is not a cause: its bookings stand, and can only be cancelled (D-83). If such a booking needs a new barber for another reason, nobody is offered and the email says to cancel or call. A new offer replaces an unsent one.
- **Why:** only the customer gives up a booking, whatever made the barber unable to do it.
- **Tradeoff:** with no answer and nobody free, the booking stays and the customer finds out at the shop. The offered barber is not held. Undoing the change sends no second email.
- **Step:** 8 · **Status:** Active

### D-100 Barber hours stay inside the opening hours
- **Decision:** each period the owner sets must lie inside one period of `OPENING_HOURS` (`src/lib/shop.ts`) for that weekday.
- **Why:** the home page shows those opening hours (D-77), so it stays truthful.
- **Tradeoff:** opening earlier or later for one barber needs a code change.
- **Step:** 8 · **Status:** Active

## Email

### D-79 Emails are queued in the database
- **Decision:** the booking, cancel or reschedule writes a row in `emails` in the same transaction, as do a time off request and its approval (D-94, D-95). It is sent after the response, and the daily job sends whatever is still waiting. A sender claims the row for 5 minutes and sends with an idempotency key, so it is not sent twice. An email is given up after 5 attempts or once the appointment has started; a used-up quota or a refused API key stops the run without counting an attempt. A row holds no address and no text.
- **Why:** a failed send never loses a booking, and nothing is forgotten if the server stops between the two.
- **Tradeoff:** a table to run, and a failed email waits up to a day (C-07 is the larger answer). A retry more than 24 hours after a send whose answer was lost could send a second copy.
- **Step:** 5 · **Status:** Active

### D-80 No customer-typed text in emails
- **Decision:** emails name the service, barber, time and price, never the customer's name.
- **Why:** the booking form is public and the address is not verified (D-07), so typed text could be used to send someone else's words from the shop.
- **Tradeoff:** no personal greeting.
- **Step:** 5 · **Status:** Active

### D-81 A cancel or reschedule is also emailed
- **Why:** the customer has proof of the change, and notices if someone else used their link.
- **Tradeoff:** more messages against the daily limit of the free plan.
- **Step:** 5 · **Status:** Active

### D-82 No sending domain yet
- **Decision:** emails go from Resend's `onboarding@resend.dev`, so they reach only the Resend account's own address. The screens do not depend on email: the confirmation page will link to the manage page.
- **Why:** the demo has no domain.
- **Tradeoff:** visitors get no email, and those sends are recorded as failed. Verifying a domain later needs DNS records and a new `EMAIL_FROM` (`docs/deploy.md`).
- **Step:** 5 · **Status:** Active

### D-85 An email stores where a booking moved from
- **Decision:** a "rescheduled" row in `emails` keeps the previous start time and barber.
- **Why:** the email says where the booking was, and the appointment is updated in place (D-41), so nothing else remembers it.
- **Tradeoff:** two columns that only one kind of email uses.
- **Step:** 5 · **Status:** Active

## Security and privacy

### D-44 The manage token is an HMAC, and only its hash is stored
- **Decision:** the token is HMAC-SHA256 of the appointment ID, keyed with a server secret of at least 32 random bytes (`MANAGE_TOKEN_SECRET`). The database stores only the token's SHA-256 hash, with a unique index, so a database leak cannot be used to change bookings. Reminders and retried emails can rebuild the link from the ID.
- **Tradeoff:** someone with both the secret and an appointment ID could forge a link, and changing the secret means rewriting the stored hashes and breaks links already sent.
- **Step:** 3 · **Status:** Active

### D-45 Rate limits are counted in PostgreSQL
- **Decision:** counts are kept in a table (`rate_limits`: scope, client hash, window start, count). Windows are fixed. The limits are 5 booking attempts per 10 minutes and 60 slot lookups per minute. Rows older than a day are deleted by the code that writes them.
- **Why:** serverless functions share no memory.
- **Tradeoff:** every attempt and every lookup is a database write. A client can spend its limit at the end of one window and again at the start of the next, so the ceiling over a short stretch is up to twice the limit.
- **Step:** 4 · **Status:** Active

### D-46 The client address comes from `x-forwarded-for`, only on Vercel
- **Decision:** the first value of the `x-forwarded-for` header, read only when the app runs on Vercel (`VERCEL` is set). Vercel's docs say it overwrites that header and does not forward outside values, to prevent spoofing. They say this about no other header, so no other header is read. Anywhere else the header is ignored and all requests share one key. The address is never stored or logged. The counter key is an HMAC-SHA256 of the scope and address, keyed with `RATE_LIMIT_SECRET` (at least 32 random bytes).
- **Tradeoff:** people behind one network address (an office, a mobile carrier) share a limit.
- **Step:** 4 · **Status:** Active

### D-47 The Turnstile token is checked on the server and fails closed
- **Decision:** the server posts the token to Cloudflare's `siteverify` and does not send the visitor's address. A token lasts 300 seconds and is meant to be used once, so the form renders a fresh widget after every attempt. If Cloudflare cannot be reached or answers with a fault, nothing is booked and the customer sees the generic error. Cloudflare's test keys accept a dummy token, so in production (`VERCEL_ENV` is `production`) a test secret or test site key makes the server refuse every booking. This depends on Vercel exposing `VERCEL_ENV` to the app (a project setting, on by default; see `docs/deploy.md`).
- **Tradeoff:** the response's `hostname` is not compared. The widget only renders on the hostnames listed for its site key, and Preview URLs change with every branch.
- **Step:** 4 · **Status:** Active

### D-48 The app connects as a limited database role
- **Decision:** the app connects with a role that can read and write rows, granted table by table, but cannot change the schema. Only migrations use the owner role, so a leaked app connection string cannot drop the tables or the overlap rule.
- **Tradeoff:** every new table or kind of write needs a grant in a migration and a change to `src/db/app-role.db.test.ts`.
- **Step:** 2 · **Status:** Active

### D-49 Error logging holds no personal data
- **Decision:** server errors are logged without personal data. `src/lib/log-error.ts` logs only an error's type and Postgres code.
- **Step:** 4 · **Status:** Active

### D-50 Database errors leave `createBooking` with only the Postgres code
- **Decision:** Drizzle's message lists the query parameters, and Postgres' detail can quote row values, and both can hold the customer's name and email. So any database error leaves `createBooking` as a plain error with only the Postgres code.
- **Tradeoff:** less detail when debugging, so the code and the call site are what we get.
- **Step:** 3 · **Status:** Active

### D-51 Deletion on request anonymizes the customer
- **Decision:** the owner anonymizes the customer's details: the name becomes "Deleted customer", the email empty and the phone null. Appointment rows stay, because foreign keys restrict deletes. When it is allowed is D-101.
- **Step:** 8 · **Status:** Replaced by D-103

### D-52 The confirmation link is the only key to a booking
- **Decision:** the page at `/book/confirmed/<token>` finds the booking by the token's hash. It sends `Cache-Control: no-store`, `Referrer-Policy: no-referrer` and `X-Robots-Tag: noindex`, loads no third-party scripts (Turnstile does not load there), and shows the same generic not-found page for an unknown token.
- **Tradeoff:** the token is in the URL, so it appears in browser history and in Vercel's request logs, which record URL paths (`docs/deploy.md`, "Logs and private links"). A short-lived cookie would avoid that, but step 5 would replace it.
- **Step:** 4 · **Status:** Active

### D-86 Staff login has no public auth endpoints
- **Decision:** Better Auth is called only from server code. `/api/auth/[...all]` is not mounted, and sign-up is also turned off.
- **Why:** there is no sign-up, reset or admin endpoint to lock down.
- **Tradeoff:** Better Auth's rate limit does not run for server calls (D-90), and its browser client cannot be used. A session lasts 7 days from signing in and is not extended.
- **Step:** 6 · **Status:** Active

### D-87 The owner is made by a script; barbers by the owner
- **Decision:** `pnpm staff:owner` creates the owner with the database owner's connection. The owner creates a barber's login, resets its password or deletes it. Everyone changes their own password. A generated password (16 characters in groups of four, without look-alikes such as 0 and O) is shown once and nothing is emailed. Deleting also sets the barber inactive, so they cannot be booked; the barber row and appointments stay (D-35), and the upcoming ones are listed. Customers with online bookings are offered another barber (D-99), and walk-ins are handled by hand. The list can be opened again from Staff accounts while that barber is hidden and has no login. A new login for that barber makes them bookable again.
- **Why:** there is no email domain (D-82), so no invitation or reset link can be sent. A barber who forgets a password asks the owner, who resets it from Staff accounts. An owner who forgets theirs runs `pnpm staff:owner --reset`.
- **Tradeoff:** the owner knows a barber's password until the barber changes it, and nothing forces the change. Upcoming appointments of someone who left still get reminders until they are changed.
- **Step:** 6 · **Status:** Active

### D-88 A database trigger keeps the app away from owners
- **Decision:** triggers on `user` and `account` refuse the app's role any insert, change or delete of an owner, except saving a new password hash. The app also has no UPDATE on `user`, so no role changes at run time.
- **Why:** a bug or a leaked app connection string cannot add or remove an owner.
- **Tradeoff:** hand-written SQL that Drizzle does not know about. The password exception means someone holding the app's connection string could overwrite the owner's password hash.
- **Step:** 6 · **Status:** Active

### D-89 Roles are a column, checked on every request
- **Decision:** `user.role` is `owner` or `barber` (default `barber`, which Better Auth requires of a column it does not write). A barber is linked through `barbers.user_id`; without that link they can sign in but see "No access yet" and no schedule. Every page and action checks for itself; there is no `proxy.ts` and no session cache. Better Auth's admin plugin is not used.
- **Why:** a deletion or reset applies on the next request.
- **Tradeoff:** each staff request reads the database.
- **Step:** 6 · **Status:** Active

### D-90 Staff sign-in is rate limited and logs nothing
- **Decision:** 10 sign-in attempts and 10 password changes per 10 minutes per client, counted as in D-45. A wrong email and a wrong password give the same answer. Better Auth's logger and telemetry are off, and no IP address is stored with a session.
- **Why:** Better Auth's messages can hold email addresses.
- **Tradeoff:** its warnings are lost too. The browser's user agent is still stored with a session.
- **Step:** 6 · **Status:** Active

### D-91 Staff pages move by full page loads
- **Decision:** links between staff pages are plain `<a>`, not `next/link`, and signing in or out loads the next page fresh.
- **Why:** with Cache Components a client-side navigation keeps the screen that was left, so Back showed a stale account list or brought a new password back.
- **Tradeoff:** each staff page loads in full, which is slower than a client-side navigation.
- **Step:** 6 · **Status:** Active

### D-92 The login row is locked while a password is used or changed
- **Decision:** sign-in and password change run Better Auth inside one transaction that first locks the person's `account` row. Reset and deletion take the same row.
- **Why:** without it, a sign-in that had checked the old password could keep its session after a reset, a password change could overwrite one, and a failed change could be half saved.
- **Tradeoff:** a database connection is held while the password is checked, and Better Auth is set up again for each of these requests.
- **Step:** 6 · **Status:** Active

### D-98 Staff see a phone number, and an email only when there is none
- **Decision:** the day view shows the customer's name and phone. The email address is shown only to the owner, on a booking that needs a new barber and has no phone number.
- **Why:** phone is optional, and that booking still has to be reached.
- **Step:** 7 · **Status:** Active

### D-101 Details are deleted only when no visit is left to come
- **Decision:** the owner finds a customer by email, and every customer row with that email (lower case) is anonymized together (D-33, D-51). It is refused while any of them has a booked visit that has not ended. Their unsent emails are skipped. Walk-in names are not covered.
- **Why:** an upcoming visit needs a way to reach the customer, and staff cannot cancel it for them (D-99).
- **Tradeoff:** the customer cancels first, or waits until after the visit. Sends already made stay in Resend's logs, and an email being sent at that moment still arrives. A booking made with the same email during the erasure counts as a new one.
- **Step:** 8 · **Status:** Replaced by D-103

### D-103 Customers' details are erased 30 days after the visit
- **Decision:** the daily job (D-20) erases the details of every appointment that ended more than 30 days ago (`RETENTION_DAYS`), whatever its status. An online booking's name becomes "Deleted customer", the email empty and the phone null. A walk-in's name is removed. The visit stays. The booking form says so. There is no screen for erasing on request.
- **Why:** less personal data is kept, and nobody has to ask. Each booking has its own customer row (D-33), so nothing is lost for a later booking.
- **Tradeoff:** a customer who asks sooner cannot be erased in the app before the 30 days are up, and an older visit cannot be traced to a person. The job runs only in production, so elsewhere it has to be called by hand. Resend's logs and Neon's restore history keep copies for a while.
- **Step:** 8 · **Status:** Active

### D-104 No page can be framed
- **Decision:** every page sends `Content-Security-Policy: frame-ancestors 'none'`, `X-Frame-Options: DENY` and `X-Content-Type-Options: nosniff`, and no `X-Powered-By`.
- **Why:** another site cannot lay the staff buttons, or a customer's cancel button, under its own.
- **Tradeoff:** the shop cannot embed the booking form in another website. There is no full content security policy: scripts and styles are not restricted.
- **Step:** 9 · **Status:** Active

### D-105 Failed queries are stripped from the server log
- **Decision:** `src/instrumentation.ts` wraps `console.error` when the server starts. A database query error, also one wrapped in another error, is logged as "Database query failed", its Postgres code and Next's error id.
- **Why:** Next.js logs a page that fails to load by itself, past `log-error.ts` (D-49). Drizzle's error holds the query and its values.
- **Tradeoff:** no query or stack trace for database failures in the logs. It covers database errors only, and relies on Next.js logging through `console.error`; an end-to-end test reads the server's output to catch a change.
- **Step:** 9 · **Status:** Active

## Booking screens

### D-53 One check for the time list and the booking
- **Decision:** the time list and `createBooking` both use `isSlotFree`, so a time that is shown is a time the booking accepts. The list is read only and takes no lock, so a shown time can still be taken first: the booking checks again and answers "slot just taken".
- **Tradeoff:** a customer can pick a time that has just gone.
- **Step:** 4 · **Status:** Active

### D-54 A retry after a lost answer is compared with the first booking
- **Decision:** the server compares the retry with the first booking (service, time, barber, name, email, phone). If anything differs, the form says so and lets the customer open the earlier booking or book the new time as well.
- **Tradeoff:** more code and tests than a client-side check, but no personal data goes back to the browser.
- **Step:** 4 · **Status:** Active

### D-55 Choice cards advance with a Continue button
- **Why:** a mis-tap never moves the customer on, and screen readers get a clear action.
- **Tradeoff:** one more tap per step.
- **Step:** 4 · **Status:** Active

### D-56 A week strip for the date, with no availability marks
- **Decision:** seven day buttons with previous and next week arrows. It never marks days that have free times.
- **Why:** it fits 360 px and keeps the times in view. Marking free days would need availability for 30 days at once.
- **Tradeoff:** the customer learns a day is empty only after choosing it, and a day three weeks away takes more taps.
- **Step:** 4 · **Status:** Active

### D-57 Times are a grouped list
- **Decision:** morning, afternoon and evening groups (evening from 5 pm), one full-width row per time.
- **Why:** readable at 360 px and at 200% zoom.
- **Tradeoff:** a grid is faster on desktop.
- **Step:** 4 · **Status:** Active

### D-58 One `/book` route with a history entry per step
- **Decision:** the booking flow is one route, `/book`, with four steps: service, barber, date and time, details. The confirmation is not a numbered step. Each step pushes a history entry, so browser Back goes one step and the details are kept.
- **Tradeoff:** more code than keeping the steps in plain state, where Back would leave the flow.
- **Step:** 4 · **Status:** Active

### D-59 The server decides the date
- **Decision:** today, the first and last bookable day and the booking window come from the server's clock in America/Toronto. The browser only formats times it was given, with an explicit zone.
- **Tradeoff:** the page needs the server's `now`, and Luxon is in the browser bundle.
- **Step:** 4 · **Status:** Active

### D-60 Turnstile runs in interaction-only mode, from Cloudflare's script
- **Decision:** loaded with `next/script`, with no package. The slot takes no space while the widget is invisible and opens when Cloudflare shows a challenge. Pressing Book before the token arrives waits up to 15 seconds, then shows the bot-check alert.
- **Tradeoff:** a third-party script, and booking fails closed without it.
- **Step:** 4 · **Status:** Active

### D-61 An unavailable service or barber is hidden on the client
- **Decision:** the customer sees a warning alert and goes back to step 1 (service) or step 2 (barber), with the details kept.
- **Why:** an earlier version refreshed the page data with `router.refresh()`. In CI the refresh raced with the step change and reloaded the whole page, which lost the form.
- **Tradeoff:** other server-side changes are not picked up until the next load.
- **Step:** 4 · **Status:** Active (replaces the first version, which used `router.refresh()`)

### D-62 "Any barber" is first and pre-selected
- **Why:** it gives the most available times. The confirmation names the barber who was assigned.
- **Step:** 4 · **Status:** Active

### D-63 An unknown confirmation token returns status 200
- **Decision:** the generic not-found page with HTTP 200, and `noindex`.
- **Why:** under Cache Components a request-time lookup cannot change the status after the page shell is sent.
- **Tradeoff:** a real 404 would need a database check in a proxy, which was not built.
- **Step:** 4 · **Status:** Active

### D-64 The shop's name, phone and address live in one constant
- **Decision:** `src/lib/shop.ts`. The confirmation shows the shop's address and phone, and tells the customer to save the page, which links to the manage page.
- **Why:** one place to change them. The page does not promise an email, because visitors to the demo get none (D-82).
- **Step:** 4 · **Status:** Active

### D-65 Light theme only in version 1
- **Tradeoff:** no dark mode.
- **Step:** 4 · **Status:** Active

### D-76 The home page is about booking and visiting
- **Decision:** `/` has the Book button, open or closed, hours, address and phone. It lists no services or barbers. Times across the app are written "am" and "pm".
- **Why:** the booking flow shows services and barbers one tap later.
- **Tradeoff:** prices are not visible until the customer starts booking.
- **Step:** Before 5 · **Status:** Active

### D-77 Shop opening hours are a constant in code
- **Decision:** `OPENING_HOURS` in `src/lib/shop.ts`. The home page shows it, and the seed builds every barber's working hours from it.
- **Why:** simple, and the home page needs no database.
- **Tradeoff:** editing barber hours (step 8) will not change the home page, and there are no holiday closures.
- **Step:** Before 5 · **Status:** Active

### D-78 Open or closed is worked out on the server per request
- **Decision:** only the status is rendered per request, inside a Suspense boundary. The rest of the page is prerendered.
- **Why:** the status is in Toronto time whatever the visitor's clock says.
- **Tradeoff:** a tab left open shows the status from when it loaded.
- **Step:** Before 5 · **Status:** Active

### D-84 The manage page has a rate limit and no bot check
- **Decision:** `/book/manage/<token>` is protected like the confirmation page: not cached or indexed, no Referer, no third-party scripts. Cancel and reschedule share a limit of 10 attempts per 10 minutes per client. The slot list learns which booking is moving from a request header, not the URL.
- **Why:** the link is the customer's key (D-52). Turnstile would load another company's script on that page, and a token in a URL ends up in logs.
- **Tradeoff:** a script holding a real link is held back only by the limit.
- **Step:** 5 · **Status:** Active

## Database changes, testing and delivery

### D-66 Schema changes go only through migrations
- **Decision:** never use `drizzle-kit push`.
- **Step:** 1 · **Status:** Active

### D-67 No drift
- **Decision:** `pnpm db:generate` produces no changes after the overlap migration, unless `schema.ts` was edited on purpose.
- **Step:** 2 · **Status:** Active

### D-68 Releases go through CI and deploy hooks
- **Decision:** Vercel does not deploy `development` or `master` by itself. After the checks pass, CI applies migrations to that branch's database and then triggers the deployment through a deploy hook. `production` also waits for a manual approval.
- **Tradeoff:** GitHub holds the owner connection strings, and a broken workflow stops deployments until it is fixed. See `docs/deploy.md`.
- **Step:** 1 · **Status:** Active

### D-69 Migrations by hand only against `development`
- **Decision:** migrations can also be run from a computer against the Neon `development` branch while working on them. `production` gets them only through a release.
- **Step:** 2 · **Status:** Active

### D-70 Database tests use only a local database
- **Decision:** tests that need a database use a local or CI Postgres 18 through `TEST_DATABASE_URL` only, and refuse any host other than localhost. See `docs/testing.md`.
- **Why:** they can never touch Neon.
- **Tradeoff:** they need Docker locally.
- **Step:** 2 · **Status:** Active

### D-71 End-to-end tests run a production build against their own database
- **Decision:** `pnpm test:e2e` recreates `barbershop_e2e` before every run, builds the app, and runs it on port 3100. It never reuses a running server.
- **Tradeoff:** a slower start, and the build still downloads fonts, so it needs internet.
- **Step:** 4 · **Status:** Active

### D-72 Cloudflare is stubbed in end-to-end tests, with no switch in production code
- **Decision:** a Playwright route replaces Cloudflare's script in the browser, and a small file loaded through `NODE_OPTIONS` answers `siteverify` on the server. Nothing under `src/` knows about the stub.
- **Why:** no test calls Cloudflare, so the suite needs no account and no internet for that call, and production code has no test path.
- **Tradeoff:** the real Cloudflare call is not exercised by any test.
- **Step:** 4 · **Status:** Active

### D-73 End-to-end tests have no retries
- **Why:** a test that passes on a second try hides a real problem. Failed tests keep a trace and a screenshot.
- **Tradeoff:** a single network hiccup fails the run, so a failure must be understood.
- **Step:** 4 · **Status:** Active

### D-74 Accessibility: axe on the main screens, plus a manual pass
- **Decision:** axe runs on the main screens and the error states (`@axe-core/playwright`, a dev dependency only), and the same tests check for sideways scrolling at 320 px, the width WCAG 2.1 reflow asks for. Step 9 added a scripted keyboard walk of the screens, run once.
- **Tradeoff:** axe finds only part of the problems, so a keyboard and screen-reader pass stays manual.
- **Step:** 4 · **Status:** Active

### D-75 One branch and one pull request per build step
- **Decision:** branched from `development`, opened into `development`. Production is `master`, updated only by a pull request from `development`. Merging is the owner's action.
- **Tradeoff:** more branches to manage, and a step that depends on an unmerged one waits.
- **Step:** 1 · **Status:** Active

### D-102 The seed only adds what is missing
- **Decision:** a rerun of `pnpm db:seed` inserts missing services and barbers, and gives services and hours only to barbers it has just made. It never overwrites.
- **Why:** the owner edits these now (step 8).
- **Tradeoff:** a changed seed value does not reach an existing database.
- **Step:** 8 · **Status:** Active

## Considered, not chosen

This is a thought exercise, not part of the plan: the stack above stays as decided. It assumes a large company sells the product to many shops, with paying customers, uptime promises and several engineering teams. That changes the priority from low cost and simplicity to reliability, security and support.

### C-01 A managed identity provider for login
- **Option:** Auth0, WorkOS or Amazon Cognito instead of Better Auth in our database. It brings multi-factor login, single sign-on for chains, breach protection and compliance reports.
- **Tradeoff:** a fee that grows with users, less control over the login screens and data, and a hard migration if we leave.

### C-02 Many shops
- **Option:** every shop's rows carry a tenant ID, enforced by PostgreSQL row-level security as well as by the app. Each shop has its own time zone, replacing the fixed America/Toronto.
- **Tradeoff:** every query and test must account for tenants. A database per shop isolates better but is much harder to migrate and run.

### C-03 Booking rules per shop
- **Option:** slot spacing, booking window and the cancellation cut-off become shop settings instead of fixed values (D-38, D-39, D-05).
- **Tradeoff:** more combinations to build and test.

### C-04 A highly available database
- **Option:** a paid, highly available PostgreSQL (for example Amazon Aurora or a paid Neon plan) with standby copies, point-in-time recovery and tested restores.
- **Tradeoff:** higher cost and more setup.

### C-05 Hosting on a major cloud
- **Option:** containers on a major cloud (for example AWS), or an enterprise Vercel plan, chosen for uptime promises, private networking and data residency.
- **Tradeoff:** containers give control and steadier costs at scale, but need people to run them.

### C-06 A separate API
- **Option:** a separate, versioned API service once there are mobile apps or partner integrations.
- **Tradeoff:** more deployments and contracts to maintain. Until then, one Next.js app is still reasonable.

### C-07 A job queue
- **Option:** a queue with workers (for example Amazon SQS, or a service such as Inngest) instead of a daily cron, so emails retry within minutes and reminders go out in each shop's time zone.
- **Tradeoff:** jobs can run twice, so each one must be safe to repeat.

### C-08 High-volume messaging
- **Option:** a high-volume email provider and an SMS provider (for example Amazon SES and Twilio), with bounce handling and consent records.
- **Tradeoff:** cost per message and more rules to follow.

### C-09 Payments for many shops
- **Option:** Stripe Connect, so each shop receives its own deposits and payouts.
- **Tradeoff:** onboarding, refunds and disputes become product work.

### C-10 A secrets manager with rotation
- **Option:** scheduled rotation, and versioned keys for emailed links so a key can change without breaking links already sent (D-44).
- **Tradeoff:** more setup, and old keys must be kept until their links expire.

### C-11 A firewall and a shared counter store
- **Option:** a web application firewall, with rate-limit counts in a store such as Redis instead of PostgreSQL (D-45).
- **Tradeoff:** another service, and strict rules can block real customers.

### C-12 Central monitoring
- **Option:** central logs, metrics, tracing and on-call alerts (for example Datadog or Sentry), with personal data removed.
- **Tradeoff:** log volume gets expensive.

### C-13 A heavier release process
- **Option:** a staging environment, infrastructure as code (for example Terraform), feature flags and load tests.
- **Tradeoff:** safer releases, but a slower path for small changes.

### C-14 Privacy and compliance work
- **Option:** audit logs, data export and deletion, retention rules, and audits such as SOC 2 to meet customer and legal requirements (PIPEDA, GDPR).
- **Tradeoff:** ongoing process work, not only code.
