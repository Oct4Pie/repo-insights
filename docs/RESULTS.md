# Local results

Measured December 5, 2026 on an Apple M5 Max (18 CPU cores, 128 GiB RAM). Docker reported 18 available CPUs and 62.7 GiB of memory for its Linux VM. The web workload used Postgres 17.12 in Docker and a native Node process on macOS.

## Dashboard query

The benchmark seeded 50 repos with 730 daily observations each. It loaded 73,000 view and clone rows, 73,000 ranking snapshots, 36,500 release download snapshots, 36,500 star acquisitions and 5,250 conversations. The measured path includes Postgres execution, result transfer and TypeScript aggregation in the normal dashboard function. Each scope was measured 40 times sequentially after five warmups, with the full date range and its equal-length prior period.

| Scope | Median | p95 | Max |
| --- | ---: | ---: | ---: |
| All 50 repos | 172.0 ms | 317.1 ms | 443.6 ms |
| One repo | 14.0 ms | 17.0 ms | 17.4 ms |

Reproduce against a dedicated, migrated database with `cd app && npm run benchmark`. The workload is synthetic and runs through the DB driver. On a separate run while the local GH Archive backfill and test setup were active, p95 was 482.3 ms across all repositories and 37.2 ms for one. Other projects also shared the machine. The quieter run is in the table.

## GH Archive

The three public UTC hours beginning 2024-10-01 at 00:00 covered 235,136,759 compressed bytes. On this pass, Dagster loaded 562,067 events from the landed Parquet into DuckDB. dbt built 205,735 active repository-months and two cohorts, and all seven dbt data tests passed. Spark 3.5.8 with `local[6]` completed the Parquet backfill in **15.72 seconds** of wall time. A bidirectional comparison found zero differences across all normalized event columns between Spark and dbt staging. The unknown-age cohort contained 187,193 active repositories in the sampled hours.

Reproduce the build and parity check with the [pipeline commands](../pipeline/README.md#run-on-three-real-gh-archive-hours). The timing includes JVM startup and Parquet output.

## Accessibility

Lighthouse scored the Docker production build **100/100** on the home page and **100/100** on the signed-in dashboard after fixture data synced. The audit ran in headless Chromium with Lighthouse's default mobile settings. Reproduce with `cd app && npm run lighthouse` while the demo is running.

## First-pass verification

- The Playwright suite passed two Chromium journeys. These cover session and installation flow, first sync, activity, sharing, CSV, scoped Android credentials, deletion, and cross-tenant access. The authenticated dashboard had zero axe violations.
- Android built its debug APK and passed its two JVM tests and Android lint. On an API 35 ARM64 emulator, the app loaded the combined and Archify dashboards. A cold launch after removing its server connection showed the same selected repository and totals from the encrypted cache.
- The real SMTP transport delivered one digest and one spike notification to a local Mailpit sink. Rerunning the worker produced no extra messages in that check.
- GCP Terraform passed formatting, provider schema validation and TFLint locally.

## Test suite

Measured December 5, 2026 on the same Apple M5 Max (18 CPU cores, 128 GiB RAM). The second and third passes ran native Node.js 22.18, Python 3.12 and JDK 17, desktop Chromium, and disposable Postgres 17 in Docker. Web and browser tests used synthetic GitHub responses and seeded Postgres data. The second-pass pipeline fixture landed 233 events from six synthetic archive hours. dbt produced 229 unique events, 14 repository-months and 10 cohorts. Spark `local[2]` matched every normalized event and UTC month from dbt after discarding three malformed rows added to the explicit Parquet input.

| Suite | First pass | Second pass | Third pass |
| --- | ---: | ---: | ---: |
| Web and Postgres (Vitest) | 5 | 31 | 37 |
| Desktop Chromium (Playwright) | 2 | 4 | 4 |
| Archive and transforms (pytest) | 1 | 5 | 5 |
| Android JVM (JUnit) | 2 | 4 | 4 |
| **Total** | **10** | **44** | **50** |

The pipeline fixture also ran all seven existing dbt data tests within pytest. Those checks are outside the totals in the table. Code coverage was not measured. Run `make test` to reproduce the third pass.
