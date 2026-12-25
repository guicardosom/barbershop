@AGENTS.md

# Barbershop booking system

Portfolio demo: customers book a haircut online as guests and the shop is never double-booked. One made-up shop, one location, several barbers. The full plan is in `docs/plan.md`. Read it before starting any step. `docs/decisions.md` records every decision with its tradeoff (IDs like D-30), and `docs/architecture.md` maps the code.

## Rules (always follow)

- **Ask before adding any dependency that is not in the plan.** Supporting packages for a planned tool (for example types) are fine, but say so. Zod and Luxon are in the plan and are not installed yet: install each when the step that needs it starts, without asking again.
- **Never read or print `.env.local`.** Do not open it, cat it, grep it or echo its values. `.env.example` holds the placeholder names.
- **Never change the database through Neon's tools** (MCP, console SQL, CLI). Schema changes go only through Drizzle migrations: edit `src/db/schema.ts`, run `pnpm db:generate`, review the SQL, then `pnpm db:migrate`.
- Work one step of the build order at a time. Show a short plan and wait for approval before writing code.
- If the plan seems wrong or unclear, ask. Do not guess.

## Stack (decided, do not suggest alternatives)

- Node 26 or newer and pnpm 12 (`engines` and `packageManager` in `package.json`)
- Next.js App Router with strict TypeScript, Tailwind CSS, Zod (shared by forms and API)
- PostgreSQL on Neon with Drizzle ORM and node-postgres (`pg`)
- Better Auth for staff login (step 6), Luxon for dates, Resend for email (step 5)
- Vitest for unit tests, Playwright for end-to-end tests
- GitHub Actions for CI, Vercel for hosting
- Cache Components is enabled in `next.config.ts`. Routes that read the database or request data must wait for a request (for example `await connection()`).

## Keep the docs current

- A change that adds, changes or drops a decision, or changes the code layout, the data model or a request flow, updates `docs/decisions.md` and `docs/architecture.md` in the same pull request. Do not leave it for a later step.
- New decisions get the next free ID at the end of their area. Never reuse or renumber an ID. A replaced decision stays, marked `Replaced by D-nn`.
- The step plan says which parts of those two files will change. The pull request checklist asks for it.
- When a step finishes, update its status in `docs/plan.md` and the status line in `README.md`.

## Conventions from the plan

- TypeScript end to end, one repository, one Next.js app.
- Store all times in UTC. Show shop local time (America/Toronto). Test daylight saving changes.
- Double booking is prevented by a PostgreSQL exclusion constraint on barber and time range, added as a hand-written SQL migration (Drizzle does not generate it).
- Every transaction that adds or moves an appointment, or adds time off, first locks the barber's row (`SELECT ... FOR UPDATE`). A path that skips the lock brings the time-off race back. See `docs/decisions.md` (D-32).
- Role checks happen on the server. Barbers see only their own schedule. The owner has full access.
- Collect only the contact details needed for booking. Never log personal data.
- A failed email never loses a booking. Emails are retried.
- Every customer screen works at 360 px width and meets WCAG 2.1 AA (keyboard use, labels, contrast).
- Validate all input with Zod on the server, even if the form validated it too.

## Database connections

- `DATABASE_URL`: pooled connection, used by the app at runtime (`src/db/index.ts`) and by the seed. It logs in as `barbershop_web`, which can use rows but not change the schema.
- `DATABASE_URL_UNPOOLED`: direct connection as the owner, used only by drizzle-kit (`drizzle.config.ts`) and `pnpm db:app-login`.
- The app's permissions are granted table by table to `barbershop_app`. A new table or a new kind of write needs a grant in a migration and an update to `src/db/app-role.db.test.ts`.
- `neon.ts` and `@neon/config` came from Neon's setup. Do not edit `neon.ts`.

## Migrations

- CI applies migrations on pushes to `development` and `master`, then deploys through Vercel deploy hooks (`release` job, see `docs/deploy.md`). Do not run `pnpm db:migrate` against `production` by hand.
- Never use `drizzle-kit push`. It changes a database without a reviewed migration file, and `schema.ts` does not describe the overlap constraint.
- `pnpm db:generate` must report no changes after the overlap migration (`0001_appointments_no_overlap`), unless `schema.ts` was edited on purpose.

## Commands (pnpm, Windows PowerShell)

- `pnpm dev`: start the dev server at http://localhost:3000
- `pnpm build` and `pnpm start`: production build and server
- `pnpm lint`: ESLint
- `pnpm typecheck`: generate Next.js types, then `tsc --noEmit`
- `pnpm test`: Vitest, run once (`pnpm test:watch` to watch). Runs `*.test.ts` files.
- `pnpm test:db`: database tests against the local Docker Postgres (see `docs/testing.md`). Runs only `*.db.test.ts` files, so name a database test that way.
- `pnpm test:e2e`: Playwright end-to-end tests. Needs the Docker Postgres. Recreates the `barbershop_e2e` database, builds the app and runs it on port 3100 (see `docs/testing.md`).
- `pnpm db:generate`: create a migration from `src/db/schema.ts`
- `pnpm db:migrate`: apply migrations using `DATABASE_URL_UNPOOLED`. Run `pnpm db:target` first and check the host.
- `pnpm db:seed`: seed the database using `DATABASE_URL`
- `pnpm db:app-login`: create the app's database login (`--reset` for a new password). The user runs it, never Claude: it prints the password.
- `pnpm staff:owner`: create the owner's staff account (`--reset` for a new password). The user runs it, never Claude: it prints the password.
- `pnpm db:target`: print the host `db:migrate` would change, without credentials

CI runs lint, type check, unit tests, database tests (against a Postgres 18 service container) and the e2e test on pushes to `development` and `master`, and on pull requests into them. Run the same five locally before committing (`pnpm test:db` needs Docker).

## Pull requests

- One branch and one PR per build step, branched from `development`, with the PR opened into `development`.
- `development` is the test environment. Production is `master`, updated only by a PR from `development` after testing there.
- Never commit straight to `master` or `development`.
- Wait for CI to pass and read the CodeRabbit comments before merging. Merging is the user's action: never merge a PR.

## Git

- Small commits with clear messages.
- Line endings are LF (`.gitattributes`).
- Write files with the Write or Edit tools, not PowerShell `Set-Content -Encoding utf8`, which adds a BOM that breaks JSON parsing.
