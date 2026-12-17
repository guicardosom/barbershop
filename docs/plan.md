# Barbershop booking system plan

Last updated: Dec 17, 2026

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
| Appointment   | barber, service, customer, start, end, status, price, manage token |

A PostgreSQL exclusion constraint on barber and time range enforces F4 in the database. It goes in as a hand-written SQL migration, since the ORM does not generate it.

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
