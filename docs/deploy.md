# Deploying: GitHub and Vercel

Manual steps for step 1. The repository already has a remote:
`https://github.com/guicardosom/barbershop.git`. All commands are for PowerShell, run in the project folder.

## 1. Push to GitHub

1. Make sure the repository exists on GitHub. If it does not, create an empty one named `barbershop` (no README, no .gitignore, no license) at https://github.com/new, then continue.
2. Check the work is committed and you are on the right branch:

   ```powershell
   git status
   git branch --show-current
   ```

   `git status` should say the working tree is clean, and the branch should be `development`.
3. Push the branch:

   ```powershell
   git push -u origin development
   ```

   If Git asks you to sign in, use the browser sign-in window or a personal access token.
4. Open the repository on GitHub, go to the **Actions** tab, and wait for the **CI** run. It should turn green. If it fails, open the run and read the failing step.
5. Open a pull request from `development` into `master` and merge it once CI is green. Vercel deploys `master` as production.

## 2. Connect the repository to Vercel

1. Sign in at https://vercel.com with your GitHub account.
2. Click **Add New**, then **Project**.
3. Find `barbershop` in the list and click **Import**. If it is missing, click **Adjust GitHub App Permissions** and give Vercel access to that repository.
4. On the configure screen, check these values and leave the rest alone:
   - Framework Preset: **Next.js** (detected automatically)
   - Root Directory: `./`
   - Install, build and output settings: the defaults. Vercel detects pnpm from `pnpm-lock.yaml`.
5. Do **not** click Deploy yet. Open **Environment Variables** on the same screen and add the variables in the next section.

## 3. Set up the databases and environment variables

The Neon project has two database branches, so testing never touches production data:

| Neon branch | Used by |
| --- | --- |
| `production` (default) | The production site, deployed from `master` |
| `development` | Your computer and Vercel preview deployments, including the `development` git branch |

The `development` database branch was created from `production` and has no expiry date. If you ever recreate it, check that it has no expiry: `neon.ts` gives new branches created with `neon checkout` a 7-day lifetime.

### On Vercel

Add `DATABASE_URL` twice, once for each database:

| Name | Value | Environment |
| --- | --- | --- |
| `DATABASE_URL` | Pooled connection string of the `production` branch | Production only |
| `DATABASE_URL` | Pooled connection string of the `development` branch | Preview only |

Steps:

1. In the Neon dashboard, choose the database branch, click **Connect**, and copy the pooled connection string (the host contains `-pooler`).
2. In Vercel, add a variable named `DATABASE_URL`, paste the string, and tick only the matching environment. Turn on **Sensitive** if the option is shown.
3. Repeat for the other database branch.

If `DATABASE_URL` already exists with both Production and Preview ticked, edit it and untick Preview before adding the second one.

From step 4 (the first booking screen), also add `MANAGE_TOKEN_SECRET`, the key for customers' private manage links. Use **one value per database**, not per environment: everything that writes to a database must share its key, or a link made by one writer will not match a token hash stored by another (and a repeat submit could return a token that does not work).

| Database | Who writes to it | `MANAGE_TOKEN_SECRET` |
| --- | --- | --- |
| `production` | Vercel Production | Its own value |
| `development` | Vercel Preview and `.env.local` on your computer | One shared value, different from production |

Create each value with `node -e "console.log(require('node:crypto').randomBytes(32).toString('base64url'))"`, mark it **Sensitive** in Vercel, and tick only the matching environment. Changing a key later breaks every link already emailed from that database, and stored token hashes would have to be rewritten. Nothing reads it in step 3, so deployments keep working without it until then.

Use Vercel's **Preview** environment for the `development` git branch. Vercel's **Development** environment is something else: it only supplies `vercel dev` and `vercel env pull` on your computer, and no deployment reads it.

### On your computer

`.env.local` holds the `development` branch strings: `DATABASE_URL` (pooled, app login) and `DATABASE_URL_UNPOOLED` (direct, owner). `pnpm dev` and `pnpm db:migrate` therefore use the development database. From step 4 it also holds `MANAGE_TOKEN_SECRET`: the same value as Vercel Preview, because both write to the `development` database (see the table above).

