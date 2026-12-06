# Web app and sync worker

This part can run independently with Node.js 22, npm, and Postgres. Database migrations, app server and worker run as separate processes or Docker targets.

## Development

Run `./scripts/start.sh` from the repository root for the local Docker app. It starts Postgres, applies migrations, runs the Next server, and runs the local schedule. Docker binds the web port to loopback. Data is stored in the project's volume.

Run `TEST_PART=web make test` from the root to build OpenNext, start Wrangler in local mode, and verify the Worker against Docker Postgres. The test runner stages the versioned app files into a scratch directory and supplies both database connection strings. It also runs Vitest and Playwright.

To work on a fresh local app checkout with a dedicated Postgres instance, set `DATABASE_URL` and `DATABASE_URL_UNPOOLED` to that instance. Set `GITHUB_MODE=fixture` and set `APP_ORIGIN` to the loopback URL you use.

```sh
cd app
npm ci
npm run migrate
npm run dev -- --port <free-port>
```

Run `npm run worker -- --once` with the same environment to run one scheduled cycle. For a local Worker, export `CLOUDFLARE_HYPERDRIVE_LOCAL_CONNECTION_STRING_HYPERDRIVE="$DATABASE_URL"`, run `npm run workers:build`, then `npm run workers:dev -- --port <free-port> --var GITHUB_MODE:fixture --var APP_ORIGIN:"$APP_ORIGIN" --var DATABASE_URL_UNPOOLED:"$DATABASE_URL_UNPOOLED"`. Use `/__scheduled` to trigger the configured schedule manually.

## API

| Route | Access | Purpose |
| --- | --- | --- |
| `GET /widgets/{owner}/{repo}/{type}.svg` | Public | Live README chart with `days=28\|90` and `theme=light\|dark`. |
| `GET /verified/{id}`, `GET /verified/{id}/badge.svg` | Opt-in public ID | Aggregate estimate and badge. |
| `GET /api/dashboard` | Browser session or Android bearer | Supported inputs are `repo`, ISO `start` and `end`, and `format=csv`. Dates are inclusive UTC dates. |
| `GET /api/events` | Browser session | SSE activity with optional `repo`. A reconnect sends its last event ID and continues from there. |
| `PATCH /api/repos/{id}` | Same-origin browser session | Queue a sync, change sharing, or change verification consent. Use `{"action":"sync"}`, `{"action":"share","enabled":true}`, or `{"action":"verification","enabled":true}`. |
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
