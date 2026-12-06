# Next steps

These checks require separately authorized accounts, hosting, or hardware. Hosted performance, real GitHub ingestion, Firebase delivery, warehouse parity, and user adoption are **not yet measured**.

## Cloud Run, Cloud SQL and the badge CDN

The Terraform under `infra/gcp` passed local initialization, format, validation and TFLint. It defines a Cloud Run service, a migration job, a sync job with a paused scheduler, Cloud SQL, BigQuery datasets and an optional HTTPS edge with Cloud CDN. The run below would create and bill resources. Run it only in an approved project.

1. Set `PROJECT`, `REGION`, `DOMAIN` and `REGISTRY` for your approved project, DNS name and existing Artifact Registry repository. Build Linux amd64 images and publish only during the approved release.

   ```sh
   gcloud auth configure-docker "${REGION}-docker.pkg.dev"
   docker buildx build --platform linux/amd64 --target web -t "$REGISTRY/web:v0.1.0" --push app
   docker buildx build --platform linux/amd64 --target jobs -t "$REGISTRY/jobs:v0.1.0" --push app
   gcloud artifacts docker images describe "$REGISTRY/web:v0.1.0"
   gcloud artifacts docker images describe "$REGISTRY/jobs:v0.1.0"
   ```

2. Create the GitHub App following the next section. Create Secret Manager resources for the database URL, GitHub client secret, GitHub private key and webhook secret. Give Terraform the secret names and image digests. Keep the actual secret values out of Terraform. The Cloud Run database URL should use a Unix socket, for example `postgresql://insights_app:URL_ENCODED_PASSWORD@localhost/insights?host=/cloudsql/PROJECT:REGION:repo-insights`. Restrict the migration and runtime database roles as you provision production users.

   ```hcl
   # infra/gcp/release.tfvars
   project_id       = "APPROVED_PROJECT"
   region           = "us-central1"
   app_origin       = "https://insights.example.org"
   edge_domain      = "insights.example.org"
   web_image        = "REGISTRY/web@sha256:WEB_DIGEST"
   jobs_image       = "REGISTRY/jobs@sha256:JOBS_DIGEST"
   github_app_id    = "APP_ID"
   github_app_slug  = "APP_SLUG"
   github_client_id = "CLIENT_ID"
   secret_ids = {
     DATABASE_URL         = "repo-insights-db-url"
     GITHUB_CLIENT_SECRET = "repo-insights-client-secret"
     GITHUB_PRIVATE_KEY   = "repo-insights-github-key"
     GITHUB_WEBHOOK_SECRET = "repo-insights-webhook-secret"
   }
   ```

   A staged release can provision Cloud SQL first. Use an approved local gcloud flags file with a `--password` entry to create the login, then add the socket URL as the database secret version before starting Cloud Run. Put SMTP and FCM environment values in Secret Manager only if enabling those providers.

   ```sh
   terraform -chdir=infra/gcp init
   terraform -chdir=infra/gcp plan -var-file=release.tfvars -target=google_sql_database.insights -out=database.tfplan
   terraform -chdir=infra/gcp apply database.tfplan
   gcloud sql users create insights_app --instance=repo-insights --project="$PROJECT" \
     --flags-file=/path/to/approved-cloud-sql-user-flags.yaml
   gcloud secrets versions add repo-insights-db-url --project="$PROJECT" --data-file=/path/to/approved-database-url
   terraform -chdir=infra/gcp plan -var-file=release.tfvars -out=release.tfplan
   terraform -chdir=infra/gcp apply release.tfplan
   gcloud run jobs execute repo-insights-migrate --project="$PROJECT" --region="$REGION" --wait
   gcloud run jobs execute repo-insights-sync --project="$PROJECT" --region="$REGION" --wait
   terraform -chdir=infra/gcp output -raw edge_ip
   ```

3. Point the domain's DNS A record at the edge IP and wait for the managed certificate. Set the scheduler's `paused` value in `infra/gcp/jobs.tf` to `false` after migrating. Apply that reviewed change to avoid drift. Check the badge twice and confirm that the public cache expires within one minute on revocation. Check the authenticated REST response and stream with their own scoped credentials.

   ```sh
   gcloud compute ssl-certificates describe repo-insights-web --global --project="$PROJECT"
   curl -fsSI "https://$DOMAIN/"
   curl -fsSI "https://$DOMAIN/api/public/$PUBLIC_ID/badge.svg"
   curl -fsSI "https://$DOMAIN/api/public/$PUBLIC_ID/badge.svg"
   ```

