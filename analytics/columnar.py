"""Publish typed Silver Parquet and compare timing with equal weight per player."""

import csv
import sqlite3
from pathlib import Path
from tempfile import TemporaryDirectory

import duckdb
import numpy as np


def build_columnar(warehouse: Path) -> list[dict]:
    directory = warehouse.parent / "parquet"
    directory.mkdir(exist_ok=True)
    sql_types = {"INTEGER": "BIGINT", "TEXT": "VARCHAR", "REAL": "DOUBLE"}
    with (
        sqlite3.connect(warehouse) as source,
        duckdb.connect() as db,
        TemporaryDirectory(dir=warehouse.parent) as scratch,
    ):
        tables = source.execute("""
            SELECT name FROM sqlite_master WHERE type='table'
            AND (name LIKE 'silver_%' OR name='dq_issues') ORDER BY name
        """).fetchall()
        for (name,) in tables:
            schema = {row[1]: sql_types[row[2]] for row in source.execute(f"PRAGMA table_info({name})")}
            transfer = Path(scratch) / f"{name}.csv"
            with transfer.open("w", encoding="utf-8", newline="") as fp:
                writer = csv.writer(fp)
                writer.writerow(schema)
                writer.writerows(source.execute(f"SELECT * FROM {name}"))
            rows = db.read_csv(str(transfer), header=True, columns=schema, auto_detect=False)
            rows.write_parquet(str(directory / f"{name}.parquet"), compression="zstd")
        players = db.execute(
            """
            SELECT r.song_id, r.difficulty, h.player_id, count(*) AS hits,
                   median(h.signed_delta_ms) AS player_median
            FROM read_parquet(?) h JOIN read_parquet(?) r USING (run_id, player_id)
            WHERE h.is_onset=1 AND h.judgement IN ('PERFECT', 'GREAT', 'GOOD')
              AND h.actual_ms IS NOT NULL AND abs(h.signed_delta_ms) <= 150
            GROUP BY ALL HAVING count(*) >= 8 ORDER BY 1, 2, 3
        """,
            [str(directory / "silver_note_hits.parquet"), str(directory / "silver_live_runs.parquet")],
        ).fetchall()
    groups = {}
    for song, difficulty, _player, hits, timing in players:
        groups.setdefault((song, difficulty), []).append((hits, timing))
    result = []
    rng = np.random.default_rng(42)
    for (song, difficulty), samples in groups.items():
        values = np.array([value for _, value in samples])
        median = float(np.median(values))
        low = high = None
        if len(values) >= 5:
            # Bootstrap players, keeping repeated notes and runs of one player together.
            replicates = [np.median(rng.choice(values, size=len(values), replace=True)) for _ in range(2000)]
            low, high = np.round(np.percentile(replicates, [2.5, 97.5]), 1).tolist()
        result.append(
            {
                "song_id": song,
                "difficulty": difficulty,
                "players": len(values),
                "hits": sum(hits for hits, _ in samples),
                "median_ms": round(median, 1),
                "mad_ms": round(float(np.median(np.abs(values - median))), 1),
                "ci_low_ms": low,
                "ci_high_ms": high,
            }
        )
    return result
