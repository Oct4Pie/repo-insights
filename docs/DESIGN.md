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
