# Testing

There are three kinds of tests:

| Command         | What it runs                                         | Needs                 |
| --------------- | ---------------------------------------------------- | --------------------- |
| `pnpm test`     | Unit tests (`src/**/*.test.ts`)                       | Nothing               |
| `pnpm test:db`  | Database tests (`src/**/*.db.test.ts`)                | The local test database |
| `pnpm test:e2e` | Playwright end-to-end tests (see the last section)    | The local test database, and a build |

CI runs all three only for pushes to `development` and `master`, and for pull requests into them.

## If the test database will not start

Windows sometimes reserves a block of ports that includes 54329 (`netsh interface ipv4 show excludedportrange protocol=tcp`), and Docker then says the port is "forbidden by its access permissions". Restarting Windows usually moves the block. Or restart its network address service, from an administrator PowerShell: `net stop winnat`, then `net start winnat`.

## Database tests

Database tests check rules that only Postgres can prove, such as the double-booking rule. They **delete all data** in the database they use, so they run only against a throwaway Postgres 18 in Docker, never against Neon.

### One-time setup

1. Install Docker Desktop (with WSL 2 on Windows) and start it.
2. Copy the example settings file:

   ```powershell
   Copy-Item .env.test.example .env.test
   ```

   `.env.test` holds only `TEST_DATABASE_URL`, which points at the local Docker database. It is ignored by git. Do not put Neon connection strings in it.

### Run the tests

```powershell
docker compose up -d --wait test-db   # start the test database
pnpm test:db                          # run the database tests
docker compose down                   # stop it (its data is deleted)
```

The database listens on `localhost:54329`, a non-default port, so it does not clash with any other Postgres on your computer. Its data lives in memory and is gone when the container stops.

Each test run drops the schema, applies every migration in `drizzle/` from scratch, and empties the tables before each test. That also proves the migrations work on a fresh database.

Run one `pnpm test:db` at a time against a database. Two runs at once would reset each other's schema and data and fail at random.

### What the safety guard refuses

`src/db/test-db-guard.ts` checks `TEST_DATABASE_URL` before any test connects. It reads only `TEST_DATABASE_URL`, never `DATABASE_URL` or `DATABASE_URL_UNPOOLED`. It stops the tests with a clear error when:

- `TEST_DATABASE_URL` is missing, is not a valid URL, or is not a `postgres://` or `postgresql://` URL;
- the host is anything other than `localhost`, `127.0.0.1` or `::1`. This is an allowlist, so every Neon host is refused, including branches that do not exist yet;
- the URL has a `host`, `hostaddr` or `service` query parameter, which could send the connection somewhere else.

The error shows at most the host name, never the full URL or password, so a real connection string pasted by mistake does not end up in logs.

In CI, the workflow starts a `postgres:18` service container and maps it to the runner's `localhost:54329`, so the same guard applies.

## Databases in the test container

The Docker container from `docker-compose.yml` holds three databases. All are in
memory and gone when the container stops.

| Database | Used by | Reset |
|---|---|---|
| `barbershop_test` | `pnpm test:db` | by the tests |
| `barbershop_e2e` | the Playwright tests (build step 4.6) | a script drops and recreates it before each run |
| `barbershop_walk` | walking through the screens by hand | never; create it again after a restart |

To create `barbershop_walk` (once per container start), in PowerShell from the project folder:

```powershell
docker compose exec -T test-db psql -U test -d postgres -c "CREATE DATABASE barbershop_walk"
$env:DATABASE_URL_UNPOOLED = "postgresql://test:test@localhost:54329/barbershop_walk"
pnpm db:migrate
$env:DATABASE_URL = "postgresql://test:test@localhost:54329/barbershop_walk"
pnpm db:seed
```

Leave both variables set in that window and run `pnpm dev` there. They take priority over `.env.local`, so the app uses the local database. Close the window when you are done, or run `Remove-Item Env:DATABASE_URL, Env:DATABASE_URL_UNPOOLED`; a window that still has them set cannot reach Neon. The app also needs `MANAGE_TOKEN_SECRET`, `RATE_LIMIT_SECRET` and the Turnstile keys, which `.env.local` supplies.

For the staff screens, also set a throwaway secret and make a local owner in the same window, before `pnpm dev`. Check that the script's "Target host" is `localhost`:

```powershell
$env:BETTER_AUTH_SECRET = "local-walkthrough-secret-not-a-real-one"
pnpm staff:owner
```

