# Testing

There are three kinds of tests:

| Command         | What it runs                                         | Needs                 |
| --------------- | ---------------------------------------------------- | --------------------- |
| `pnpm test`     | Unit tests (`src/**/*.test.ts`)                       | Nothing               |
| `pnpm test:db`  | Database tests (`src/**/*.db.test.ts`)                | The local test database |
| `pnpm test:e2e` | Playwright smoke tests                                | Nothing (starts the dev server) |

CI runs all three only for pushes to `development` and `master`, and for pull requests into them.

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

Never point `DATABASE_URL` of a hand-started dev server at Neon for this. Set the
variables inline for the one command, with the local URL.

