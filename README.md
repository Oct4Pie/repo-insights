# Repo Insights

Repo Insights gives open-source maintainers live GitHub charts to embed in READMEs. Connect the GitHub App to publish an aggregate Verified Stars estimate and keep your repository's traffic history.

OSS Insight froze its README widgets on December 4, 2026. Projects like hiddify-app received notices to migrate their embeds. GitHub now offers aggregate star history while restricting lists of individual stargazers, which gives public charts and installed verification different data sources. [OSS Insight shutdown](https://ossinsight.io/blog/ossinsight-is-shutting-down) · [Maintainer notice](https://github.com/hiddify/hiddify-app/issues/2668) · [GitHub aggregate star history](https://docs.github.com/en/rest/activity/starring#get-repository-star-history)

![Repo Insights widget builder showing live GitHub CLI activity in Chromium](docs/media/live-widgets.png)

## Quick start

With Docker Compose and Node.js 22 or newer installed, run from your checkout:

```sh
./scripts/start.sh
```

Open the printed `/widgets` URL when the server is ready. Pick a widget and copy the responsive light/dark embed. This local demo uses synthetic GitHub data. Try **Dashboard → Sign in with GitHub → Connect repositories** to explore the archive and enable Verified Stars for Archify. The local scheduler checks for work every minute. Press Ctrl+C to stop the demo. To persist the same archive across launches, set `COMPOSE_PROJECT_NAME` to the same unique name each time.

For live **public** widgets locally, use `GITHUB_MODE=live ./scripts/start.sh`. Enter a public repository such as `cli/cli`. GitHub’s public rate limit applies to live charts. For embeds that README readers can reach and a production GitHub App, use the [Workers and Neon runbook](docs/ROADMAP.md). Replacing an existing embed takes one URL change for supported shapes. [OSS Insight migration guide](docs/MIGRATION.md)

## Alternatives

- **RepoStars** specializes in comparing full star histories and offers more themes and image exports. Repo Insights offers shorter star windows alongside activity, contributor, response-time and download widgets. [RepoStars](https://github.com/TheOrcDev/repostars)
- **OSS Insight** covered a broader catalog including organization, developer, and regional charts. Repo Insights replaces common repository embeds and adds an installed, revocable star estimate. [OSS Insight catalog](https://next.ossinsight.io/widgets)

- **Repohistory** focuses on long-term GitHub traffic and includes its own analytics dashboard. Repo Insights adds widgets you can embed without an installation. [Repohistory](https://github.com/repohistory/repohistory)

## Verification and measurements

```sh
make test
```

The suite runs unit and Postgres integration tests, Chromium journeys, OpenNext/Wrangler smoke tests, the historical archive pipeline, and Android checks. Install Node.js 22.19+, Python 3.12, JDK 17, Docker Compose, and Android SDK platform 35 with build-tools 35.0.0. CI uses the same command for each component via `TEST_PART`.

The local Docker build served 50 warm fixture SVG requests at **9.6 ms p95** on an Apple M5 Max. The historical dashboard workload took **317 ms p95** across 50 repositories and **17 ms p95** for one. [Workloads and local results](docs/RESULTS.md)

## How this was built

Built with AI coding agents and checked through source review, automated tests, and local measurements. [Design](docs/DESIGN.md) · [Development and API](app/README.md) · [Roadmap](docs/ROADMAP.md)

[MIT License](LICENSE)
