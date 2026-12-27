# Architecture

Last updated: Dec 26, 2026 (through step 9)

A map of the code: what lives where, and how a request moves through it. It holds no reasons and no instructions, so it does not repeat the other docs. The reasons are in `docs/decisions.md`, and IDs like D-32 below point to them. Each fact lives in one place:

| For | Read |
|-----|------|
| Requirements and the build order, with each step's status | `docs/plan.md` |
| Every decision, with its reason and tradeoff | `docs/decisions.md` |
| Releases, environment variables, Turnstile setup, logs and private links | `docs/deploy.md` |
| Running and understanding the tests | `docs/testing.md` |
| Shop details and the design files | `docs/brand.md` |
| Commands and local setup | `README.md` |

## What exists today

All nine steps of the build order in `docs/plan.md` are done. Customers book, cancel and reschedule without an account; staff work under `/staff`.

```mermaid
flowchart LR
  Browser["Browser: BookingFlow"]
  Slots["GET /api/slots"]
  Action["submitBooking (server action)"]
  Conf["/book/confirmed/[token]"]
  Guard["guardBooking: rate limit, then bot check"]
  Rules["src/booking: listSlots, createBooking"]
  CF["Cloudflare Turnstile"]
  DB[("PostgreSQL on Neon")]
  Browser --> Slots
  Browser --> Action
  Browser --> Conf
  Slots --> Rules
  Action --> Guard
  Guard --> CF
  Guard --> DB
  Action --> Rules
  Rules --> DB
  Conf --> DB
```

## Layout

```
src/
  db/            Schema, seed, the pooled connection, test guards
  booking/       Booking rules: slots, assignment, the booking transaction, input, tokens
  email/         The email queue, rendering and sending
  auth/          Staff login, roles and accounts
  owner/         The owner's services, barbers and hours
  lib/           Rate limit, client address, Turnstile check, health, logging, base URL, shop details and hours
  app/
    page.tsx     Home page
    _home/       Its status line and drawing
    error.tsx    The page for an unexpected failure
    staff/       Staff screens; shared parts in _components/, server actions in _actions/
    api/slots/   GET route: free start times for one day
    api/health/  Health check
    api/cron/emails/          The daily email job
    book/        The booking screens (one route) and the server action
    book/confirmed/[token]/   The private confirmation page
  components/    Header and small UI parts
drizzle/         SQL migrations 0000 to 0010
e2e/             Playwright tests and their support code
docs/            Plan, deploy, testing, brand, this file, design images
```

The rules live in `src/booking/` as plain functions that take their dependencies (database, clock, secret) as arguments. Pages, the route handler and the server action only translate between HTTP and those functions, so the rules are tested without a browser or a web server.

## Data (`src/db/`)

