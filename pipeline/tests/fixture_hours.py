"""Generate two tiny UTC hours for CI. These rows are synthetic."""
import gzip
import json

from archive import DATA

directory = DATA / "raw"
directory.mkdir(parents=True, exist_ok=True)
events = [
    {"id": "1", "type": "CreateEvent", "created_at": "2024-10-01T00:00:00Z",
     "repo": {"id": 42, "name": "sample/one"}, "payload": {"ref_type": "repository"}},
    {"id": "2", "type": "WatchEvent", "created_at": "2024-10-01T01:00:00Z",
     "repo": {"id": 42, "name": "sample/one"}, "payload": {"action": "started"}},
]
for hour, entries in enumerate(([events[0]], [events[1], events[1]])):
    with gzip.open(directory / f"2024-10-01-{hour}.json.gz", "wt") as file:
        for entry in entries:
            file.write(json.dumps(entry) + "\n")
