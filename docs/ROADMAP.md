# Roadmap

The next release milestone is a hosted smoke test with a public repository and a real GitHub App. Check installation, traffic permissions, anonymous embeds, and verification opt-in and revocation. After that, measure upstream budget utilization and cache hit rates before increasing refresh frequency. Extend Verified Stars coverage only when a larger-repository sampling design can publish meaningful denominators and comparable burst counts.

## Deploy to Workers Paid with Neon

Use a clean checkout. Create or select a Neon branch in the Neon dashboard. Get the pooled and direct connection strings from its connection details, using TLS. Supply them as `DATABASE_URL` and `DATABASE_URL_UNPOOLED` in your shell. Use the same database throughout. The migration runner uses the direct URL. Configure Hyperdrive against the direct origin so there is a single pool between the Worker and Postgres. Disable Hyperdrive's query result cache so revocation and lease checks see current state. [Cloudflare's Neon connection guide](https://developers.cloudflare.com/hyperdrive/examples/connect-to-postgres/postgres-database-providers/neon/)

Register a GitHub App that can be installed on other accounts if you plan to operate a multi-tenant instance. Choose an HTTPS origin reachable by GitHub, such as your Worker URL. [GitHub App registration](https://docs.github.com/en/apps/creating-github-apps/registering-a-github-app/registering-a-github-app) · [Traffic API permissions](https://docs.github.com/en/rest/metrics/traffic)

| Setting | Value |
| --- | --- |
| Homepage | Your Worker origin |
| OAuth callback | `<origin>/api/auth/callback` |
| Setup URL | `<origin>/api/install/callback` |
| Webhook | `<origin>/api/webhooks` |
| Repository access | Metadata, Administration, Contents, Issues, and Pull requests, all read-only |
| Subscribe to | Installation and installation repositories, Repository, Star, Fork, Release, Issues, Issue comment, Pull request, Pull request review |

Put the App ID, slug and client ID in your deployment environment alongside `APP_ORIGIN`. Generate a GitHub App private key and a random webhook secret. Set the client secret, private key, webhook secret and direct Postgres URL through Workers secrets. The installed sync and alert jobs hold session advisory locks, so give them a direct connection. A GitHub App's stargazer permission should be confirmed by running a verification scan on an installed public repository.

From the repository root, run the following with your production environment variables supplied through your secret manager or shell. The Cloudflare commands create or change billable resources.

```sh
cd app
npm ci
npm run migrate

npx wrangler login
npx wrangler hyperdrive create repo-insights-db --connection-string="$DATABASE_URL_UNPOOLED" --caching-disabled
npx wrangler queues create repo-insights-jobs
```

Set `hyperdrive[0].id` in `app/wrangler.jsonc` to the returned ID. Set `APP_ORIGIN`, `GITHUB_APP_ID`, `GITHUB_APP_SLUG`, and `GITHUB_CLIENT_ID` under `vars` in the deployment config. Leave `GITHUB_MODE` unset for live access. Then deploy with the secrets in the same operation so the initial Cron starts with the right bindings.

```sh
npm run workers:build
node -e 'for (const key of ["DATABASE_URL_UNPOOLED","GITHUB_CLIENT_SECRET","GITHUB_PRIVATE_KEY","GITHUB_WEBHOOK_SECRET"]) {
  if (!process.env[key]) process.exit(1)
}' &&
node -e 'const keys=["DATABASE_URL_UNPOOLED","GITHUB_CLIENT_SECRET","GITHUB_PRIVATE_KEY","GITHUB_WEBHOOK_SECRET"];
  process.stdout.write(JSON.stringify(Object.fromEntries(keys.map(key=>[key,process.env[key]]))))' |
  npx wrangler deploy --secrets-file /dev/stdin
```

Use the same secret storage for optional `SMTP_URL`, `MAIL_FROM`, `FCM_PROJECT_ID`, `FCM_CLIENT_EMAIL`, and `FCM_PRIVATE_KEY` if you enable notifications. Keep the process environment free of fixture settings. [Workers secrets](https://developers.cloudflare.com/workers/configuration/secrets/)

```sh
curl -fsS "$APP_ORIGIN/widgets" -o /dev/null
curl -fsS -D - "$APP_ORIGIN/widgets/cli/cli/stars.svg?days=90&theme=dark" -o /dev/null
npx wrangler tail
```

In a browser, sign in, install on one repository, and confirm that the next scheduled run archives traffic. Enable Verified Stars on a public repository with 20–5,000 stars. Check that the badge and report match, then disable it and confirm both former URLs return 404. Production runtime, live OAuth, and delivery through optional notification providers require a hosted check.

## Android and notifications

The Android companion uses a scoped dashboard token and stores its offline cache locally. Build it with the Firebase Android identifiers only if enabling push. Confirm that a real device can load a connected dashboard online, reopen it offline, and receive a spike notification. Check weekly digests and retry behavior against the configured SMTP server.
