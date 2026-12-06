# Local results

Measured December 5, 2026 Pacific time on an Apple M5 Max with 18 CPU cores and 128 GiB of RAM. Postgres 17.12 ran in Docker on ARM64. The web checks used Node.js 22.18, Chromium, and local Wrangler 4.148.0.

## SVG request latency

A fresh local Docker checkout served all five 90-day dark fixture SVG endpoints over loopback. The 90-day parameter is ignored for release downloads. The first request to each card took 15.9–154.9 ms, with activity first and later cards able to reuse overlapping projected data. The warm workload made 50 sequential GETs across the five cards, 10 per card, and read the full SVG bodies with no browser or CDN cache.

| Requests | Median | p95 | Max |
| ---: | ---: | ---: | ---: |
| 50 | 6.1 ms | 9.6 ms | 16.8 ms |

The timings include Docker networking, Postgres snapshot reads, and SVG rendering. The fixture avoids upstream network time. Reproduce with `./scripts/start.sh` from a fresh checkout and time repeated GETs to `/widgets/demo/archify/<type>.svg?days=90&theme=dark` on its loopback URL.

## Verification

| Suite | Passing cases |
| --- | ---: |
| Vitest unit and Postgres integration | 52 |
| Chromium journeys | 5 |
| Python archive tests | 5 |
| Android JVM | 4 |

The OpenNext build and local Wrangler smoke test also passed. A triggered Cron event dispatched the archive, verification, and alert jobs. The archive recorded 28 traffic rows. The seeded verification run scored 36 profiles and returned 72% estimated organic share. After revocation the report and badge both returned 404. The Worker also served a stale SVG and refreshed it after the response. The fixture number measures application behavior on synthetic data. It has no statistical interpretation for real repositories.

The fresh Docker checkout opened the widget builder and completed the fixture sign-in, installation, and scheduled report flow. The [fixture screenshot](media/widgets.png) came from that running app. The README shows the [live activity chart](media/live-widgets.png).

A separate fresh Docker checkout rendered all five 28-day dark cards for `cli/cli` using 16 unauthenticated GitHub REST requests. The activity chart showed 196 commits, 120 pull requests, and 114 issues. The star chart showed 676 stars from GitHub’s aggregate history for the displayed dates.

## GH Archive coverage check

HTTP HEAD returned 88,595,845 compressed bytes for 2025-08-15 at 16:00 UTC, 59,178,723 for 2025-09-18 at 16:00 UTC, and 3,767,696 for 2026-12-03 at 16:00 UTC. Compressed size is a proxy for coverage. The historical chart cutoff also reflects reported loss of event volume. [GH Archive coverage discussion](https://github.com/igrigorik/gharchive.org/issues/312)

## Historical archive dashboard query

The original archive workload used Postgres 17.12 in Docker and native Node on the same M5 Max. It seeded 50 repos with 730 daily observations each. It loaded 73,000 view and clone rows, 73,000 ranking snapshots, 36,500 release download snapshots, 36,500 star acquisitions and 5,250 conversations. The measured path includes Postgres execution, result transfer and TypeScript aggregation in the normal dashboard function. Each scope was measured 40 times sequentially after five warmups, with the full date range and its equal-length prior period.

| Scope | Median | p95 | Max |
| --- | ---: | ---: | ---: |
| All 50 repos | 172.0 ms | 317.1 ms | 443.6 ms |
| One repo | 14.0 ms | 17.0 ms | 17.4 ms |

Reproduce against a dedicated, migrated database with `cd app && npm run benchmark`. The workload is synthetic and runs through the DB driver. With an archive backfill running concurrently, p95 rose to 482.3 ms across all repositories and 37.2 ms for one.

## Historical GH Archive pipeline

The three public UTC hours beginning 2024-10-01 at 00:00 covered 235,136,759 compressed bytes. Dagster loaded 562,067 events from the landed Parquet into DuckDB. dbt built 205,735 active repository-months and two cohorts, and all seven dbt data tests passed. Spark 3.5.8 with `local[6]` completed the Parquet backfill in **15.72 seconds** of wall time. A bidirectional comparison found zero differences across all normalized event columns between Spark and dbt staging. The unknown-age cohort contained 187,193 active repositories in the sampled hours.

Reproduce the build and parity check with the [pipeline commands](../pipeline/README.md#run-on-three-real-gh-archive-hours). The timing includes JVM startup and Parquet output.
