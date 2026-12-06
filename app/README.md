# Web app

Use `./scripts/start.sh` from the root for Docker or run against a dedicated local Postgres. Set `DATABASE_URL` and `DATABASE_URL_UNPOOLED`, set `GITHUB_MODE=fixture`, and set `APP_ORIGIN` to your loopback URL.

```sh
cd app
npm ci
npm run migrate
npm run dev -- --port <free-port>
```

Run `npm run worker -- --once` for one scheduled cycle. For local Wrangler, set `CLOUDFLARE_HYPERDRIVE_LOCAL_CONNECTION_STRING_HYPERDRIVE="$DATABASE_URL"`, then run:

```sh
npm run workers:build
npm run workers:dev -- --port <free-port> --var GITHUB_MODE:fixture \
  --var APP_ORIGIN:"$APP_ORIGIN" --var DATABASE_URL_UNPOOLED:"$DATABASE_URL_UNPOOLED"
```

Trigger Cron at `/__scheduled`. From the root, `TEST_PART=web make test` runs against disposable Postgres without loading local app secrets.

## API

- Public widgets use `GET /widgets/{owner}/{repo}/{type}.svg` with `days=28|90` and `theme=light|dark`.
- Opt-in URLs expose `GET /verified/{id}`, its `badge.svg`, and the separate traffic APIs `GET /api/public/{id}` and `POST /api/graphql`. The traffic badge at `/api/public/{id}/badge.svg` shows views over 30 UTC days and caches for 60 seconds.
- `GET /api/dashboard` accepts a browser session or Android bearer token, with optional `repo`, inclusive UTC `start` and `end`, and `format=csv`.
- Browser sessions can reconnect to `GET /api/events` with their last event ID and filter by `repo`.
- Same-origin browser writes use `PATCH /api/repos/{id}` (action `sync`, `share`, or `verification`, with `enabled` for toggles), `PATCH` or `DELETE /api/account`, and `POST /api/mobile-session` for a scoped token.
- `PUT /api/device` registers an Android push token. `POST /api/webhooks` verifies GitHub's signature over the original bytes.

```sh
curl http://localhost:3000/api/graphql \
  -H 'content-type: application/json' \
  --data '{"query":"query ($id:ID!) { dashboard(id:$id) { names current { views clones stars } daily { day views } } }","variables":{"id":"PUBLIC_UUID"}}'
```