- `schema.ts`: thirteen tables (`services`, `barbers`, `barber_services`, `working_hours`, `time_off`, `customers`, `appointments`, `rate_limits`, `emails`, and Better Auth's `user`, `session`, `account`, `verification`). Field details are in `docs/plan.md`, "Data model". Why it is shaped this way: `docs/decisions.md`, "Data model" (D-26 to D-37).
- Two migrations are hand-written: `0001` (the overlap constraint) and `0002` (the limited role). `0005`, `0006` and `0008` are generated and carry hand-added grants; `0008` also adds the triggers that protect owners (D-88), and `0009` replaces the overlap constraint so a no-show frees its time (D-93). `0010` is hand-written grants for owner management.
- `index.ts`: a Drizzle client over one small `pg` pool, reused across hot reloads in development.
- `seed.ts`: inserts the shop's reference data with fixed ids, adding only what is missing (D-102).
- `test-db.ts`, `test-db-guard.ts`, `db-target.ts`: keep tests on a local database and show which Neon host a migration would change.

## Booking rules (`src/booking/`)

| File | Role |
|------|------|
| `config.ts` | Shop zone, 15-minute spacing, 1-hour lead, 30-day horizon |
| `availability.ts` | Pure free-slot calculation. No database and no clock: `now` is passed in |
| `assign.ts` | Order in which barbers are tried for "Any barber" |
| `slots.ts` | `listSlots`: free start times for one day. Read only |
| `create-booking.ts` | `createBooking`: the booking transaction |
| `change-booking.ts` | `cancelBooking` and `rescheduleBooking`, by manage token |
| `managed-booking.ts` | What the manage page shows, and what can still be done |
| `transaction.ts` | Deadlock retry and errors without personal data, for both of the above |
| `queries.ts` | All reads, plus `lockBarber` (`SELECT ... FOR UPDATE`) |
| `input.ts` | Zod schema for a booking request |
| `manage-token.ts` | The manage token and the hashes stored in the database |
| `staff-input.ts` | Zod schemas for what staff send |
| `time-off.ts` | Request, withdraw, approve, refuse and remove time off |
| `replacement.ts` | Who can take an affected booking at the same time |
| `needs-barber.ts` | The bookings a change affects, and their offers |
| `reassign.ts` | The owner moves an affected booking to another barber |
| `walk-in.ts` | Add and remove walk-ins |
| `mark-visit.ts` | Done, no-show and undo |
| `day-view.ts` | One barber's day, as that person may see it |
| `confirmation.ts` | Finds a booking from the token in the confirmation link |
| `guard.ts` | Before a booking: rate limit, then bot check |
| `submit.ts` | `placeBooking`: validates, books, and maps outcomes to the answers the screens show |
| `display.ts` | Dates, times, prices and the week strip, always in Toronto time |

### The booking transaction

Why it is built this way: D-30 (overlap constraint), D-32 (row lock), D-40 ("Any barber"), D-42 (repeat submits) and D-50 (errors without personal data). For each candidate barber, in one transaction:

1. Validate the input with Zod, and return an existing booking if this submission already booked.
2. Choose candidates: the chosen barber, or every barber who offers the service, in `assign.ts` order.
3. Lock the barber's row, look for the submission again, load that barber's day, check the slot with `isSlotFree`, then insert the customer and the appointment together with the token hash and the submission hash.
4. If the barber is busy once locked, try the next candidate. "Slot taken" comes only when none is left, and "time not offered" when no barber ever had that time.
5. Postgres errors are handled by code: `40P01` (deadlock) is retried up to three times, then counts as busy. `23P01` (overlap) counts as busy. A unique violation on the submission hash counts as a repeat.
6. A database error leaves the function as a plain error with only the Postgres code, because Drizzle's own message would include the customer's name and email.

### Cancel and reschedule

Why: D-05, D-41 and D-83. Both find the appointment by the token's hash and require it to be booked and at least 2 hours away. The request carries the start time and barber the page showed, so a stale page cannot change a booking that has since moved. The clock is read once the rows are held, and a move returns where it put the booking. Reschedule locks the new barber's row and then the appointment, checks the slot ignoring the booking itself, and updates the same row. Cancel locks only the appointment. Each marks the unsent emails skipped (a reminder for an unchanged time stays) and queues one for the change. A repeat of a finished change succeeds and queues nothing.

### Staff writes

Why: D-94 to D-98. Each takes the signed-in staff member and checks their role and barber itself; for an existing appointment or time off, the barber comes from the row, not the request. Each locks the barber's row first (D-32). `findByManageTokenHash` and `findAppointment` lock an appointment in a statement of its own, so what they read next includes whatever the previous holder of the lock saved.

- **Time off:** a barber's request is saved as `pending` and queues an email per owner. Approval locks the affected appointments, compares them with what the owner was shown, then approves, skips their pending reminders and queues a `barber_unavailable` email each.
- **"Needs a new barber":** `needsNewBarber` in `queries.ts` (D-99). The manage page's data, reminders, the day view and the owner's move all read it. The customer answers with the ordinary reschedule or cancel (D-96). It is written with table names spelled out: in a query with no join, Drizzle drops them from a selected expression.

## Owner management (`src/owner/`)

Why: D-99 and D-100. The screens that call this are in `src/app/staff/` (see Web). Each function takes the signed-in staff member and refuses anyone but the owner.

| File | Role |
|------|------|
| `input.ts` | Zod schemas, including the opening hours limit |
| `services.ts` | List, create, edit, deactivate |
| `barbers.ts` | Create, rename, deactivate, services, weekly hours, delete login |
| `delete-preview.ts` | What deleting a barber's login would do, without doing it |
| `write.ts` | The shared transaction wrapper and name lock |

A barber change, in one transaction: lock the barber's row, lock their upcoming appointments, note which already need a new barber, apply the change, and look again. If a newly affected booking was not on the screen, everything is rolled back and the list is returned. Otherwise each gets a `barber_unavailable` email. Deleting a login does the same through a hook in `deleteBarberAccount`. The deactivate and delete screens show the list before anything is tried (`previewRemoval`); the services and hours screens get it from the first, refused, save.

## Old details (`src/booking/retention.ts`)

Why: D-103. `eraseOldDetails` runs first in the daily job (`/api/cron/emails`), apart from the emails, so a failure in one does not stop the other.

## Email (`src/email/`)

| File | Role |
|------|------|
| `queue.ts` | Adds rows to `emails`, skips stale ones, queues tomorrow's reminders |
| `deliver.ts` | Claims a row, reads the appointment, sends, records the outcome |
| `render.ts` | The customer emails and the owner's, as HTML and text (D-80) |
| `resend.ts` | The call to Resend, and which failures are worth retrying |
| `config.ts` | Settings, and the base URL of links |
| `send-queued.ts` | Sends one email right after a booking, inside `after()` |
| `cron-auth.ts` | Lets only the scheduler run the daily job |

An email's life (D-79): the change queues it in its own transaction, `after()` tries it once when the response has gone, and `/api/cron/emails` (scheduled in `vercel.json`) queues reminders and then sends everything still pending.

## Staff (`src/auth/`)

Why: D-86 to D-92. The screens that call this are in `src/app/staff/` (see Web).

| File | Role |
|------|------|
| `auth.ts` | The Better Auth setup, created on first use |
| `staff.ts` | `getStaff` (session, role, linked barber) and `scheduleBarberId`, whose schedule may be seen |
| `require.ts` | `requireStaff` and `requireOwner`, for pages and server actions |
| `sign-in.ts` | Validate, rate limit, sign in |
| `password.ts` | Change your own password |
| `locked-login.ts` | Runs a sign-in or password change while holding the login row (D-92) |
| `accounts.ts` | Create, reset and delete logins, and list them |
| `create-owner.ts` | The `pnpm staff:owner` script |

A sign-in: `signIn` validates, counts the attempt in `rate_limits`, then, holding the `account` row in one transaction, calls `auth.api.signInEmail`, which writes a `session` row and sets the cookie. Each later request reads the session and the role again.

## Other code (`src/lib/`)

- `base-url.ts`: the app's own address, for email links and the login cookie.
- `rate-limit.ts`: fixed-window counters in `rate_limits`, one upsert per attempt (D-45).
- `client-address.ts`: the client address as a keyed hash (D-46).
- `turnstile.ts`: the server-side Cloudflare check (D-47).
- `log-error.ts`: logs the error type and Postgres code only.
- `safe-console.ts`: takes failed queries out of `console.error`; `src/instrumentation.ts` turns it on at server start (D-105).
- `shop.ts`: name, phone, address and opening hours. The seed reads the hours too (D-77).
- `shop-hours.ts`: the hours list and the open or closed status, in Toronto time.

## Web (`src/app/`)

The screen choices are in `docs/decisions.md`, "Booking screens" (D-53 to D-65).

- **`/`** (`page.tsx`): prerendered, with no database. `_home/shop-status.tsx` alone renders per request (D-78).
- **Header** (`components/site-header.tsx`): the same on every page. The shop name links to `/`, above a striped band.
- **`/book`** (`page.tsx`): loads services and which barbers offer each, on every request, and passes them to `BookingFlow` with the server's clock and the Turnstile site key. `skeleton.tsx` stands in for step 1 while they load.
- **`BookingFlow`** (`booking-flow.tsx`): one client component that owns all the state. The steps are `step-service`, `step-barber`, `step-time` and `step-details`. `frame.tsx` is the card and progress frame, and `turnstile.tsx` loads Cloudflare's script and reports its status.
- **`/api/slots`**: rate limit, then `listSlots`. Returns the times and the server's `now`, never cached. A manage token in the `x-manage-token` header lets that booking's own time count as free, for rescheduling.
- **`/api/cron/emails`**: the daily job (emails and erasing old details). Refuses without the scheduler's secret, and answers with counts only.
- **`submitBooking`** (`actions.ts`): the booking's server action. `guardBooking`, then `placeBooking`. On success the answer carries the confirmation path.
- **`/book/confirmed/[token]`**: the private confirmation page (D-52, D-63). Links to the manage page.
- **`/book/manage/[token]`**: cancel and reschedule (D-84). `page.tsx` reads the booking; `manage-flow.tsx` is one client component for every screen, with the screen in `?view=`. `actions.ts` rate limits, then calls `change-booking.ts`. Rescheduling reuses the barber cards and `step-time.tsx`.
- **`booking-parts.tsx`**: the card, details list and shop box shared by the last two.
- **`/staff`** (`staff/`): `sign-in/`, the home page, `password/` and, for the owner, `accounts/` with `[barberId]/create`, `reset`, `delete` and `upcoming` (designs 10 to 13). Each page checks the session inside `<Suspense>` (`requireStaff`, `requireOwner`), and `staff/_actions/actions.ts` checks it again for every change. Links between them are full page loads (D-91). No customer screen links here. `next.config.ts` marks them `no-store` and `noindex`.
- **The schedule screens** (designs 14 to 16): `staff/day/` (`?date=&barber=`), with `walk-in/`, `remove/` and, for the owner, `move/`; `staff/time-off/` for a barber's own time off, with `new/`, and for the owner `requests/`, `add/` and `[timeOffId]/`, which the owner's email links to. `staff/_actions/schedule-actions.ts` holds their server actions; the functions they call check the role and whose schedule it is. Times and dates are typed as text and read by `booking/form-text.ts`.
- **The owner screens** (designs 17 and 18): `staff/services/` with `new/` and `[serviceId]/edit` and `status`; `staff/barbers/` with `new/` and `[barberId]/`, `rename`, `status`, `services` and `hours`. `staff/_actions/owner-actions.ts` holds their server actions, and `staff/_actions/staff-deps.ts` is shared with the schedule actions. The hours boxes are read and checked in `barbers/hours-text.ts`.
- **Manage page, barber away** (design `07-manage-barber-unavailable-*`): when the booked barber has approved time off, `manage-flow.tsx` shows the offered barber. Accepting is an ordinary reschedule at the same time.
- **Headers** (`next.config.ts`): no page can be framed (D-104), and private pages are never cached or indexed.
- **`error.tsx`**: shown when a page fails unexpectedly. It says nothing about the error (D-49) and offers a retry.
- **`globals.css`**: the Tailwind 4 `@theme` tokens from the design spec.

## One booking, end to end

1. `/book` renders with services and barbers from the database.
2. The customer picks a service, a barber and a day. The browser calls `/api/slots`, which counts the lookup in `rate_limits` and returns free times.
3. The customer enters details. On Book, the browser calls `submitBooking` with the choices, a one-time submission id and the Turnstile token.
4. `guardBooking` counts the attempt, then checks the token with Cloudflare. A failure returns "too many attempts" or "bot check failed" and nothing is booked.
5. `placeBooking` runs the booking transaction above and returns a result.
6. On success the browser opens `/book/confirmed/<token>`. On a recoverable failure it shows the matching alert and keeps the details.

## One change, end to end

1. The customer opens the link from the email or the confirmation page, and `/book/manage/<token>` shows what can still be done.
2. To move it, they pick a barber and a time. `/api/slots` gets the token in a header, so the booking's own time counts as free.
3. `rescheduleAction` counts the attempt, then `rescheduleBooking` moves the appointment and queues the email in one transaction.
4. The email is sent after the response. A time taken meanwhile returns to the list; a booking changed elsewhere asks for a reload.

## Known gaps and release steps

What keeps database values out of the log (D-105) covers database errors only. Another kind of error that Next.js logs keeps its message.

What the tests do not cover is in `docs/testing.md`, "What is not covered". The release checklist is in `.github/pull_request_template.md`, and its setup steps are in `docs/deploy.md`.
