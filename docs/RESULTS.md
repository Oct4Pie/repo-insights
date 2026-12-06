# Local results

December 5, 2026 Pacific time. Apple M5 Max, 18 cores, 128 GiB RAM, ARM64 Docker Postgres 17.12, Node 22.18, Chromium, and Wrangler 4.148.0.

## Latency

| Workload | Requests | Median | p95 | Max |
| --- | ---: | ---: | ---: | ---: |
| Warm fixture SVGs | 50 | 6.1 ms | 9.6 ms | 16.8 ms |
| Dashboard, 50 repos | 40 | 172.0 ms | 317.1 ms | 443.6 ms |
| Dashboard, one repo | 40 | 14.0 ms | 17.0 ms | 17.4 ms |

SVGs ran over loopback with full body reads and no browser or CDN cache. First hits took 15.9–154.9 ms. Start with `./scripts/start.sh` and send 10 sequential GETs per card to `/widgets/demo/archify/<type>.svg?days=90&theme=dark`. Downloads always use the latest 8 releases.

The dashboard includes SQL, result transfer, and TypeScript aggregation over the full range and an equal prior period, after 5 warmups. The fixture seeded 730 days per repo, 73,000 view and clone rows, 73,000 rankings, 36,500 download snapshots, 36,500 star acquisitions, and 5,250 conversations. During backfill, p95 rose to 482.3 ms for 50 repos and 37.2 ms for one. Run `npm run benchmark` in `app/` with a dedicated, migrated database.

## Test run

| Suite | Passes |
| --- | ---: |
| Vitest with Postgres | 52 |
| Chromium | 5 |
| Python archive | 5 |
| Android JVM | 4 |

OpenNext built and Wrangler ran archive, verification, and alert jobs. Fixture sync wrote 28 traffic rows. The scan scored 36 profiles at 72% estimated organic share, and both public URLs returned 404 after revocation. A stale SVG refreshed after the response.

A fresh Docker checkout completed [fixture sign-in and installation](media/widgets.png). The [live demo](media/live-widgets.png) used 16 anonymous calls for five `cli/cli` cards. It showed 196 commits, 120 PRs, 114 issues, and 676 stars across the displayed dates. [Historical dashboard](media/dashboard.png)

## Archive

HEAD checks at 16:00 UTC returned 88,595,845 compressed bytes on 2025-08-15, 59,178,723 on 2025-09-18, and 3,767,696 on 2026-12-03. File size is a proxy for event coverage. [Coverage discussion](https://github.com/igrigorik/gharchive.org/issues/312)

For 3 UTC hours from 2024-10-01 00:00, Dagster loaded 562,067 events from 235,136,759 compressed bytes. dbt built 205,735 active repo-months and 2 cohorts, including 187,193 active repos in the unknown-age cohort. All 7 data tests passed. Spark 3.5.8 with `local[6]` took 15.72 seconds including JVM startup and Parquet output. The bidirectional comparison with dbt staging found zero differing normalized rows. [Reproduction commands](../pipeline/README.md)
