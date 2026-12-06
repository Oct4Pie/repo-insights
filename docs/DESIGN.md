# Design

```mermaid
flowchart LR
  Reader[README or dashboard] --> App[Next.js / OpenNext Worker]
  Admin[Repository admin] -->|GitHub App and consent| App
  App -->|Snapshots and aggregates| DB[Postgres]
  App -->|Public REST and ETags| GitHub
  Cron[Cloudflare Cron] --> Queue
  Queue --> App
  App -->|Installed sync| GitHub
  App -->|Optional package usage| Ecosystems[ecosyste.ms]
```

- Run one Next.js app in Docker and Workers. A separate widget Worker would split routes and migrations.
- Share snapshots, validators, and refresh leases in Postgres. Fetching per view would exhaust the anonymous API budget.
- Use Hyperdrive for requests and a direct connection for migrations and session locks. Transaction pooling can switch backends.
- Schedule due jobs in Postgres and dispatch them from Cron so idle installations don't wake the database every five seconds.
- End peer benchmarks before October 2025 because GH Archive lost event volume. Carrying the series forward would skew percentiles. [Coverage incident](https://github.com/igrigorik/gharchive.org/issues/312) · [Later volume drop](https://github.com/igrigorik/gharchive.org/issues/326)
- Publish an opt-in aggregate instead of naming accounts. The activity and synchronized-starring signals estimate a share, and each consent generation owns its public URL. [StarScout](https://arxiv.org/abs/2412.13459) · [Verified Stars method](../app/src/app/verified/page.tsx)

## Widget budget

Themes share a snapshot. SVGs cache for 5 minutes in browsers and 15 minutes in shared caches, with 1 hour of stale-while-revalidate. A request can refresh a 6-hour-old snapshot while serving the previous one for up to 7 days. A throttled cold request returns 503 and a retry hint.

Upstream responses stay fresh for 5 hours, then revalidate with ETags where available. The rolling hourly caps are 40 REST attempts overall and 24 per repo, including 304s. Throttling pauses requests until GitHub's reset or retry time. [GitHub's 60-call anonymous limit](https://docs.github.com/en/rest/using-the-rest-api/rate-limits-for-the-rest-api)

Cold call limits per window are 7 for activity, 3 for contributors, 12 for first response, 1 for stars, and 1 for downloads. Activity scans up to 3 pages each of default-branch commits and issue or PR openings. First response samples up to 3 issues and 3 PRs across the window and takes the median of measured maintainer replies. Stars fetch 16 weeks, and downloads cover the latest 8 releases.

A cold gallery usually takes up to 17 calls if fetched serially. At a 6-hour refresh interval, the budget covers about 14 such galleries or 240 star-only repos with continuous views. Cold requests arriving together can duplicate upstream work within the cap. Cleanup runs hourly.

## Installed jobs

Every 15 minutes, Cron selects up to 50 archive jobs, 20 star scans, and an alert job if repos are installed. Queue retries share archive locks and checkpoints. Open dashboards poll Postgres for activity.

Verification runs weekly. A 5,000-star scan uses at most 172 GitHub calls, including up to 50 listing pages and 120 profile or event requests, plus one optional ecosyste.ms lookup. The report shows the sample size, weekly burst counts, and a rounded estimate. A 30-minute lease and consent-generation check guard writes. Revocation takes down the report and its `no-store` badge. Reports expire after 9 days without a successful scan.