A Vercel web deployment can use the same `app` root against Neon if desired. Keep the sync job on a separate scheduler that runs `npm run worker -- --once`, and validate its ability to stream the full SSE response before choosing that hosting combination.

## GitHub App and real users

Register a GitHub App after approval. The local sign-in path uses a fixture account and synthetic GitHub responses. Rehearse the OAuth callback and setup callback in a browser with a real installation. Set callback URL to `https://$DOMAIN/api/auth/callback`, setup URL to `https://$DOMAIN/api/install/callback`, and webhook URL to `https://$DOMAIN/api/webhooks`. Leave the install-time user authorization prompt off so the setup callback runs first. Configure Administration, Contents, Issues and Pull Requests as read-only and keep mandatory Metadata read. Subscribe to star, fork, release, issues, pull request, issue comment, pull request review and repository events. GitHub sends installation lifecycle events for the app. Store the credentials in the deployment's secret manager. [GitHub App registration](https://docs.github.com/en/apps/creating-github-apps/registering-a-github-app/registering-a-github-app)

Sign in, connect the real Archify and ToolBridge repos, then run the sync job and compare its latest 14 UTC days with GitHub's traffic UI. Confirm that repo removal hides the archive and public link, and that an authorized reconnect restores archived history. Review authorization when an organization admin loses their role. Rehearse a signed webhook redelivery using GitHub App settings and check that only one event appears.

For hosted accessibility, use an approved browser to sign in. Save an authenticated Playwright storage state outside git, or use a remote-debug Chromium profile you control. Audit the signed-in dashboard and public page from that profile.

```sh
cd app
npx lighthouse "https://$DOMAIN/share/$PUBLIC_ID" --only-categories=accessibility --output=json --output-path=../.local/hosted-public.json
npx lighthouse "https://$DOMAIN/dashboard" --port=9225 --disable-storage-reset --only-categories=accessibility --output=json --output-path=../.local/hosted-dashboard.json
```

Once both real repos are working, publish links in their READMEs and share in Show HN and r/opensource with owner approval. Track real connected maintainers, excluding the demo account. Update the README when that number changes. There are zero real users today.

## BigQuery

