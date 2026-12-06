# Repo Insights

Repo Insights archives GitHub repository traffic before GitHub's 14-day window rolls over. Maintainers can compare periods, see where visits came from, track stars and release downloads, and measure time to the first maintainer response. An opt-in public dashboard, SVG badge and GraphQL API expose aggregate stats. A GH Archive pipeline builds comparison cohorts, and a Kotlin companion shows dashboards offline and supports traffic-spike notifications.

**Real users: 0.** The local demo uses synthetic Archify and ToolBridge data. There is no hosted deployment yet.

## Run the demo

From the repository root, with Docker running:

```sh
docker compose up --build
```

Open [http://localhost:3000](http://localhost:3000). Choose **Sign in with GitHub**, then **Connect repositories**. Both actions use the local fixture provider. Allow the worker a few seconds, then refresh the dashboard. Select a repository for sharing controls, or leave **All repositories** selected. Try the date filters, daily data table, CSV export, public link and badge.

Account deletion clears the demo account, its sessions, and all its archived metrics. Stop the containers with `docker compose down`. Docker keeps the Postgres data volume for the next run.

## Run the tests

Run `make test` from the repository root. It starts a disposable Postgres container and runs the web, browser, pipeline, and Android suites. See the [test prerequisites and coverage](docs/REVIEW_GUIDE.md#tests).

## Review

- [Architecture and design decisions](docs/DESIGN.md)
- [Code reading order and interview questions](docs/REVIEW_GUIDE.md)
- [Local measurements](docs/RESULTS.md)
- [Deployment and verification left to run](docs/NEXT_STEPS.md)
- [Web and APIs](app/README.md) · [Data engineering](pipeline/README.md) · [Android](android/README.md)

Built with AI coding agents. Verification used a real Postgres container, Vitest, Playwright in Chromium, Lighthouse, real public GH Archive data with DuckDB and local Spark, dbt tests, a Gradle Android build with JVM tests and lint, and offline Terraform validation. GitHub responses in the demo and tests are synthetic examples based on the published API schemas. Hosted provider checks and user adoption are listed in [Next steps](docs/NEXT_STEPS.md).
