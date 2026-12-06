# Historical GH Archive ecosystem benchmarks

The dashboard only shows cohort data before October 2025. Coverage dropped sharply after that cutoff. This pipeline remains available to reproduce historical comparisons.

The pipeline downloads hourly public GH Archive files, lands the fields needed for analytics in Parquet, and builds tested dbt staging and monthly cohort marts. Dagster orders the local asset builds. Spark provides a historical Parquet backfill with deterministic deduplication. The web app imports cohort and archive-coverage data atomically into Postgres.

## Run on three real GH Archive hours

Prerequisites are Python 3.12 and Java 17. Set `JAVA_HOME` to your Java 17 installation.

```sh
cd pipeline
python3.12 -m venv .venv
source .venv/bin/activate
pip install -r requirements.txt
export DBT_SEND_ANONYMOUS_USAGE_STATS=false DAGSTER_DISABLE_TELEMETRY=1 SPARK_LOCAL_IP=127.0.0.1
python archive.py download --start 2024-10-01T00 --hours 3
dagster job execute -f definitions.py -j ecosystem_benchmarks
python backfill.py --master 'local[6]' --input data/parquet --output data/spark
PYTHONPATH=. python tests/check_spark_parity.py
ruff check .
python -m pytest -q
(cd dbt && dbt docs generate --profiles-dir . --target local)
```

The Dagster job calls the same `land`, `duckdb`, `dbt` and `export` steps you can run independently through `archive.py`. Its local asset output is `data/benchmarks.json`. Keep archive files and derived data in the gitignored `data/` directory. The download command can fetch a different UTC interval.

To import into a separately provisioned historical database, set its connection environment and run from the repository root:

```sh
cd app
npm run migrate
npm run benchmarks:import
```

In the dashboard select a repository and include October 2024 in the date filter. The comparison uses the same sampled archive hours for the selected repo and its cohort. It prefers a known creation age and falls back to the unknown-age cohort if necessary. Cohorts include active repos observed in the input, with popularity based on prior observed star events. A short sample will often yield a median of zero. GitHub's backfill returns current stargazers, so historical unstars predating installation are missing from the app's counts.

From the repository root, `TEST_PART=pipeline make test` runs this part’s CI checks.