Use a pre-approved GCP project and a staging bucket in the same location as the datasets. Reproduce the three-hour archive sample with the [pipeline commands](../pipeline/README.md#run-on-three-real-gh-archive-hours) before each warehouse parity run. The following needs authorized credentials and may incur warehouse charges.

```sh
cd pipeline
source .venv/bin/activate
pip install dbt-bigquery
export BENCHMARK_GCP_PROJECT="$PROJECT" BENCHMARK_GCP_LOCATION=US
gcloud storage cp data/parquet/*.parquet "gs://$APPROVED_BUCKET/repo-insights/"
bq --location="$BENCHMARK_GCP_LOCATION" load --replace --source_format=PARQUET \
  "$PROJECT:repo_insights_raw.archive_events" "gs://$APPROVED_BUCKET/repo-insights/*.parquet"
cd dbt
dbt build --profiles-dir . --target bigquery
dbt docs generate --profiles-dir . --target bigquery
bq --location="$BENCHMARK_GCP_LOCATION" query --use_legacy_sql=false \
  "SELECT month, age_band, popularity, sample_size, median_stars FROM \`$PROJECT.repo_insights.benchmark_cohorts\` ORDER BY 1,2,3"
```

Compare row counts, cohort keys and sample sizes with DuckDB. Record median differences separately because the BigQuery model uses approximate quantiles.

## Snowflake

Use an approved trial or account and the role and warehouse supplied by its owner. Create staging objects and load the same Parquet sample through an internal stage.

```sh
cd pipeline
source .venv/bin/activate
pip install dbt-snowflake
```

Run the following SQL in an approved Snowflake client from the `pipeline` directory. Set the three `BENCHMARK_SNOWFLAKE_*` variables privately from the approved connection before running dbt.

```sql
CREATE DATABASE IF NOT EXISTS REPO_INSIGHTS;
CREATE SCHEMA IF NOT EXISTS REPO_INSIGHTS.REPO_INSIGHTS_RAW;
CREATE STAGE IF NOT EXISTS REPO_INSIGHTS.REPO_INSIGHTS_RAW.ARCHIVE_STAGE;
CREATE OR REPLACE TABLE REPO_INSIGHTS.REPO_INSIGHTS_RAW.ARCHIVE_EVENTS (
  event_id varchar, event_type varchar, created_at timestamp_tz,
  repo_id number, repo_name varchar, action varchar, ref_type varchar
);
PUT file:///absolute/path/to/repo-insights/pipeline/data/parquet/*.parquet @REPO_INSIGHTS.REPO_INSIGHTS_RAW.ARCHIVE_STAGE AUTO_COMPRESS=FALSE OVERWRITE=TRUE;
COPY INTO REPO_INSIGHTS.REPO_INSIGHTS_RAW.ARCHIVE_EVENTS
FROM @REPO_INSIGHTS.REPO_INSIGHTS_RAW.ARCHIVE_STAGE
FILE_FORMAT=(TYPE=PARQUET USE_LOGICAL_TYPE=TRUE) MATCH_BY_COLUMN_NAME=CASE_INSENSITIVE;
```

```sh
cd dbt
dbt build --profiles-dir . --target snowflake
dbt docs generate --profiles-dir . --target snowflake
```

DuckDB and Snowflake use exact medians. The Snowflake check should compare the staging row count and exact cohort values and verify that timestamps retain the original UTC month.

## Databricks

Use an approved workspace, Unity Catalog volume and existing cluster. Upload the same Parquet inputs and run the PySpark backfill as a Python task. Set `VOLUME` to the volume's absolute path and `CLUSTER_ID` to the approved compute ID.

```sh
cd pipeline
databricks fs cp --recursive data/parquet "dbfs:$VOLUME/repo-insights/raw"
databricks fs cp backfill.py "dbfs:$VOLUME/repo-insights/backfill.py" --overwrite
jq -n --arg cluster "$CLUSTER_ID" --arg volume "$VOLUME/repo-insights" '
  {run_name:"repo-insights-parity",tasks:[{task_key:"spark_backfill",existing_cluster_id:$cluster,
  spark_python_task:{python_file:("dbfs:"+$volume+"/backfill.py"),
  parameters:["--input",($volume+"/raw"),"--output",($volume+"/spark")]}}]}' > ../.local/databricks-job.json
databricks jobs submit --json @../.local/databricks-job.json
databricks fs cp --recursive "dbfs:$VOLUME/repo-insights/spark" data/databricks-spark
```

Compare the downloaded partitions against local DuckDB with `PYTHONPATH=. python tests/check_spark_parity.py --spark-output data/databricks-spark`. Cluster startup time, managed runtime differences and backfill throughput remain unmeasured.

## Android and notifications

The debug APK was exercised on an API 35 emulator. Repeat the connection and offline checks on a physical device with production HTTPS. Enable Airplane Mode after a refresh, confirm the cached timestamp appears, and verify that switching repositories after reconnecting fetches a fresh snapshot.

```sh
cd android
./gradlew assembleDebug testDebugUnitTest lintDebug
adb install -r app/build/outputs/apk/debug/app-debug.apk
adb reverse tcp:3000 tcp:3000
adb shell am start -n dev.repoinsights/.MainActivity
```

For real push, register `dev.repoinsights` in an authorized Firebase project and build with `FCM_PROJECT_ID`, `FCM_APP_ID`, `FCM_SENDER_ID`, and `FCM_API_KEY`. Configure the worker with the corresponding server identity, then enable alerts in the app. Verify receiving one notification while foregrounded and one from the OS tray while backgrounded. Use an approved SMTP test recipient and check digest delivery separately. Keep SMTP off for public sign-ups until recipients prove control of the supplied email address. For a deterministic spike in a disposable test database that already has eight days of traffic and a registered device:

```sh
psql "$DATABASE_URL" -v repo_id="$TEST_REPO_ID" <<'SQL'
UPDATE traffic SET count=10000
WHERE repo_id=:'repo_id' AND kind='views' AND day=(now() AT TIME ZONE 'UTC')::date-1;
DELETE FROM alerts WHERE repo_id=:'repo_id' AND kind='spike';
SQL
gcloud run jobs execute repo-insights-sync --project="$PROJECT" --region="$REGION" --wait
```

## Production measurements

Run the seeded dashboard workload only against a dedicated benchmark database. Its local result measures the real dashboard query through the Postgres driver. Use a separately approved deployment to measure HTTP latency at concurrency, SSE fanout, database pool saturation, long-running backfills, and mobile behavior on slower hardware.

```sh
cd app
DATABASE_URL="$BENCHMARK_DATABASE_URL" npm run migrate
DATABASE_URL="$BENCHMARK_DATABASE_URL" npm run benchmark
```