### Releases

Vercel does not deploy `development` or `master` by itself (`vercel.json`). The `release` job in `.github/workflows/ci.yml` does it, after the other checks pass:

1. It applies pending migrations to the branch's database (`development` or `production`).
2. It calls the branch's Vercel deploy hook.

A push to `master` waits for your approval first: open the run in the **Actions** tab, click **Review deployments**, and approve. Until then production stays as it is. If a check or migration fails, nothing is deployed.

A green job means Vercel accepted the request, not that the deployment succeeded. Check it under **Deployments** in Vercel, then open `/api/health`.

Pull request previews still deploy automatically. They share the `development` database, so a new migration reaches them only after the merge.

Because the old code is still live while a migration runs, it must not break that code. Remove or rename columns in a later release, after no code uses them.

### One-time release setup

Do this before merging the change that adds the `release` job.

1. In Vercel, open **Settings**, **Git**, **Deploy Hooks**. Create one hook for `development` and one for `master`. Anyone with a hook URL can trigger a deployment, so treat it as a secret.
2. In GitHub, open **Settings**, **Environments** and create `development` and `production`. GitHub creates a missing environment with no protection, so do not skip this.
3. In each, under **Deployment branches and tags**, allow only its branch: `development` for `development`, `master` for `production`.
4. In `production`, turn on **Required reviewers** and add yourself.
5. In each, add two environment secrets:
   - `DATABASE_URL_UNPOOLED`: that database's direct owner connection string.
   - `DEPLOY_HOOK_URL`: that branch's hook.

After resetting an owner password, update its `DATABASE_URL_UNPOOLED` secret.

### Running a migration by hand

Only needed if the release job cannot be used. For `development`, `.env.local` already points `pnpm db:migrate` at it. For `production`:

1. Set the string for this terminal only. The prompt hides what you paste (right-click to paste), and the string stays out of your command history:

   ```powershell
   $secure = Read-Host "Production direct connection string" -AsSecureString
   $env:DATABASE_URL_UNPOOLED = [System.Net.NetworkCredential]::new('', $secure).Password
   Remove-Variable secure
   ```

2. Check the target. The host must be the one Neon shows for the `production` branch, and not pooled:

   ```powershell
   pnpm db:target
   ```

3. Migrate, only if the host is right:

   ```powershell
   pnpm db:migrate
   ```

4. Always clear the variable, even if a step failed, so later commands go back to the development database:

   ```powershell
   Remove-Item Env:DATABASE_URL_UNPOOLED
   ```

A variable set in the terminal takes priority over `.env.local`, so this run goes to production. If the value is empty, what happens depends on the PowerShell version: Windows PowerShell 5.1 removes the variable, so `.env.local` (development) is used instead, while newer versions may keep it empty, which makes `pnpm db:target` stop with "not set". Step 2 catches both.

Notes:

- **`DATABASE_URL_UNPOOLED` is not needed on Vercel.** Only migrations and `pnpm db:app-login` use it, and those run in GitHub Actions or on your computer. A deployment holds only the app login, so a leaked one cannot change the schema.
- Never paste real connection strings into GitHub, an issue or a chat. If one leaks, reset that role's password (the owner in Neon, the app login with `pnpm db:app-login --reset`) and update Vercel and `.env.local`.

### Database roles

| Role | Used for |
| --- | --- |
| Owner (from Neon) | Migrations, through `DATABASE_URL_UNPOOLED` |
| `barbershop_app` | Holds the app's permissions, table by table. Cannot log in. Created by migration `0002_app_role` |
| `barbershop_web` | The app's login, a member of `barbershop_app`. Used in `DATABASE_URL` |

The app login can read and write rows but cannot change the schema. It can still read customer data, so keep its string secret too.

Do not create `barbershop_web` in the Neon console, CLI or API: roles made there join `neon_superuser`.

Do this once for each database branch, `development` first. Each gets its own password.

