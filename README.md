# Repo Insights

Embed GitHub activity, stars, and releases in a README. Install the GitHub App to archive traffic and opt in to a sampled Verified Stars estimate.

![Live GitHub CLI activity in the widget builder](docs/media/live-widgets.png)

## Quick start

Use Docker Compose and Node.js 22.19 or later.

```sh
./scripts/start.sh
```

Open the printed URL and copy the widget’s embed code. For live public data, run `GITHUB_MODE=live ./scripts/start.sh` and try `cli/cli`. Warm SVGs took 9.6 ms p95 in the [local benchmark](docs/RESULTS.md).

[Migrate OSS Insight widgets](docs/MIGRATION.md) · [Deploy on Cloudflare with Neon](docs/DEPLOY.md) · [Design](docs/DESIGN.md) · [MIT](LICENSE)

I used AI coding tools. `make test` checks widget rendering and access changes when an installation or consent is revoked.
