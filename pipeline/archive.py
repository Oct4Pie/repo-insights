"""Download public GH Archive hours, normalize them and build benchmark marts."""

import argparse
import gzip
import json
import shutil
import subprocess
import sys
from collections import defaultdict
from datetime import UTC, datetime, timedelta
from pathlib import Path
from urllib.request import urlopen

import duckdb

ROOT = Path(__file__).resolve().parent
DATA = ROOT / "data"


def hour_name(hour):
    return f"{hour:%Y-%m-%d}-{hour.hour}"


def download(start, count):
    if not 1 <= count <= 48:
        raise ValueError("Download 1 to 48 hours per command")
    directory = DATA / "raw"
    directory.mkdir(parents=True, exist_ok=True)
    for offset in range(count):
        name = hour_name(start + timedelta(hours=offset))
        target = directory / f"{name}.json.gz"
        if target.exists():
            continue
        temp = target.with_suffix(".part")
        try:
            with (
                urlopen(
                    f"https://data.gharchive.org/{name}.json.gz", timeout=90
                ) as source,
                temp.open("wb") as output,
            ):
                shutil.copyfileobj(source, output)
            with gzip.open(temp) as compressed:
                while compressed.read(1024 * 1024):
                    pass
            temp.replace(target)
        finally:
            temp.unlink(missing_ok=True)


def land(raw, parquet):
    parquet.mkdir(parents=True, exist_ok=True)
    with duckdb.connect() as db:
        db.execute("SET TimeZone='UTC'")
        for source in sorted(raw.glob("*.json.gz")):
            target = parquet / source.name.replace(".json.gz", ".parquet")
            if target.exists():
                continue
            # Only normalized public fields are retained. Payload content and actor identity are omitted.
            temp = target.with_suffix(".part")
            try:
                db.execute(
                    f"""
                  COPY (SELECT id AS event_id, type AS event_type, created_at,
                    repo.id AS repo_id, repo.name AS repo_name, payload.action AS action,
                    payload.ref_type AS ref_type
                    FROM read_ndjson(?, columns={{ {column_map()} }}, maximum_object_size=67108864)
                    WHERE id IS NOT NULL AND repo.id IS NOT NULL AND created_at IS NOT NULL)
                  TO ? (FORMAT PARQUET, COMPRESSION ZSTD)
                """,
                    [str(source), str(temp)],
                )
                temp.replace(target)
            finally:
                temp.unlink(missing_ok=True)


def column_map():
    return (
        "id:'VARCHAR', type:'VARCHAR', created_at:'TIMESTAMPTZ', "
        "repo:'STRUCT(id BIGINT, name VARCHAR)', "
        "payload:'STRUCT(action VARCHAR, ref_type VARCHAR)'"
    )


def load_duckdb(parquet, database):
    database.parent.mkdir(parents=True, exist_ok=True)
    with duckdb.connect(str(database)) as db:
        db.execute("SET TimeZone='UTC'")
        db.execute(
            "CREATE OR REPLACE TABLE archive_events AS SELECT * FROM read_parquet(?)",
            [str(parquet / "*.parquet")],
        )


def build_dbt():
    subprocess.run(
        [
            str(Path(sys.executable).with_name("dbt")),
            "build",
            "--profiles-dir",
            ".",
            "--target",
            "local",
        ],
        cwd=ROOT / "dbt",
        check=True,
    )


def export(database, target, parquet=DATA / "parquet"):
    with duckdb.connect(str(database), read_only=True) as db:
        columns = ("month", "age_band", "popularity", "sample_size", "median_stars")
        rows = db.execute(
            f"SELECT {','.join(columns)} FROM benchmark_cohorts ORDER BY 1,2,3"
        ).fetchall()
    observed = defaultdict(list)
    for source in sorted(parquet.glob("*.parquet")):
        hour = datetime.strptime(source.stem, "%Y-%m-%d-%H").replace(tzinfo=UTC)
        observed[hour.date().replace(day=1)].append(
            hour.isoformat().replace("+00:00", "Z")
        )
    result = [
        dict(zip(columns, row, strict=True), observed_hours=sorted(observed[row[0]]))
        for row in rows
    ]
    target.write_text(json.dumps(result, default=str, indent=2) + "\n")


def main():
    parser = argparse.ArgumentParser()
    commands = parser.add_subparsers(dest="command", required=True)
    fetch = commands.add_parser("download")
    fetch.add_argument("--start", required=True, help="UTC hour, e.g. 2024-10-01T00")
    fetch.add_argument("--hours", type=int, default=3)
    for name in ("land", "duckdb", "dbt", "export"):
        commands.add_parser(name)
    args = parser.parse_args()
    database = DATA / "insights.duckdb"
    if args.command == "download":
        start = datetime.strptime(args.start, "%Y-%m-%dT%H").replace(tzinfo=UTC)
        download(start, args.hours)
    elif args.command == "land":
        land(DATA / "raw", DATA / "parquet")
    elif args.command == "duckdb":
        load_duckdb(DATA / "parquet", database)
    elif args.command == "dbt":
        build_dbt()
    else:
        export(database, DATA / "benchmarks.json")


if __name__ == "__main__":
    main()
