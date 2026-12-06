import gzip
import json

import duckdb
import pytest

from archive import land, load_duckdb


def test_land_and_reload(tmp_path):
    raw = tmp_path / "raw"
    parquet = tmp_path / "parquet"
    database = tmp_path / "test.duckdb"
    raw.mkdir()
    event = {
        "id": "1",
        "type": "WatchEvent",
        "created_at": "2024-10-01T00:12:00Z",
        "repo": {"id": 12, "name": "maintainer/project"},
        "payload": {"action": "started", "secret": "discard me"},
        "actor": {"id": 123},
    }
    with gzip.open(raw / "2024-10-01-0.json.gz", "wt") as handle:
        handle.write(json.dumps(event) + "\n")
    land(raw, parquet)
    land(raw, parquet)
    load_duckdb(parquet, database)
    load_duckdb(parquet, database)
    with duckdb.connect(str(database)) as db:
        assert db.execute(
            "select event_id, repo_id, action from archive_events"
        ).fetchall() == [("1", 12, "started")]
        assert "actor" not in {
            row[0] for row in db.execute("describe archive_events").fetchall()
        }


def test_failed_landing_can_retry(tmp_path):
    raw = tmp_path / "raw"
    parquet = tmp_path / "parquet"
    raw.mkdir()
    source = raw / "2024-10-01-0.json.gz"
    valid = {
        "id": "valid",
        "type": "WatchEvent",
        "created_at": "2024-10-01T00:12:00Z",
        "repo": {"id": 12, "name": "maintainer/project"},
        "payload": {"action": "started"},
    }
    with gzip.open(source, "wt") as handle:
        handle.write(json.dumps(valid) + "\n" + '{"unterminated":\n')
    with pytest.raises(duckdb.InvalidInputException):
        land(raw, parquet)
    assert list(parquet.iterdir()) == []

    with gzip.open(source, "wt") as handle:
        for event in (
            valid,
            {**valid, "id": None},
            {**valid, "repo": None},
            {**valid, "created_at": None},
        ):
            handle.write(json.dumps(event) + "\n")
    land(raw, parquet)
    with duckdb.connect() as db:
        assert db.execute(
            "SELECT event_id FROM read_parquet(?)", [str(parquet / "*.parquet")]
        ).fetchall() == [("valid",)]
