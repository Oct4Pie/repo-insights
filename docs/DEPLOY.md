# Deploy to Workers Paid with Neon

Select a Neon branch in the dashboard. Export its pooled and direct TLS connection strings as `DATABASE_URL` and `DATABASE_URL_UNPOOLED`. Migrations use the direct URL. Point Hyperdrive at the same direct origin and disable query caching so revocation and lease checks see current state. [Cloudflare's Neon guide](https://developers.cloudflare.com/hyperdrive/examples/connect-to-postgres/postgres-database-providers/neon/)

Register a GitHub App with an HTTPS origin reachable by GitHub. Allow other accounts to install it for a multi-tenant service. [App registration](https://docs.github.com/en/apps/creating-github-apps/registering-a-github-app/registering-a-github-app)

- Homepage: the Worker origin
- OAuth callback: `<origin>/api/auth/callback`
- Setup: `<origin>/api/install/callback`
- Webhook: `<origin>/api/webhooks`
- Read permissions: Metadata, Administration, Contents, Issues, Pull requests
- Events: Installation and installation repositories, Repository, Star, Fork, Release, Issues, Issue comment, Pull request, Pull request review

Generate an App private key and webhook secret. The commands below use your production shell or secret manager and create billable resources.

```sh
cd app
npm ci
npm run migrate

npx wrangler login
npx wrangler hyperdrive create repo-insights-db --connection-string="$DATABASE_URL_UNPOOLED" --caching-disabled
npx wrangler queues create repo-insights-jobs
```

Set `hyperdrive[0].id` in `app/wrangler.jsonc` to the returned ID. Set `APP_ORIGIN`, `GITHUB_APP_ID`, `GITHUB_APP_SLUG`, and `GITHUB_CLIENT_ID` under `vars`. Leave `GITHUB_MODE` unset for live access. Pass the secrets with the deploy so they are available on the first Cron run.

```sh
npm run workers:build
node -e 'for (const key of ["DATABASE_URL_UNPOOLED","GITHUB_CLIENT_SECRET","GITHUB_PRIVATE_KEY","GITHUB_WEBHOOK_SECRET"]) {
  if (!process.env[key]) process.exit(1)
}' &&
node -e 'const keys=["DATABASE_URL_UNPOOLED","GITHUB_CLIENT_SECRET","GITHUB_PRIVATE_KEY","GITHUB_WEBHOOK_SECRET"];
  process.stdout.write(JSON.stringify(Object.fromEntries(keys.map(key=>[key,process.env[key]]))))' |
  npx wrangler deploy --secrets-file /dev/stdin
```

For notifications, also set `SMTP_URL`, `MAIL_FROM`, `FCM_PROJECT_ID`, `FCM_CLIENT_EMAIL`, and `FCM_PRIVATE_KEY` as needed. [Workers secrets](https://developers.cloudflare.com/workers/configuration/secrets/)

```sh
curl -fsS "$APP_ORIGIN/widgets" -o /dev/null
curl -fsS -D - "$APP_ORIGIN/widgets/cli/cli/stars.svg?days=90&theme=dark" -o /dev/null
npx wrangler tail
```

Sign in, install on a public repo with 20–5,000 stars, and check that the next scheduled run archives traffic. Enable Verified Stars and compare the badge with the report. Disable it and check that both URLs return 404.

## Notifications

On a real Android device, load a connected dashboard, reopen it offline, and trigger a spike notification. Check weekly digests and retries against the configured SMTP server. [Android build](../android/README.md)
