# Design

GitHub exposes only the last 14 days of repository traffic. Repo Insights saves daily totals before they expire and lets maintainers compare long-term traffic, outreach and response patterns. GitHub returns referrers and paths as window-level rankings, so the dashboard shows the latest snapshot for each repository in the requested period. Release asset counts are cumulative and the dashboard shows the latest reading per asset.

```mermaid
flowchart LR
    Browser --> Next[Next.js App Router]
    Android --> Next
    Next -->|OAuth and installation check| GitHub
    GitHub -->|signed delivery| Hook[Webhook route]
    Hook --> Postgres[(Postgres)]
    Next --> Postgres
    Postgres --> SSE[Activity SSE route]
    SSE --> Browser
    Worker[Sync and alert worker] -->|short-lived installation tokens| GitHub
    Worker --> Postgres
    Worker --> Notifications[SMTP and Firebase]
    Archive[GH Archive] --> Parquet
    Parquet --> Spark[Spark backfill]
    Parquet --> DuckDB
    DuckDB --> dbt[dbt staging and marts]
    dbt -->|validated cohort import| Postgres
    Parquet -. hosted staging .-> Warehouse[BigQuery or Snowflake]
    Warehouse -. same dbt models .-> dbt
```

## Identity and boundaries

A GitHub App combines user OAuth for identity with per-repository installation credentials. A conventional OAuth App would tie unattended reads to a person's scopes and token lifecycle. We keep the GitHub account ID and login, hash local session tokens, and use a short-lived GitHub user token to check repository admin access during installation. Signed installation tokens exist only in the worker process. OAuth uses state and PKCE. The app uses one owner-scoped repository record per connection. Installation removal or suspension and repository deletion or transfer hide affected records and revoke sharing. Reconnecting as an authorized admin restores the archive.

The minimum repository permissions are Administration read for traffic, Contents read for releases, Issues read, Pull requests read, and mandatory Metadata read. The app subscribes to stars, forks, releases, issues, pull requests, issue comments, pull request reviews, and repository and installation lifecycle events. [GitHub App permissions reference](https://docs.github.com/en/rest/authentication/permissions-required-for-github-apps)

Private browser and Android requests are scoped to the signed-in owner and an available connection. Android sessions have a separate read and device-register scope. Public reads require a random, revocable public ID. The shared surface contains the name, daily totals and period comparisons. The SVG badge has a 60-second shared-cache lifetime. Deleting the account cascades to sessions, repos, metrics, activity, notifications and devices.

## Data model and worker

- `repositories(account_id, github_id)` is unique. The due-time index feeds workers, and the installation/GitHub ID index finds webhook recipients.
- `traffic(repo_id, day, kind)` holds views and clones. Upserting replaces the report for a day, so overlap and retries remain safe. Missing traffic rows stay null in the daily series.
- `rankings(repo_id, kind, day)` stores GitHub ranking snapshots, and `release_downloads(repo_id, day, asset_id)` stores cumulative counts.
- `star_acquisitions(repo_id, starred_at, actor_id)` stores deduplicated acquisitions by UTC timestamp. An unstar leaves recorded acquisition history intact.
- `conversations` tracks first non-author maintainer response. The time-range index feeds the dashboard's percentile query. Unanswered items are excluded from the median and the dashboard reports its sample size.
- `deliveries` claims each delivery ID and writes activity and star updates in one transaction. `activity(repo_id,id DESC)` supports replay. The handler serializes event ID allocation through commit so the replay cursor follows commit order. It caps the body at 25 MiB and verifies the signature against the original bytes. GraphQL accepts up to 8 KiB and applies token and query-cost limits.

A connection-scoped advisory lock guards a sync run. The worker uses that same connection for writes and checkpoints, so it can complete even when the pool has only one free connection. Each traffic endpoint can commit independently. Release snapshots replace one day in a transaction. Star backfill commits a page and its cursor together. Conversation pages advance after every conversation on the page is written. Retrying a partial page keeps the earliest response. Throttling defers the installation using GitHub's response headers, with a minimum delay. Other failures schedule capped exponential retries. Workers can be restarted while data is mid-sync. Daily traffic persists independently of the slower historical archive scans.

## Rendering and streams

Next.js Server Components load data and render filter controls, chart, metrics and tables. Client Components handle SSE through `EventSource` and changes to settings. The client receives the rendered data for its owner scope and has no database access. SSE matches the one-way activity flow, supports last-event replay, and works over HTTP. WebSockets would add a connection protocol and a client polling loop would make repeated HTTP requests. A connection lasts up to 25 seconds. Each HTTP stream reads the database for new events every two seconds.

## Benchmarks

Dagster orders Parquet conversion, DuckDB load and dbt builds. Spark uses the same UTC event fields and duplicate ordering as dbt and supports explicit file or directory inputs for backfills. The cohort includes public active repos observed in the input. Age comes from observed repository creation events and falls back to unknown. Popularity is based on recorded stars before the month. The import includes precise observed hours so the web app compares the selected repo during the same portion of the month. Postgres is the runtime store, so dashboard reads do not call a warehouse.

## Deployment

Docker Compose runs Postgres, migrations, web and worker. GCP Terraform defines Cloud SQL, Cloud Run web and jobs, a paused scheduler, BigQuery datasets and an optional HTTPS load balancer with Cloud CDN for badges. The web server and workers can scale separately. The cloud design assumes a known HTTPS origin, pre-existing credential secrets, and a database login created outside Terraform state.
