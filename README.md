# Repo Insights

Repo Insights makes GitHub charts you can embed in a README. Install the GitHub App to archive repository traffic and optionally publish a Verified Stars estimate.

OSS Insight froze its README widgets on December 4, 2026, leaving maintainers with stale charts. GitHub's aggregate star history can power public charts, while the installed app can use individual stargazer data for the estimate. [Shutdown notice](https://ossinsight.io/blog/ossinsight-is-shutting-down) · [Maintainer migration](https://github.com/hiddify/hiddify-app/issues/2668) · [GitHub star history API](https://docs.github.com/en/rest/activity/starring#get-repository-star-history)

![Live GitHub CLI activity in the widget builder](docs/media/live-widgets.png)

## Quick start

Install Docker Compose and Node.js 22 or newer, then run:

```sh
./scripts/start.sh
```

Open the printed URL and copy a light/dark embed from the widget builder. In the dashboard, sign in and connect Archify to try traffic sync and Verified Stars with fixture data. The scheduler checks every minute. Press Ctrl+C to stop. Reuse a unique `COMPOSE_PROJECT_NAME` to keep the same archive on the next run.

For live public widgets, run `GITHUB_MODE=live ./scripts/start.sh` and try `cli/cli`. See the [migration guide](docs/MIGRATION.md) for old embeds and the [deployment runbook](docs/DEPLOY.md) for a public instance.

## Alternatives

- [RepoStars](https://github.com/TheOrcDev/repostars) compares full star histories. Repo Insights shows shorter windows alongside activity, contributors, response times, and downloads.
- [OSS Insight](https://next.ossinsight.io/widgets) offered organization, developer, and regional charts. Repo Insights covers common repository embeds.
- [Repohistory](https://github.com/repohistory/repohistory) focuses on traffic history. Repo Insights also serves widgets without an installation.

## Tests and results

Use Node.js 22.19+, Python 3.12, JDK 17, Docker Compose, Android SDK platform 35, and build-tools 35.0.0.

```sh
make test
```

CI runs the same command with `TEST_PART` set to each component. Local p95 was 9.6 ms for warm SVGs, 317 ms for a 50-repo dashboard, and 17 ms for a one-repo dashboard. [Workloads and results](docs/RESULTS.md)

## How it was built

AI coding agents helped implement the app. Source review, automated tests, and local measurements checked the implementation. [Design](docs/DESIGN.md) · [Web development and API](app/README.md) · [Roadmap](docs/ROADMAP.md)

[MIT License](LICENSE)
