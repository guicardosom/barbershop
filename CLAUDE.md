@AGENTS.md

# Barbershop booking system

Portfolio demo: customers book a haircut online as guests and the shop is never double-booked. One made-up shop, one location, several barbers. The full plan is in `docs/plan.md`. Read it before starting any step.

## Rules (always follow)

- **Ask before adding any dependency that is not in the plan.** Supporting packages for a planned tool (for example types) are fine, but say so.
- **Never read or print `.env.local`.** Do not open it, cat it, grep it or echo its values. `.env.example` holds the placeholder names.
- **Never change the database through Neon's tools** (MCP, console SQL, CLI). Schema changes go only through Drizzle migrations: edit `src/db/schema.ts`, run `pnpm db:generate`, review the SQL, then `pnpm db:migrate`.
- Work one step of the build order at a time. Show a short plan and wait for approval before writing code.
- If the plan seems wrong or unclear, ask. Do not guess.

## Stack (decided, do not suggest alternatives)

- Next.js App Router with strict TypeScript, Tailwind CSS, Zod (shared by forms and API)
- PostgreSQL on Neon with Drizzle ORM and node-postgres (`pg`)
- Better Auth for staff login (step 6), Luxon for dates, Resend for email (step 5)
- Vitest for unit tests, Playwright for end-to-end tests
- GitHub Actions for CI, Vercel for hosting
- Cache Components is enabled in `next.config.ts`. Routes that read the database or request data must wait for a request (for example `await connection()`).

## Conventions from the plan

- TypeScript end to end, one repository, one Next.js app.
- Store all times in UTC. Show shop local time (America/Toronto). Test daylight saving changes.
- Double booking is prevented by a PostgreSQL exclusion constraint on barber and time range, added as a hand-written SQL migration (Drizzle does not generate it).
- Role checks happen on the server. Barbers see only their own schedule. The owner has full access.
- Collect only the contact details needed for booking. Never log personal data.
- A failed email never loses a booking. Emails are retried.
- Every customer screen works at 360 px width and meets WCAG 2.1 AA (keyboard use, labels, contrast).
- Validate all input with Zod on the server, even if the form validated it too.

## Database connections

- `DATABASE_URL`: pooled connection, used by the app at runtime (`src/db/index.ts`).
- `DATABASE_URL_UNPOOLED`: direct connection, used only by drizzle-kit (`drizzle.config.ts`).
- `neon.ts` and `@neon/config` came from Neon's setup. Do not edit `neon.ts`.

## Commands (pnpm, Windows PowerShell)

- `pnpm dev`: start the dev server at http://localhost:3000
- `pnpm build` and `pnpm start`: production build and server
- `pnpm lint`: ESLint
- `pnpm typecheck`: generate Next.js types, then `tsc --noEmit`
- `pnpm test`: Vitest, run once (`pnpm test:watch` to watch)
- `pnpm test:e2e`: Playwright smoke tests (starts the dev server itself)
- `pnpm db:generate`: create a migration from `src/db/schema.ts`
- `pnpm db:migrate`: apply migrations using `DATABASE_URL_UNPOOLED`

CI runs lint, type check, unit tests and the e2e test on pushes to `development` and `master`, and on pull requests into them. Run the same four locally before committing.

## Pull requests

- One branch and one PR per build step, branched from `development`, with the PR opened into `development`.
- `development` is the test environment. Production is `master`, updated only by a PR from `development` after testing there.
- Never commit straight to `master` or `development`.
- Wait for CI to pass and read the CodeRabbit comments before merging.

## Git

- Small commits with clear messages.
- Line endings are LF (`.gitattributes`).
- Write files with the Write or Edit tools, not PowerShell `Set-Content -Encoding utf8`, which adds a BOM that breaks JSON parsing.