1. Point `DATABASE_URL_UNPOOLED` at the branch. For `development`, `.env.local` already does. For `production`, set it for the terminal as in [Running a migration by hand](#running-a-migration-by-hand).
2. Check the target, then migrate:

   ```powershell
   pnpm db:target
   pnpm db:migrate
   ```

3. Create the login. Check the host it shows before answering `y`, and save the password in a password manager:

   ```powershell
   pnpm db:app-login
   ```

4. In the branch's **pooled** connection string, replace the user name and password with `barbershop_web` and the new password. Use it as `DATABASE_URL`: in `.env.local` for `development` on your computer, and in Vercel (**Preview** for `development`, **Production** for `production`).
5. Redeploy (restart `pnpm dev` on your computer) and open `/api/health`. It shows that the app can connect. On `development`, also run `pnpm db:seed` to check that the login can write. Redeploying `production` rebuilds the current `master` code, which is fine: the migration only adds permissions.
6. Only after step 5 works for a branch, reset the owner password in Neon (**Roles**) **on that branch only**. A deployment that still connects as the owner stops working when its password is reset, so never reset `production` while doing `development`. Then:
   - For `development`, update `DATABASE_URL_UNPOOLED` in `.env.local`.
   - Update the `DATABASE_URL_UNPOOLED` secret in that branch's GitHub environment.
   - Redeploy (restart `pnpm dev`) so the app has to open new connections, and open `/api/health` again. If it still works, the app does not rely on the old owner password.

   The `development` branch was copied from `production`, so both need their owner password reset in the end, each after its own step 5.

To give the app login a new password later, run `pnpm db:app-login --reset`, then update `DATABASE_URL` and redeploy. The app cannot connect in between.

## 4. Deploy and check

1. Click **Deploy**. The first build takes about a minute.
2. Open the deployment URL. You should see the shop's home page, with a "Book an appointment" button.
3. Open `<your-url>/api/health`. You should see `{"status":"ok","database":"up","timestamp":"..."}`.

If you add or change an environment variable after the first deploy, redeploy for it to take effect: **Deployments**, the three-dot menu on the latest one, **Redeploy**.

## 5. Check these settings once

- **Node.js version:** Project **Settings**, **General**, **Node.js Version**. Use **26.x** to match CI and `engines` in `package.json`.
- **Production branch:** Project **Settings**, **Git**. It should be `master`.
- **Deployment protection:** on the free plan, Vercel may protect preview URLs behind a login. That is expected. The production URL is public.

## 6. Logs and private links

The confirmation page lives at `/book/confirmed/<token>`, and the token is the customer's private key to their booking. **Vercel's request logs record URL paths**, so the token is in those logs for as long as Vercel keeps them, and anyone who can read the project's logs can open those bookings. Treat log access like database access: give it only to people who need it, and do not paste log lines into issues or chats.

The app itself never logs a token, and `src/lib/log-error.ts` logs only an error's type and Postgres code. The confirmation page also sends `Cache-Control: no-store`, `Referrer-Policy: no-referrer` and `X-Robots-Tag: noindex`, and loads no third-party scripts. An unknown token shows the generic not-found page with status **200**, not 404. That is deliberate: the page is streamed after its static shell, so the status cannot change once the lookup runs. The page is `noindex`, so search engines drop it. Step 5 adds the same private link to emails and the cancel and reschedule page, which has the same exposure.

## 7. Bot check and rate limits

The details step uses Cloudflare Turnstile, and the server counts attempts in the `rate_limits` table. Only **production** gets a real Turnstile widget. Your computer and Vercel **Preview** use Cloudflare's test keys.

### Keys and what they are for

| Name | Where | Production | Preview and your computer |
| --- | --- | --- | --- |
| `NEXT_PUBLIC_TURNSTILE_SITE_KEY` | Vercel, `.env.local` | The real site key | `1x00000000000000000000AA` |
| `TURNSTILE_SECRET_KEY` | Vercel (**Sensitive** in Production), `.env.local` | The real secret key | `1x0000000000000000000000000000000AA` |
| `RATE_LIMIT_SECRET` | Vercel (**Sensitive**), `.env.local` | A new random value | A different random value |

- The test keys come from Cloudflare's documentation ("Testing" under Turnstile). The test site key makes a dummy token, and the test secret accepts only that token. They work on any hostname, so Preview URLs, which change with every branch and commit, need no widget settings. The secret `2x0000000000000000000000000000000AA` always fails, which is useful for trying the failure screens.
- `NEXT_PUBLIC_TURNSTILE_SITE_KEY` is baked into the build, so **redeploy after changing it**.
- `RATE_LIMIT_SECRET` needs at least 32 random bytes, base64url. Create it with the command in `.env.example`. Only the hashes of client addresses depend on it, so changing it just resets the counters. Do not reuse `MANAGE_TOKEN_SECRET`.
- Without `RATE_LIMIT_SECRET` every booking and every slot lookup fails. Without the Turnstile keys the details step says the bot check is not set up.
- In production the server **refuses every booking** if `TURNSTILE_SECRET_KEY` or the site key is one of Cloudflare's test keys. A mistake here stops bookings, it does not let bots in.

### Create the production widget

1. Sign in at https://dash.cloudflare.com and open **Turnstile**. Click **Add widget**.
2. Name it `Kingsman Barbershop production`.
3. Under **Hostnames**, add the production hostname only, for example `your-project.vercel.app`. Take it from Vercel under **Settings**, **Domains**.
   - Cloudflare does not support wildcards: `*.vercel.app` is not accepted. A hostname you add also covers all of its subdomains.
   - Write a bare hostname. Cloudflare rejects `https://`, ports and paths.
   - Do not add `vercel.app` on its own. It belongs to every Vercel project, and Cloudflare's documentation does not say whether it accepts a shared platform domain.
   - I could not confirm from the documentation whether Cloudflare accepts a `*.vercel.app` project hostname. If the dashboard rejects yours, the production site needs a custom domain, and that domain goes here.
   - Do not add Preview hostnames or `localhost` to the production widget: it would only widen where the real keys work.
4. Leave the widget mode on **Managed**. The code asks for an invisible widget unless Cloudflare needs the visitor to do something.
5. Create it and copy the **site key** and the **secret key**. Treat the secret like a password.

### Set the variables

1. In Vercel, open **Settings**, **Environment Variables**. Add the three names from the table above, each twice with the matching environment ticked (Production or Preview). Never tick both for one value.
2. Check that **Automatically expose System Environment Variables** is on, on the same page. The app reads `VERCEL_ENV` (to refuse test keys in production) and `VERCEL` (to trust Vercel's client address header). If it is off, the test-key check silently does nothing and every visitor shares one rate limit.
3. Put the Preview values in `.env.local` too (`.env.example` shows them).
4. Redeploy Production and Preview (**Deployments**, the three-dot menu, **Redeploy**).

**GitHub needs nothing for this.** The deployed app reads its variables from Vercel. The end-to-end test in CI uses Cloudflare's public test keys, which are written in the workflow file and are not secrets (added in build step 4.6).

### Check it

1. On the Preview deployment, book an appointment. It should work with the test keys.
2. On production, book an appointment. It should work with the real widget. If you see "Something went wrong on our side", the server refused the keys: look in Vercel's runtime logs for "the Turnstile keys are missing or wrong for this environment" and check that production has real keys, not the `1x` and `2x` test keys.
3. Open `/api/health` on both.

### How the rate limit finds the client

The server reads the first value of the `x-forwarded-for` header, only when `VERCEL` is set. Vercel's documentation says it overwrites that header and does not forward outside values, to prevent spoofing, and says this about no other header. The address is never stored or logged: only an HMAC-SHA256 of it, keyed with `RATE_LIMIT_SECRET`, goes in the table, and rows older than a day are deleted. On your computer the header is ignored, so all local requests share one counter.

### Releases that add migrations

`0004_services_sort_order` and `0005_rate_limits` must be applied to production at release. The `release` job does it when you approve the `production` deployment, before the new code goes live. The pull request template (`.github/pull_request_template.md`) has a checklist for it.

## 8. Email and the daily job

Emails go through Resend. Create an account at https://resend.com and an API key with sending access.

| Name | Where | Value |
| --- | --- | --- |
| `RESEND_API_KEY` | Vercel (**Sensitive**), `.env.local` | The API key |
| `EMAIL_FROM` | Vercel, `.env.local` | `Kingsman Barbershop <onboarding@resend.dev>` until a domain is verified |
| `CRON_SECRET` | Vercel (**Sensitive**), `.env.local` | At least 32 random characters, a different value per environment |

- Without a verified domain, Resend delivers only to the address of your Resend account. To try an email, book with that address.
- Without `RESEND_API_KEY` or `EMAIL_FROM`, bookings still work and their emails wait in the `emails` table.
- Links in emails use the production domain in Production and the branch URL in Preview. Keep **Automatically expose System Environment Variables** on. `APP_URL` overrides them.
- `vercel.json` runs `/api/cron/emails` once a day at 12:00 UTC, **on the production deployment only**. Vercel sends `CRON_SECRET` with it. A failed run is not repeated: the next day's run sends what is waiting.
- To run it by hand on your computer, with `pnpm dev` running (PowerShell; the prompt keeps the secret out of your history):

  ```powershell
  $secret = Read-Host "CRON_SECRET from .env.local"
  Invoke-RestMethod http://localhost:3000/api/cron/emails -Headers @{ Authorization = "Bearer $secret" }
  Remove-Variable secret
  ```

  It sends every email waiting in the database your computer uses, including ones from Preview bookings, and marks them sent. Their links point at `APP_URL`, or at `localhost` without it, which only works on your computer. **If any Preview emails are waiting, set `APP_URL` in `.env.local` to that Preview's URL before starting `pnpm dev`.**

### Adding a domain later

1. In Resend, add a subdomain such as `mail.example.com` and create the DNS records it shows at your DNS provider.
2. When it shows as verified, set `EMAIL_FROM` to an address on it and redeploy.

Leave open and click tracking off (the default): tracking would rewrite the private link.

## 9. Staff login

| Name | Where | Value |
| --- | --- | --- |
| `BETTER_AUTH_SECRET` | Vercel (**Sensitive**), `.env.local` | At least 32 random characters. Its own value for Production |

Create it with the command in `.env.example`. Changing it signs every staff member out.

The owner's account is made once per database, after migration `0008_staff_login` is applied, with that database's **direct owner** string in `DATABASE_URL_UNPOOLED` (for `production`, set it as in [Running a migration by hand](#running-a-migration-by-hand) and remove it afterwards):

```powershell
pnpm db:target
pnpm staff:owner
```

It shows the host, asks for the email and name, and prints the password once. Sign in and change it. If it is forgotten, run `pnpm staff:owner --reset` against the same database. For `production`, set `DATABASE_URL_UNPOOLED` again first, check the host, and remove it afterwards: without it the command changes the database in `.env.local`, and production stays locked.

```powershell
pnpm db:target
pnpm staff:owner --reset
```

Barber logins are made by the owner in the app.

## Rolling back past step 7

Fix forward. Do not redeploy a version from before step 7 onto a database that has `0009_barber_day_view`, because the old code does not know the new rows:

- It counts pending and refused time off as time off, so those times cannot be booked.
- Its email job stops with an error at a "barber is away" email, and the emails queued after it are not sent.
- It marks the owner's unsent time off emails as skipped.

## Troubleshooting

- **`/api/health` returns 503:** the app cannot reach the database. Check that `DATABASE_URL` is set for the environment you are visiting, that it is the pooled string, and that it has no extra quotes or spaces. Then redeploy.
- **Build fails on Vercel but CI is green:** open the build log from the failed deployment. Compare Node versions first.
- **Vercel does not list the repository:** adjust the GitHub App permissions as in section 2, step 3.
- **Push is rejected:** run `git pull --rebase origin development`, then push again.
