# Barbershop booking system plan

Last updated: Dec 26, 2026

## Goal and users

Customers of a barbershop book a haircut online in under a minute, and the shop never gets double-booked. This is a portfolio demo for a made-up shop with one location and several barbers.

| User     | What they need                                        | Login                             |
|----------|-------------------------------------------------------|-----------------------------------|
| Customer | Book, cancel or reschedule from a phone               | None (guest, with a private link) |
| Barber   | See the day’s schedule, request time off, add walk-ins, mark no-shows | Yes               |
| Owner    | Approve time off, manage services, prices, barbers, hours and reports | Yes               |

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
| F8  | Restrict barbers to their own schedule and give the owner full access; the owner creates, resets and deletes barber logins, and staff change their own password |
| F9  | Let barbers add walk-ins, request time off and mark done or no-show; the owner approves time off, and the shop never cancels a booking: affected customers are offered another barber |
| F10 | Let the owner create, edit and deactivate services and barbers, and set hours                                      |

## Non-functional requirements

These targets set the quality bar for the demo.

| Area          | Target                                                                                     |
|---------------|--------------------------------------------------------------------------------------------|
| Mobile        | Every customer screen works at 360 px width                                                |
| Speed         | Available slots load in under 1 second                                                     |
| Security      | HTTPS, hashed passwords, role checks on the server, rate limits and a bot check on booking |
| Privacy       | Collect only contact details needed for booking; erase it 30 days after the visit          |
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

Each technology is a recorded decision with its reasons and tradeoffs: see `docs/decisions.md`, "Stack" (D-09 to D-25).

## Data model

| Table         | Key fields                                                         |
|---------------|--------------------------------------------------------------------|
| Service       | name, duration, price, active                                      |
| Barber        | name, linked user, active                                          |
| BarberService | barber, service                                                    |
| WorkingHours  | barber, weekday, start, end                                        |
| TimeOff       | barber, start, end, reason, status                                 |
| Customer      | name, email, phone                                                 |
| Appointment   | barber, service, customer (optional), walk-in name, source, start, end, status, price, manage token hash |
| Email         | appointment or time off request, kind, start, status, attempts, previous start and barber, proposed barber    |
| User, Session, Account, Verification | staff logins (Better Auth): name, email, role, sessions, password hash |

A PostgreSQL exclusion constraint on barber and time range enforces F4 in the database. It goes in as a hand-written SQL migration, since the ORM does not generate it.

## Decisions

All decisions, with their tradeoffs, are in `docs/decisions.md`. The build order below applies them. What was considered but not chosen, for a larger product, is in the same file under "Considered, not chosen".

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

### Step 4: Customer booking screens (first demo) (done)

1. Service list, barber choice, date and time, then name, email and optional phone (F1, F5).
2. Confirmation screen, and a "slot just taken" path back to the times.
3. Turnstile, rate limits and error logging. Before a booking is attempted, the server action counts the attempt (5 per 10 minutes per client) and then checks the Turnstile token with Cloudflare, in that order, so a script cannot use up Cloudflare checks. Any answer other than "success" means no booking. Slot lookups are limited to 60 a minute per client. In production the server refuses every booking if the Turnstile secret (or site key) is one of Cloudflare's test keys. See `docs/decisions.md`, D-45 to D-47.
4. End-to-end tests with Playwright: a full booking at 360 px, browser Back going one step, the dates and times with the browser in another time zone, every recovery and bot-check screen, and axe checks on the main screens and error states. They run against their own database and stub Cloudflare, so no test calls it (the build still downloads the Google fonts; see `docs/testing.md`).

### Before step 5: home page (done)

1. Replace the placeholder page with the shop's front door: a "Book an appointment" button, whether the shop is open, its hours, address and phone (`docs/design/00-home*.png`).
2. Check it at 360 px and on a desktop, with axe in the end-to-end tests.

### Step 5: Emails, cancel and reschedule (done)

1. Verify a sending domain in Resend. Deferred: there is no domain yet (D-82).
2. Add the email retry and reminder fields.
3. Send the confirmation right after booking. A failed send never loses the booking (F6).
4. Build the private-link page to cancel or reschedule, up to 2 hours before (F7).
5. Add the daily Vercel Cron job for reminders and retries, callable only by the scheduler.

### Step 6: Staff login (done)

1. Set up Better Auth and add the foreign key from `barbers.user_id`.
2. Create the owner's account with a script, with no public sign-up.
3. Check roles on the server: barbers see only their own schedule, the owner sees everything (F8).
4. The owner creates a login for a barber, resets its password or deletes it. Deleting also stops online bookings for that barber and lists what is still booked with them.
5. Staff change their own password. A new password from the owner is shown once on screen; nothing is emailed.
6. Screens: sign in, a simple staff page, barber accounts and change password.

### Step 7: Barber day view (done)

1. Show a day's appointments, today first.
2. Add walk-ins for today, and remove one added by mistake.
3. Barbers request time off; the owner is emailed and approves or refuses. Approval takes the same barber row lock as booking.
4. The shop never cancels: affected customers are offered another barber and answer by their private link. The owner can move a booking that got no answer.
5. Mark visits done or no-show (F9).
6. Screens: day view, walk-in, time off, the manage page's offer and the two new emails.

Done, with designs 14 to 16 (D-93 to D-98). A time off with times is one block, from a time on the first day to a time on the last.

### Step 8: Owner management (done)

1. Create, edit and deactivate services and barbers (F10).
2. Set which services each barber offers, and their working hours.
3. Erase customers' details 30 days after each visit, from the daily job (D-103).
4. A change that leaves a booking without its barber offers the customer another (D-99).

Built: the rules in `src/owner/`, the screens in `src/app/staff/` (designs 17 and 18; the customer screens of design 19 were removed, D-103).

### Step 9: Final polish (done)

1. Check accessibility across the whole app (WCAG 2.1 AA).
2. Finish the README, screenshots and case study.

Done: the checks of D-74, at 320 px too; framing headers (D-104); an error page; the README and `docs/case-study.md`. Not done: a pass with a screen reader.
