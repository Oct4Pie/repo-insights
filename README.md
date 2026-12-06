# Repo Insights

Repo Insights helps open-source maintainers keep GitHub traffic after the 14-day window closes. Compare views, clones, stars, release downloads and maintainer response times across repositories, or share a read-only dashboard.

![Repo Insights dashboard in Chromium showing views, clones, stars and a daily traffic chart for two fixture repositories](docs/media/dashboard.png)

The screenshot uses fixture data for Archify and ToolBridge. **Real users: 0.** The demo runs locally.

## Run

```sh
docker compose up --build --wait
```

Open [localhost:3000](http://localhost:3000), choose **Sign in with GitHub**, then **Connect repositories**. The fixture worker syncs within a few seconds. Refresh to see the charts. Stop the demo with `docker compose down`.

## Test

```sh
make test
```

[Prerequisites and what the suite covers](docs/REVIEW_GUIDE.md#tests)

## Architecture

Next.js serves dashboards, REST, GraphQL and an SSE activity feed. A separate worker collects GitHub metrics into Postgres. Dagster, DuckDB, Spark and dbt turn public GH Archive events into comparison cohorts. The Jetpack Compose companion caches dashboards for offline use. [Design and tradeoffs](docs/DESIGN.md)

## Measured results

Lighthouse accessibility scored **100/100** on both the home page and signed-in dashboard. The [local results](docs/RESULTS.md) include dashboard query timings for 50 repositories with two years of daily data and the three-hour GH Archive workload.

## How this was built

Built with AI coding agents. Verified with a code review, automated tests against Postgres and Chromium, a public GH Archive backfill, an Android build and a fresh-clone run. [Review guide](docs/REVIEW_GUIDE.md) · [Hosted checks and launch steps](docs/NEXT_STEPS.md)
