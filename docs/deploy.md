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
5. Open a pull request from `development` into `master` and merge it once CI is green. Vercel deploys `master` as production by default, and `master` currently only holds the plan.

## 2. Connect the repository to Vercel

1. Sign in at https://vercel.com with your GitHub account.
2. Click **Add New**, then **Project**.
3. Find `barbershop` in the list and click **Import**. If it is missing, click **Adjust GitHub App Permissions** and give Vercel access to that repository.
4. On the configure screen, check these values and leave the rest alone:
   - Framework Preset: **Next.js** (detected automatically)
   - Root Directory: `./`
   - Install, build and output settings: the defaults. Vercel detects pnpm from `pnpm-lock.yaml`.
5. Do **not** click Deploy yet. Open **Environment Variables** on the same screen and add the variable in the next section.

## 3. Set the environment variables on Vercel

Add one variable:

| Name | Value | Environments |
| --- | --- | --- |
| `DATABASE_URL` | The pooled Neon connection string (host contains `-pooler`) | Production and Preview |

Steps:

1. Type `DATABASE_URL` as the name.
2. Paste the pooled connection string from your Neon dashboard (or from your own `.env.local`) as the value.
3. Keep Production and Preview ticked. Turn on **Sensitive** if the option is shown.
4. Click **Add**.

Notes:

- **`DATABASE_URL_UNPOOLED` is not needed on Vercel.** Only `drizzle-kit` migrations use it, and you run those from your own computer. Leaving it out means a leaked deployment cannot run migrations.
- **Preview deployments share the same database** as production, because they use the same `DATABASE_URL`. That is fine for step 1. Later, when there are real tables, create a Neon branch for previews.
- Never paste real connection strings into GitHub, an issue or a chat. If one leaks, reset the password in Neon and update Vercel and `.env.local`.

## 4. Deploy and check

1. Click **Deploy**. The first build takes about a minute.
2. Open the deployment URL. You should see **Barbershop booking** and "The app is running."
3. Open `<your-url>/api/health`. You should see `{"status":"ok","database":"up","timestamp":"..."}`.

If you add or change an environment variable after the first deploy, redeploy for it to take effect: **Deployments**, the three-dot menu on the latest one, **Redeploy**.

## 5. Check these settings once

- **Node.js version:** Project **Settings**, **General**, **Node.js Version**. Use **26.x** to match CI and `engines` in `package.json`.
- **Production branch:** Project **Settings**, **Git**. It should be `master`.
- **Deployment protection:** on the free plan, Vercel may protect preview URLs behind a login. That is expected. The production URL is public.

## Troubleshooting

- **`/api/health` returns 503:** the app cannot reach the database. Check that `DATABASE_URL` is set for the environment you are visiting, that it is the pooled string, and that it has no extra quotes or spaces. Then redeploy.
- **Build fails on Vercel but CI is green:** open the build log from the failed deployment. Compare Node versions first.
- **Vercel does not list the repository:** adjust the GitHub App permissions as in section 2, step 3.
- **Push is rejected:** run `git pull --rebase origin development`, then push again.
