# Barbershop booking system

A portfolio project: customers book a haircut online in under a minute, and the shop never gets double-booked. It uses a made-up shop with one location and several barbers. The full plan is in [docs/plan.md](docs/plan.md).

**Status:** step 7 of 9 is done (barber day view): staff sign in at `/staff/sign-in`, see each day, add walk-ins and request time off, and the owner approves it and manages barber logins. The home page shows whether the shop is open, a guest can book at `/book` with a bot check and rate limits, and can cancel or reschedule by private link. Confirmation and reminder emails are queued and retried. Step 8 (owner management) is in progress: its rules are built and its screens are not.

## Documentation

Each fact lives in one document. Read them in this order:

| Document | What it holds |
|----------|---------------|
| [docs/plan.md](docs/plan.md) | Goal, scope, requirements and the build order, with each step's status |
| [docs/architecture.md](docs/architecture.md) | How the code is laid out and how one booking moves through it |
| [docs/decisions.md](docs/decisions.md) | Every decision with its reason and tradeoff, each with an ID like D-30 |
| [docs/deploy.md](docs/deploy.md) | Releases, environment variables, Turnstile setup, logs and private links |
| [docs/testing.md](docs/testing.md) | How to run and understand the tests |
| [docs/brand.md](docs/brand.md) | The shop's details and the design files |

`decisions.md` and `architecture.md` are updated in the same pull request as the change they describe.

## Stack

Next.js (App Router) with TypeScript, Tailwind CSS, Zod, PostgreSQL on Neon with Drizzle ORM, Vitest, Playwright, GitHub Actions and Vercel.

## Local setup on Windows

You need Node.js 26 or newer, Git, and a free [Neon](https://neon.tech) project.

1. Install pnpm, then open a new PowerShell window:

   ```powershell
   npm install -g pnpm
   pnpm -v
   ```

2. Clone the repository and install dependencies:

   ```powershell
   git clone <your-repository-url> barbershop
   cd barbershop
   pnpm install
   ```

3. Create your environment file from the template:

   ```powershell
   Copy-Item .env.example .env.local
   ```

4. Open `.env.local` and replace the placeholders with your Neon connection strings:

   - `DATABASE_URL`: the pooled connection (the host contains `-pooler`). The app uses it.
   - `DATABASE_URL_UNPOOLED`: the direct connection as the owner. Migrations use it.

   Then follow [Database roles](docs/deploy.md#database-roles) so the app uses its limited login.

   Also set the three values `.env.example` explains: `MANAGE_TOKEN_SECRET` and `RATE_LIMIT_SECRET` (each a new random key, with the command in the file) and Cloudflare's public test keys for the bot check. Without `RATE_LIMIT_SECRET` every booking and slot lookup fails.

   `.env.local` is git-ignored. Never commit it.

5. Install the browser that the end-to-end tests use (once):

   ```powershell
   pnpm exec playwright install chromium
   ```

6. Start the app:

   ```powershell
   pnpm dev
   ```

   Open http://localhost:3000. You should see "The app is running." The booking flow is at http://localhost:3000/book.
   Open http://localhost:3000/api/health. You should see `{"status":"ok","database":"up",...}`.

## Commands

| Command | What it does |
| --- | --- |
| `pnpm dev` | Start the dev server |
| `pnpm build`, `pnpm start` | Production build and server |
| `pnpm lint` | Run ESLint |
| `pnpm typecheck` | Type check the project |
| `pnpm test` | Run unit tests (Vitest) |
| `pnpm test:db` | Run database tests (needs Docker, see [docs/testing.md](docs/testing.md)) |
| `pnpm test:e2e` | Run the end-to-end tests (Playwright; needs Docker, see [docs/testing.md](docs/testing.md)) |
| `pnpm db:generate` | Create a migration from `src/db/schema.ts` |
| `pnpm db:migrate` | Apply migrations to the database |
| `pnpm db:target` | Show which database host `db:migrate` would change |
| `pnpm db:app-login` | Create the app's limited database login (see [docs/deploy.md](docs/deploy.md)) |

## Database changes

Change the database only through Drizzle migrations: edit `src/db/schema.ts`, run `pnpm db:generate`, review the SQL file in `drizzle/`, then run `pnpm db:migrate` to try it on your development database. Do not edit tables by hand in the Neon console.

## Continuous integration

GitHub Actions runs lint, type check, unit tests, database tests and the end-to-end tests (both against a Postgres 18 service container) on pushes to `development` and `master`, and on pull requests into them. These checks use a placeholder `DATABASE_URL` and Cloudflare's public test keys, and need no secrets. No test calls Cloudflare, but the build downloads two Google fonts, so the runner needs internet.

On pushes to `development` and `master`, a `release` job then migrates that database and triggers the Vercel deployment. It needs the secrets described in [docs/deploy.md](docs/deploy.md#one-time-release-setup), and `production` waits for approval.

## Troubleshooting

- **`pnpm` is not recognized:** close and reopen PowerShell after installing it.
- **`/api/health` returns 503:** the database cannot be reached. Check `DATABASE_URL` in `.env.local` and that your Neon project is active.
- **PowerShell prints a red error after a pnpm command:** if the exit code is 0 it is harmless. PowerShell shows pnpm's normal output as an error.
