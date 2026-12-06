import gzip
import json
import os
import shutil
import subprocess
import sys
from collections import defaultdict
from datetime import UTC, datetime
from pathlib import Path

import duckdb
import pytest

ROOT = Path(__file__).resolve().parents[1]


@pytest.fixture(scope="module")
def transformed(tmp_path_factory):
    project = tmp_path_factory.mktemp("transforms")
    shutil.copytree(
        ROOT / "dbt",
        project / "dbt",
        ignore=shutil.ignore_patterns(
            "target",
            "logs",
            "dbt_packages",
            ".user.yml",
        ),
    )
    data = project / "data"
    raw = data / "raw"
    raw.mkdir(parents=True)
    hours = defaultdict(list)

    def event(
        event_id,
        repo,
        timestamp,
        kind="WatchEvent",
        action="started",
        ref=None,
        name="test/repo",
    ):
        dt = datetime.fromisoformat(timestamp).astimezone(UTC)
        hour = f"{dt:%Y-%m-%d}-{dt.hour}"
        hours[hour].append(
            {
                "id": event_id,
                "type": kind,
                "created_at": timestamp,
                "repo": {"id": repo, "name": name},
                "payload": {"action": action, "ref_type": ref},
            }
        )

    for repo, created, prior in [
        (1, "2023-10-01T00:00:00Z", 9),
        (2, "2021-10-01T00:00:00Z", 10),
        (3, "2021-09-30T23:59:59Z", 100),
        (6, "2023-10-01T00:00:00Z", 99),
    ]:
        event(f"creation-{repo}", repo, created, "CreateEvent", None, "repository")
        for index in range(prior):
            event(f"prior-{repo}-{index}", repo, "2024-09-30T23:59:59Z")
        event(f"current-{repo}", repo, "2024-09-30T20:00:00-04:00")
    event("branch", 4, "2024-10-01T00:15:00Z", "CreateEvent", None, "branch")
    event("not-a-star", 4, "2024-10-01T00:15:00Z", action="deleted")
    event("conflict", 5, "2024-10-01T02:00:00Z", "PushEvent", None)
    event("conflict", 99, "2024-10-01T00:30:00Z", "PushEvent", None)
    event("conflict", 5, "2024-10-01T00:30:00Z", name=None)
    event("conflict", 5, "2024-10-01T00:30:00Z")
    event("conflict", 5, "2024-10-01T00:30:00Z")
    for hour, rows in hours.items():
        with gzip.open(raw / f"{hour}.json.gz", "wt") as archive:
            archive.writelines(json.dumps(row) + "\n" for row in rows)

    for source in ("archive.py", "definitions.py"):
        shutil.copyfile(ROOT / source, project / source)
    subprocess.run(
        [
            str(Path(sys.executable).with_name("dagster")),
            "job",
            "execute",
            "-f",
            "definitions.py",
            "-j",
            "ecosystem_benchmarks",
        ],
        cwd=project,
        check=True,
        env={
            **os.environ,
            "DAGSTER_HOME": str(project),
            "DAGSTER_DISABLE_TELEMETRY": "1",
            "DBT_SEND_ANONYMOUS_USAGE_STATS": "false",
        },
    )
    return data


def test_dbt_deduplication_and_cohort_boundaries(transformed):
    with duckdb.connect(str(transformed / "insights.duckdb"), read_only=True) as db:
        assert db.execute("""
            SELECT event_id,repo_id,repo_name,created_at,event_type,action
            FROM stg_events WHERE event_id IN ('conflict','current-1') ORDER BY event_id
        """).fetchall() == [
            (
                "conflict",
                5,
                "test/repo",
                datetime(2024, 10, 1, 0, 30),
                "WatchEvent",
                "started",
            ),
            (
                "current-1",
                1,
                "test/repo",
                datetime(2024, 10, 1),
                "WatchEvent",
                "started",
            ),
        ]
        assert db.execute("""
            SELECT repo_id,stars,age_band,popularity FROM repository_months
            WHERE month='2024-10-01' ORDER BY repo_id
        """).fetchall() == [
            (1, 1, "under_1y", "under_10"),
            (2, 1, "1_to_3y", "10_to_99"),
            (3, 1, "over_3y", "100_plus"),
            (4, 0, "unknown", "under_10"),
            (5, 1, "unknown", "under_10"),
            (6, 1, "under_1y", "10_to_99"),
        ]


def test_export_median_and_observed_hours(transformed):
    rows = json.loads((transformed / "benchmarks.json").read_text())
    cohort = next(
        row
        for row in rows
        if (row["month"], row["age_band"], row["popularity"])
        == ("2024-10-01", "unknown", "under_10")
    )
    assert cohort == {
        "month": "2024-10-01",
        "age_band": "unknown",
        "popularity": "under_10",
        "sample_size": 2,
        "median_stars": 0.5,
        "observed_hours": ["2024-10-01T00:00:00Z", "2024-10-01T02:00:00Z"],
    }


def test_spark_and_dbt_filter_invalid_keys(transformed, tmp_path):
    # Explicit Parquet may come from outside land(), so include rows that land() normally filters.
    source = tmp_path / "external.parquet"
    output = tmp_path / "spark"
    with duckdb.connect(str(transformed / "insights.duckdb"), read_only=True) as db:
        db.execute(
            """
            COPY (
                SELECT * FROM archive_events
                UNION ALL SELECT null,'WatchEvent',TIMESTAMPTZ '2024-10-01T00:00:00Z',5,'invalid','started',null
                UNION ALL SELECT 'invalid-repo','WatchEvent',TIMESTAMPTZ '2024-10-01T00:00:00Z',null,'invalid','started',null
                UNION ALL SELECT 'invalid-time','WatchEvent',null,5,'invalid','started',null
            ) TO ? (FORMAT PARQUET)
        """,
            [str(source)],
        )
    subprocess.run(
        [
            sys.executable,
            str(ROOT / "backfill.py"),
            "--master",
            "local[2]",
            "--input",
            str(source),
            "--output",
            str(output),
        ],
        check=True,
        env={**os.environ, "SPARK_LOCAL_IP": "127.0.0.1"},
    )
    with duckdb.connect(str(transformed / "insights.duckdb"), read_only=True) as db:
        spark = """
            SELECT event_id,repo_id,repo_name,event_type,timezone('UTC',created_at),action,ref_type,month
            FROM read_parquet(?)
        """
        expected = "SELECT *,strftime(created_at,'%Y-%m') FROM stg_events"
        diff = db.execute(
            f"""
            ({expected} EXCEPT ALL {spark})
            UNION ALL
            ({spark} EXCEPT ALL {expected})
        """,
            [str(output / "**" / "*.parquet")] * 2,
        ).fetchall()
        assert diff == []
        assert sorted(path.name for path in output.glob("month=*")) == [
            "month=2021-09",
            "month=2021-10",
            "month=2023-10",
            "month=2024-09",
            "month=2024-10",
        ]
