# Barbershop booking system plan

Last updated: Dec 18, 2026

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
| Quality       | Automated tests for availability and double booking, run on every push                     |
| Monitoring    | Error logging without personal data                                                        |

## Tech stack and data model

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
| Email                | An email service such as Resend                                                   |
| Bot protection       | Cloudflare Turnstile and rate limits on the booking form                          |
| Testing              | Vitest, Playwright                                                                |
| Delivery             | GitHub Actions and Vercel (free plan, demo only)                                  |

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

### Data model decisions

Decided before building step 2.

- **Time.** Instants (appointments, time off) are stored as `timestamptz` in UTC. Working hours are shop-local wall-clock times (`time`, meaning America/Toronto), so "9 am" stays 9 am across daylight saving. Step 3 converts them to UTC for each date.
- **Weekdays** use Luxon's convention: 1 to 7, Monday = 1. Never 0 to 6.
- **Breaks** are gaps between working hours. A barber can have several working-hours rows on the same weekday (for example 09:00–12:00 and 13:00–18:00). No separate breaks table.
- **Appointment status:** `booked`, `cancelled`, `completed`, `no_show`. The exclusion constraint ignores only `cancelled`, so a cancelled slot reopens.
- **Overlap rule:** `EXCLUDE USING gist (barber_id WITH =, tstzrange(starts_at, ends_at, '[)') WITH &&) WHERE (status <> 'cancelled')`, with the `btree_gist` extension. Ranges are half-open, so back-to-back bookings (10:00–10:30 and 10:30–11:00) are allowed.
- **Walk-ins** are appointments with `source = 'walk_in'`, an optional customer and a free-text walk-in name for the barber day view. A check constraint requires an `online` appointment to have a customer. The same overlap rule protects walk-ins.
- **Time off** is not covered by the overlap rule, because it lives in another table. Step 3 checks it inside the booking transaction. A booking and time off created at the same moment can still both succeed. This small race is accepted for the demo. In step 7, when a barber adds time off over existing appointments, the app must warn and ask what to do, never silently allow it.
- **Manage token:** at least 32 random bytes, sent only in the customer's link. The database stores only its SHA-256 hash, with a unique index, so a database leak cannot be used to change bookings.
- **Customers:** one row per booking, with an index on lowercased email. Rows are never matched or overwritten by email. Revisit in version 2.
- **Money** is stored in integer cents. An appointment copies the price and end time when it is booked, so later edits to a service do not change existing bookings.
- **Keys and history:** UUID primary keys (`gen_random_uuid()`), `created_at` and `updated_at` on every table. Foreign keys restrict deletes; services and barbers are deactivated, never deleted.
- **Linked user:** `barbers.user_id` is a nullable text column. Its foreign key to the login tables is added in step 6.
- **Later steps:** email retry and reminder fields are added in step 5.
- **Migrations** run only against the Neon `development` branch from a computer. The Neon default branch, `production`, gets them only after testing.
- **Tests** that need a database use a local or CI Postgres 18 through `TEST_DATABASE_URL` only, and refuse any host other than localhost. See `docs/testing.md`.

## Build order and decisions

Build one working slice at a time and deploy early.

1. Setup: repository, app, database, automated tests on GitHub, a blank page deployed
2. Data model: tables, the double-booking rule, and seed data for the made-up shop
3. Availability and booking logic, tested for double booking, time off and daylight saving, with no screens yet
4. Customer booking screens: guest booking, phone first (first demo)
5. Emails: confirmation, the cancel and reschedule link, and the daily reminder
6. Staff login with barber and owner roles
7. Barber day view: walk-ins, time off, marking visits done or no-show
8. Owner management: services, barbers and working hours
9. Final polish: accessibility check, README, screenshots, case study

Each step ends with something working and deployed. Accessibility is checked on every screen as it is built.

All version 1 decisions are made:

- [x] Guests book without accounts
- [x] Customers pay in the shop in version 1; deposits stay in version 2
- [x] The shop’s name, services, prices and hours are made up
- [x] Customers can cancel or reschedule online until 2 hours before the appointment
- [x] One service or one combo per booking
- [x] Next.js as one full-stack app
- [x] Vercel and Neon on free plans for the demo; move to a paid plan if a real shop uses it
- [x] One reminder email each morning for the next day’s appointments
- [x] No one-time codes: bot check and rate limits for guests, passwords for staff
- [x] Drizzle for database access
- [x] Better Auth for staff login
