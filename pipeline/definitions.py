"""Run with dagster job execute -f definitions.py -j ecosystem_benchmarks."""

from dagster import Definitions, asset, define_asset_job

from archive import DATA, build_dbt, export, land, load_duckdb


@asset
def raw_parquet():
    land(DATA / "raw", DATA / "parquet")


@asset(deps=[raw_parquet])
def duckdb_events():
    load_duckdb(DATA / "parquet", DATA / "insights.duckdb")


@asset(deps=[duckdb_events])
def benchmark_marts():
    build_dbt()
    export(DATA / "insights.duckdb", DATA / "benchmarks.json")


defs = Definitions(
    assets=[raw_parquet, duckdb_events, benchmark_marts],
    jobs=[define_asset_job("ecosystem_benchmarks")],
)