Never point `DATABASE_URL` of a hand-started dev server at Neon for this. Set the
variables inline for the one command, with the local URL.

## End-to-end tests (Playwright)

The reasons for these choices (own database, production build, stubbed Cloudflare, no retries) are in `docs/decisions.md`, D-71 to D-74.

`pnpm test:e2e` builds the app, starts it on **port 3100** and runs the tests in a browser. It needs the Docker database from the setup above, and `TEST_DATABASE_URL` in `.env.test`.

- **Its own database.** `e2e/global-setup.ts` drops and recreates `barbershop_e2e` before every run, migrates it, creates the app's limited login and seeds the shop. The server connects as that login, so the tests also prove the app works with its limited permissions. Between tests the bookings, time off and rate limit counters are emptied (`e2e/support/db.ts`).
- **Its own server.** It never reuses a server that is already running, and uses port 3100 so it cannot hit your `pnpm dev` server (which points at Neon). It runs the **production build**, like CI. `E2E_DEV=1 pnpm test:e2e` uses the dev server instead: faster to start, but it sometimes reloads the whole page after a server action, which can fail a test.
- **Cloudflare is stubbed on both sides, so no test calls Cloudflare.** In the browser, a Playwright route replaces Cloudflare's script (`e2e/support/flow.ts`, `stubTurnstile`) with one that hands back Cloudflare's dummy token, fails, expires or never answers. On the server, `e2e/support/siteverify-stub.cjs` is loaded into the test server only (`NODE_OPTIONS` in `playwright.config.ts`) and answers the `siteverify` request the way Cloudflare's test secret does. The app has no switch for either, and the real Cloudflare network call is not tested. The **build still needs internet**: the layout loads two Google fonts through `next/font`, and Next downloads them while building. Offline, `pnpm test:e2e` fails before the first test. Each local answer logs `[e2e stub] siteverify answered locally` in the run output.
- **Resend is stubbed too, so no test sends an email.** `e2e/support/resend-stub.cjs` answers in the test server and writes each request to `.e2e/sent-emails.jsonl`. `playwright.config.ts` sets a fake `RESEND_API_KEY`, so a real one in `.env.local` is not used.
- **No retries.** A test that fails once is flaky, and a retry would hide it. Failed tests keep a trace in `test-results/`.
- **Projects.** `mobile` (360 px) runs everything. `other-timezone` runs the booking, Back and time zone tests with the browser set to Pacific/Auckland. `desktop` (1280 and 768 px) checks the card layout.
- **Staff login.** The global setup makes an owner the way `pnpm staff:owner` does, with a new password each run. `e2e/staff.spec.ts` covers sign-in errors and the limit, a barber account from creation to deletion, password change and reset, and axe at 360 px and 1280 px. `e2e/day.spec.ts` covers a walk-in, a time off request and its approval, the customer accepting the offered barber, the owner adding time off and moving a booking, with the same checks. `e2e/owner.spec.ts` covers services, barbers, shorter hours and the customer accepting the offer, and erasing a customer's details; it restores the seeded shop around each test. All three use `e2e/support/staff.ts`.
- **What is covered.** A full booking at 360 px, picking the day dynamically; browser Back and Forward going one step; the shop's dates and times in another time zone; slot taken (named barber and any barber), time no longer offered, barber no longer available, too many attempts and field errors; the bot check failing, expiring, not loading, showing a challenge and timing out after 15 seconds; no Cloudflare script on the confirmation page; cancel and reschedule from the emailed link, a time taken meanwhile, a booking changed in another tab, too late, past and a service that is gone; axe (WCAG 2.1 A and AA) on the home page and every main screen and error state; no sideways scrolling at 320 px; the headers that stop framing; the skip link and the error page; that a failed page leaves no query in the server's output (`e2e/support/stderr-record.cjs`).
- **What is not covered.** The generic "something went wrong" alert has no test, because nothing in the app can be made to fail on demand. The real Cloudflare widget is not exercised. Axe finds only part of the accessibility problems. Keyboard use (Tab order, visible focus) was walked by script once, in step 9, and nothing checks it on every run. No screen reader has been used on the app: its wording and announcements still need that pass.

To try one test: `pnpm test:e2e e2e/back.spec.ts`. After a failure, look in `test-results/` (screenshot, page snapshot and trace).

