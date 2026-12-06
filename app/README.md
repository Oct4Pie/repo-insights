# Web app and sync worker

This part can run independently with Node.js 22, npm, and Postgres. Database migrations, app server and worker run as separate processes or Docker targets.

## Development

Start only the database from the repository root with `docker compose up -d --wait postgres`. Then run:

```sh
cd app
npm ci
export DATABASE_URL=postgres://postgres:local-insights@127.0.0.1:55432/insights
export GITHUB_MODE=fixture APP_ORIGIN=http://localhost:3000
npm run migrate
npm run dev
```

Run `npm run worker` with the same environment in a second terminal. Use `npm run worker -- --once` for a one-shot scheduler. `DATABASE_URL`, `APP_ORIGIN`, GitHub App settings, notification providers and pool size are environment variables. See [the example](.env.example).

## Verify

Run `make test` from the repository root for the full suite and an automatically managed database. For web-only work, use a dedicated Postgres database because tests create and delete fixture accounts. Without `DATABASE_URL`, local app commands use the demo database at `127.0.0.1:55432/insights`.

```sh
docker compose exec -T postgres createdb -U postgres insights_test
cd app
export DATABASE_URL=postgres://postgres:local-insights@127.0.0.1:55432/insights_test
npm ci
npm run migrate
npm run lint
npm run typecheck
npm test
npx playwright install chromium
npm run e2e
npm run build
```

With the Docker demo running, `npm run lighthouse` exercises the production home page and signed-in dashboard against Chromium. It exits nonzero below 95 and writes reports to `../.local/lighthouse/`. Set `LIGHTHOUSE_OUTPUT` to use another directory.

## API

| Route | Access | Purpose |
| --- | --- | --- |
| `GET /api/dashboard` | Browser session or Android bearer | Supported inputs are `repo`, ISO `start` and `end`, and `format=csv`. Dates are inclusive UTC dates. |
| `GET /api/events` | Browser session | SSE activity with optional `repo`. A reconnect sends its last event ID and continues from there. |
| `PATCH /api/repos/{id}` | Same-origin browser session | Queue a sync or change public sharing. Use `{"action":"sync"}` or `{"action":"share","enabled":true}`. |
| `PATCH /api/account`, `DELETE /api/account` | Same-origin browser session | Set or clear email preferences, or delete the signed-in account. |
| `POST /api/mobile-session` | Same-origin browser session | Mint a scoped Android token. Only the hash is stored. |
| `PUT /api/device` | Android bearer | Associate a Firebase device token with the signed-in account. |
| `POST /api/webhooks` | GitHub signature | Handle GitHub deliveries against the original request bytes. |
| `GET /api/public/{id}` | Opt-in public ID | Date-filtered aggregate statistics. |
| `GET /api/public/{id}/badge.svg` | Opt-in public ID | Views over the most recent 30 UTC days, with a 60-second shared-cache lifetime. |
| `POST /api/graphql` | Opt-in public ID | Public aggregate read API with a bounded request body, token count, query cost, and date window. |

```sh
curl http://localhost:3000/api/graphql \
  -H 'content-type: application/json' \
  --data '{"query":"query ($id:ID!) { dashboard(id:$id) { names current { views clones stars } daily { day views } } }","variables":{"id":"PUBLIC_UUID"}}'
```

Fixture wire formats follow GitHub's [repository traffic](https://docs.github.com/en/rest/metrics/traffic) and [starring](https://docs.github.com/en/rest/activity/starring) references. Fixture counts, actor IDs, and error responses are synthetic.

From the repository root, `TEST_PART=web make test` runs this part’s CI checks.
