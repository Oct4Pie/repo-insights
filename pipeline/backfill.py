"""Spark entry point for a local or managed historical backfill."""

import argparse

from pyspark.sql import SparkSession, Window
from pyspark.sql import functions as F


def normalized_events(events):
    """Use the same deterministic deduplication as the dbt staging model."""
    preferred = Window.partitionBy("event_id").orderBy(
        F.col("created_at").asc(),
        F.col("repo_id").asc(),
        F.col("repo_name").asc_nulls_last(),
        F.col("event_type").asc_nulls_last(),
        F.col("action").asc_nulls_last(),
        F.col("ref_type").asc_nulls_last(),
    )
    valid = events.dropna(subset=["event_id", "repo_id", "created_at"])
    return (
        valid.withColumn("duplicate_rank", F.row_number().over(preferred))
        .where(F.col("duplicate_rank") == 1)
        .drop("duplicate_rank")
    )


def main():
    parser = argparse.ArgumentParser()
    parser.add_argument("--input", required=True, help="Parquet files or directory")
    parser.add_argument("--output", required=True)
    parser.add_argument("--master")
    args = parser.parse_args()
    builder = SparkSession.builder.appName("repo-insights-backfill")
    if args.master:
        builder = builder.master(args.master)
    spark = (
        builder.config("spark.sql.session.timeZone", "UTC")
        .config("spark.sql.parquet.outputTimestampType", "TIMESTAMP_MICROS")
        .config("spark.sql.shuffle.partitions", "8")
        .getOrCreate()
    )
    try:
        events = normalized_events(spark.read.parquet(args.input))
        output = events.withColumn("month", F.date_format("created_at", "yyyy-MM"))
        output.write.mode("overwrite").partitionBy("month").parquet(args.output)
    finally:
        spark.stop()


if __name__ == "__main__":
    main()
