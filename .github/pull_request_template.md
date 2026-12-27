## What and why

<!-- One branch and one PR per build step. Link the step in docs/plan.md. -->

## Checks

- [ ] `pnpm lint`, `pnpm typecheck`, `pnpm test`, `pnpm test:db` and `pnpm test:e2e` pass locally
- [ ] CI is green and the CodeRabbit comments are read
- [ ] A new table or kind of write has its grant in a migration and is listed in `src/db/app-role.db.test.ts`
- [ ] `pnpm db:generate` reports no changes
- [ ] `docs/decisions.md` and `docs/architecture.md` are updated for any decision, layout, data model or flow this PR changes (or nothing in them changed). `docs/plan.md` and the `README.md` status line show the step's status

## Release (PR from `development` into `master`)

- [ ] Tested on the `development` deployment first
- [ ] **Migrations applied to production.** The release job applies them when you approve the `production` deployment. Check the run log, then open `/api/health`, before testing `/book`. Both of these must be in:
  - [ ] `0004_services_sort_order` (adds `services.sort_order`; the screens order services by it)
  - [ ] `0005_rate_limits` (adds the `rate_limits` table and its grant; every booking attempt and slot lookup writes to it)
  - [ ] `0006_emails` (adds the `emails` table and lets the app update appointments; every booking writes to it)
  - [ ] `0007_email_previous` (adds where a moved booking was, for the "rescheduled" email)
  - [ ] `0008_staff_login` (adds the staff login tables, their grants and the owner protection)
  - [ ] `0009_barber_day_view` (time off approval, the new emails, and a no-show frees its time)
  - [ ] `0010_owner_management` (lets the app erase customers' details and replace a barber's services and hours)
- [ ] Production has its own `BETTER_AUTH_SECRET`, and after the migrations `pnpm staff:owner` was run against production (`docs/deploy.md`, section 9)
- [ ] **Services in the right order on production.** After the migrations are applied, run the seed once. Migration `0004` gives every existing service `sort_order` 0, so until then the list is alphabetical (Beard trim first). In PowerShell, set production's pooled `DATABASE_URL` (the app login) for this one command and then remove it, so `.env.local` stays on `development`: `$env:DATABASE_URL = "<production pooled URL>"; pnpm db:seed; Remove-Item Env:DATABASE_URL`. The seed only adds missing rows (D-102), so it no longer changes `sort_order` on services that exist: on a database seeded before `0004`, set it with a hand-written migration that updates `services.sort_order`. Then open `/book` and check the order: Haircut, Beard trim, Haircut and beard trim, Kids cut
- [ ] Production has `NEXT_PUBLIC_TURNSTILE_SITE_KEY`, `TURNSTILE_SECRET_KEY` (both real, not Cloudflare test keys) and `RATE_LIMIT_SECRET`, and the app was redeployed after they were set
- [ ] Production has its own `MANAGE_TOKEN_SECRET` (Sensitive, ticked for Production only, a different value from Preview and `.env.local`). Without it every booking fails
- [ ] "Automatically expose System Environment Variables" is on for the Vercel project
- [ ] Production has `RESEND_API_KEY`, `EMAIL_FROM` and its own `CRON_SECRET`, and the cron job is listed under the project's **Cron Jobs** after the deployment (`docs/deploy.md`, section 8)
- [ ] Not merged by Claude: merging is the owner's action
