# Design

GitHub traffic endpoints return a rolling 14-day window. Repo Insights snapshots the daily totals before they expire and keeps a history per connected repository. The official GitHub traffic API requires repository Administration read access. GitHub returns referrers and paths as window-level rankings, so the dashboard displays the latest ranking snapshot, and does not sum overlapping windows.

```mermaid
flowchart LR
    Maintainer --> Web[Next.js App Router]
    Web --> GitHub[GitHub App APIs]
    GitHub --> Hook[Signed webhook handler]
    Hook --> DB[(Postgres)]
    Web --> DB
    Worker[Sync and alert worker] --> GitHub
    Worker --> DB
    Worker --> Notify[Email and optional FCM]
    DB --> SSE[Activity stream]
    SSE --> Web
    Android --> Web
    Archive[GH Archive] --> Raw[Parquet]
    Raw --> Spark[Spark backfill]
    Raw --> DuckDB[DuckDB local]
    Spark --> DuckDB
    DuckDB --> dbt[dbt marts]
    dbt --> DB
    dbt -. cloud targets .-> Warehouses[BigQuery and Snowflake]
```

## Decisions and alternatives

- Use a GitHub App for per-repository installations, signed webhooks and one-hour installation tokens. Use its OAuth flow for identity and keep only the account identifier and our own session hash. A standalone OAuth App ties access to a person's broader scopes.
- Persist sync stages transactionally. Each successful endpoint can commit independently. A retry replaces overlapping totals with GitHub's current totals and can resume after an API failure. An interrupted stargazer backfill keeps its cursor and page writes together.
- Apply ownership in every private read and mutation. Expose public statistics through a separate projection that checks the current opt-in state. Random public IDs keep links independent of repository names.
- Use SSE for server-to-browser activity and replay the latest committed events on reconnect. WebSockets need bidirectional connection management, and client polling introduces repeated HTTP requests and extra latency.
- Keep the pipeline and Android app independently buildable. Generate benchmarks from observed public events by age and popularity cohort, using identical aggregate definitions across dbt targets. Local runs use DuckDB and Spark with shared Parquet, avoiding cloud dependency.
- Cloud Run, Cloud SQL and BigQuery are the Terraform target. Local development uses Docker Postgres. Cloud deployment and hosted performance measurements require a separate authorized run.
