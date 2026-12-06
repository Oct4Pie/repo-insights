# Historical GH Archive ecosystem benchmarks

GH Archive cohorts stop before October 2025 because event coverage dropped. Dagster runs the Parquet, DuckDB, and dbt steps. Spark reproduces the normalized events independently.

## Run on three GH Archive hours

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

Run `land`, `duckdb`, `dbt`, or `export` through `archive.py` to rerun a step. The job writes `data/benchmarks.json` under the ignored `data/` directory.

To import into a separately provisioned historical database, set its connection environment and run from the repository root:

```sh
cd app
npm run migrate
npm run benchmarks:import
```

Select a repo and include October 2024 in the dashboard filter. Compare the same sampled hours, using known age when available and popularity from prior observed stars. Only active repos in the input count toward cohorts. Short samples often yield a zero median. GitHub backfills current stargazers, so unstars before installation are missing.

From the repository root, `TEST_PART=pipeline make test` runs this part’s CI checks.
