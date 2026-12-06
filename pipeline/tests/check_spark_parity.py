"""Compare every normalized event between the dbt and Spark outputs."""
import duckdb

from archive import DATA

with duckdb.connect(str(DATA / "insights.duckdb"), read_only=True) as db:
    parquet = str(DATA / "spark" / "**" / "*.parquet")
    spark = """
        SELECT event_id,repo_id,repo_name,event_type,
            timezone('UTC',created_at),action,ref_type
        FROM read_parquet(?)
    """
    count = db.execute(f"""
        SELECT count(*) FROM (
            (SELECT * FROM stg_events EXCEPT ALL {spark})
            UNION ALL
            ({spark} EXCEPT ALL SELECT * FROM stg_events)
        )
    """, [parquet, parquet]).fetchone()[0]
    assert count == 0, f"Spark and dbt differed on {count} records"
    print("Spark and dbt normalized events match")
