## What and why

<!-- One branch and one PR per build step. Link the step in docs/plan.md. -->

## Checks

- [ ] `pnpm lint`, `pnpm typecheck`, `pnpm test`, `pnpm test:db` and `pnpm test:e2e` pass locally
- [ ] CI is green and the CodeRabbit comments are read
- [ ] A new table or kind of write has its grant in a migration and is listed in `src/db/app-role.db.test.ts`
- [ ] `pnpm db:generate` reports no changes

## Release (PR from `development` into `master`)

- [ ] Tested on the `development` deployment first
- [ ] **Migrations applied to production.** The release job applies them when you approve the `production` deployment. Check the run log, then open `/api/health`, before testing `/book`. Both of these must be in:
  - [ ] `0004_services_sort_order` (adds `services.sort_order`; the screens order services by it)
  - [ ] `0005_rate_limits` (adds the `rate_limits` table and its grant; every booking attempt and slot lookup writes to it)
- [ ] Production has `NEXT_PUBLIC_TURNSTILE_SITE_KEY`, `TURNSTILE_SECRET_KEY` (both real, not Cloudflare test keys) and `RATE_LIMIT_SECRET`, and the app was redeployed after they were set
- [ ] Production has its own `MANAGE_TOKEN_SECRET` (Sensitive, ticked for Production only, a different value from Preview and `.env.local`). Without it every booking fails
- [ ] "Automatically expose System Environment Variables" is on for the Vercel project
- [ ] Not merged by Claude: merging is the owner's action
