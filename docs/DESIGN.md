# Repo Insights design

Maintainers need README charts that keep updating, and people evaluating a dependency need context for its star count. OSS Insight's December 4, 2026 retirement froze its embeds. Maintainers received migration notices on repositories including hiddify-app. The shutdown confirms the breakage. Public code search requires sign-in, so there is no verified count of affected READMEs here. [Shutdown announcement](https://ossinsight.io/blog/ossinsight-is-shutting-down) · [Example maintainer notice](https://github.com/hiddify/hiddify-app/issues/2668)

GitHub introduced a privacy-safe aggregate history endpoint as it tightened access to individual stargazer lists. StarScout's research gives us hypotheses to test around low activity and synchronized starring. A single repository's installation data supports a narrower estimate than StarScout's cross-repository analysis. [GitHub access changes](https://blog.github.com/changelog/2026-06-30-upcoming-access-restrictions-to-public-api-endpoints-and-ui-views/) · [Aggregate history API](https://docs.github.com/en/rest/activity/starring#get-repository-star-history) · [StarScout paper](https://arxiv.org/abs/2412.13459)

```mermaid
flowchart LR
  Readme["README / widget builder"] --> Worker["Next.js on OpenNext Worker"]
  Reader["Report reader"] --> Worker
  Admin["Repository admin"] -->|"GitHub App OAuth + explicit opt-in"| Worker
  Worker -->|"Widget snapshots, consent, aggregates"| DB["Postgres via Hyperdrive"]
  Worker -->|"Public REST + ETags"| GitHub
  Cron["Cloudflare Cron"] --> Worker
  Worker -->|"Installation-scoped sync"| GitHub
  Worker -->|"Traffic and releases"| DB
  Worker -->|"Optional package usage"| Ecosystems["ecosyste.ms"]
```

- Keep the existing installation workflow and traffic archive. Use the same app in Docker and Workers, with Postgres migrations shared between both. A separate widgets Worker would add a second deployment and split the product's routing and cache policy.
- Public widgets use GitHub REST with short, bounded scans. Postgres stores derived snapshots and conditional HTTP validators. Fresh snapshots have shared-cache headers. Stale snapshots serve immediately while a refresh runs under a lease. Public embeds never use installation credentials.
- Installed sync uses a scheduled handler with durable due times in Postgres. A five-second polling process keeps waking the database even with no installations. Cloudflare Hyperdrive handles request traffic. Session advisory locks and migrations use a direct connection.
- Keep the installed cohort benchmark only as historical data before October 2025. GH Archive maintainers report a sharp drop in recorded events beginning in October 2025. Using those counts as current peer percentiles would mislead readers. [Coverage incident](https://github.com/igrigorik/gharchive.org/issues/312) · [Later volume drop](https://github.com/igrigorik/gharchive.org/issues/326)
- Verified Stars requires a live installation and explicit opt-in. Score a deterministic sample against activity and burst signals, persist aggregate results, and gate publication on a consent generation so a late analysis cannot undo revocation. Publish neither account identifiers nor account-level judgments. A green badge communicates the measured share that cleared the heuristic threshold. It cannot prove anybody's intent.

## Cache and API budget

An image request selects a normalized repository, metric and window. Light and dark variants share the same snapshot. Browsers can reuse SVGs for five minutes, shared caches for fifteen minutes, with a one-hour stale-while-revalidate window. The server retains the last good snapshot for seven days and attempts a refresh after six hours when the card is requested. A concurrent request receives the previous snapshot during a refresh. If a cold fetch is throttled, it returns HTTP 503 with a retry hint and an SVG explaining the temporary failure.

The upstream projection cache is fresh for five hours. After that it sends `If-None-Match` where GitHub provided a validator. Postgres enforces at most 40 outbound attempts in a rolling hour across the service and at most 24 per repository, including 304s. GitHub allows 60 anonymous requests per IP per hour and may throttle sooner when a network is shared. A throttled response pauses new requests using GitHub's reset or retry time. [GitHub rate limits](https://docs.github.com/en/rest/using-the-rest-api/rate-limits-for-the-rest-api) · [Conditional request guidance](https://docs.github.com/en/rest/using-the-rest-api/best-practices-for-using-the-rest-api#use-conditional-requests-if-appropriate)

| Card | Maximum cold REST calls per window | Coverage |
| --- | ---: | --- |
| Activity | 7 | Up to three pages each of default-branch commits and new issues/PRs. Repositories with issues disabled fall back to the pull request endpoint. |
| Top contributors | 3 | Linked authors in the same commit pages. |
| First response | 12 | Three pages to find recent openings, then up to nine comment and review requests for up to three openings of each kind spread across the scan. Replies use maintainer associations and exclude the opener. The median uses conversations with a measured reply. |
| Stars | 1 | Sixteen weekly buckets cover the 28- and 90-day displays. |
| Release downloads | 1 | Latest eight GitHub releases, lifetime asset downloads grouped by release. |

The heaviest five-card gallery usually uses up to 17 upstream calls when assembled serially from an empty cache and queries can share pages. Simultaneous cold requests may duplicate some upstream calls, with the rolling cap still enforced. With a six-hour active refresh and 40 calls/hour, the anonymous design covers roughly 14 always-viewed galleries at that worst typical cost. It covers about 240 continuously viewed star-only repositories at one call per refresh. Demand spikes across many uncached names use up that capacity first. Unused cards do no GitHub work and expired cache rows are pruned hourly. Rendered SVGs use HTTP cache headers. Deployments can add shared edge caching for widget routes without caching verified reports.

## Installed jobs and verification

Cron wakes Postgres every 15 minutes to select up to 50 archive jobs, 20 due star scans, and an alert job if repositories are installed. Workers queue messages at least once. The archive uses its existing advisory lock and checkpoints. A verification scan atomically takes a 30-minute lease and commits only to its original consent generation. The verified badge is served with `no-store`. An open dashboard's activity stream still reads Postgres while the viewer is active. A repository availability change or invalidating webhook removes consent, and the report expires after nine days without a successful scan.

The verification path makes at most 172 authenticated GitHub calls for a 5,000-star scan (token, metadata, 50 listing pages, and up to 120 profile and public event requests) and at most one ecosyste.ms lookup. It runs on its own weekly due time. The small scan cap keeps a queue job predictable. A report includes the exact effective sample and coarse weekly burst counts. A quantized estimate makes comparisons easier to read, and it still depends on public profile visibility and the heuristic thresholds. [Verified Stars methodology](../app/src/app/verified/page.tsx) · [Package usage API](https://packages.ecosyste.ms/docs)
