"""Transactional local telemetry collector and restartable Bronze outbox."""

import datetime as dt
import json
import os
import sqlite3
import uuid
from collections.abc import Iterator
from contextlib import contextmanager
from pathlib import Path
from typing import Any

from server.schemas import validate_event


def utc_now_iso() -> str:
    return dt.datetime.now(dt.UTC).isoformat(timespec="milliseconds").replace("+00:00", "Z")


class TelemetryStore:
    """Thread-safe dual storage sink: append-only JSONL lake + normalized SQLite tables."""

    def __init__(self, data_dir: Path, raw_dir: Path, db_path: Path) -> None:
        self.data_dir = data_dir
        self.raw_dir = raw_dir
        self.db_path = db_path
        self.data_dir.mkdir(parents=True, exist_ok=True)
        self.raw_dir.mkdir(parents=True, exist_ok=True)
        self._init_db()
        self.publish_pending()

    @contextmanager
    def _connect(self) -> Iterator[sqlite3.Connection]:
        conn = sqlite3.connect(str(self.db_path), timeout=15.0)
        conn.row_factory = sqlite3.Row
        conn.execute("PRAGMA journal_mode=WAL;")
        conn.execute("PRAGMA synchronous=NORMAL;")
        try:
            with conn:
                yield conn
        finally:
            conn.close()

    def _init_db(self) -> None:
        with self._connect() as conn:
            conn.executescript(
                """
                CREATE TABLE IF NOT EXISTS raw_outbox (
                    shard TEXT PRIMARY KEY, body TEXT NOT NULL
                );
                CREATE TABLE IF NOT EXISTS quarantine (
                    id INTEGER PRIMARY KEY, received_at TEXT, reason TEXT, record TEXT
                );
                CREATE TABLE IF NOT EXISTS sessions (
                    session_id TEXT PRIMARY KEY,
                    player_id TEXT NOT NULL,
                    started_at_iso TEXT NOT NULL,
                    last_seen_iso TEXT NOT NULL,
                    user_agent TEXT,
                    language TEXT,
                    timezone TEXT,
                    viewport_w INTEGER,
                    viewport_h INTEGER,
                    total_events INTEGER DEFAULT 0
                );

                CREATE TABLE IF NOT EXISTS events (
                    event_id TEXT PRIMARY KEY,
                    session_id TEXT NOT NULL,
                    player_id TEXT NOT NULL,
                    seq_no INTEGER NOT NULL,
                    event_name TEXT NOT NULL,
                    event_category TEXT NOT NULL,
                    client_ts_iso TEXT NOT NULL,
                    server_ts_iso TEXT NOT NULL,
                    session_elapsed_ms REAL,
                    screen TEXT,
                    run_id TEXT,
                    client_meta_json TEXT,
                    payload_json TEXT NOT NULL
                );

                CREATE INDEX IF NOT EXISTS idx_events_session ON events(session_id, seq_no);
                CREATE INDEX IF NOT EXISTS idx_events_name ON events(event_name);
                CREATE INDEX IF NOT EXISTS idx_events_run ON events(run_id);

                CREATE TABLE IF NOT EXISTS live_runs (
                    run_id TEXT PRIMARY KEY,
                    session_id TEXT NOT NULL,
                    player_id TEXT NOT NULL,
                    song_id TEXT,
                    difficulty TEXT,
                    outfit_id TEXT,
                    partner_id TEXT,
                    training_id TEXT,
                    note_speed REAL,
                    started_at_iso TEXT,
                    ended_at_iso TEXT,
                    status TEXT DEFAULT 'started',
                    rank TEXT,
                    final_score INTEGER,
                    max_combo INTEGER,
                    accuracy_pct REAL,
                    perfect_count INTEGER,
                    great_count INTEGER,
                    good_count INTEGER,
                    miss_count INTEGER,
                    mean_delta_ms REAL,
                    std_delta_ms REAL,
                    unmatched_presses INTEGER,
                    skills_used INTEGER,
                    clovers_collected INTEGER
                );

                CREATE TABLE IF NOT EXISTS note_judgements (
                    event_id TEXT PRIMARY KEY,
                    run_id TEXT NOT NULL,
                    session_id TEXT NOT NULL,
                    note_id INTEGER,
                    lane INTEGER,
                    note_type TEXT,
                    expected_ms REAL,
                    actual_ms REAL,
                    signed_delta_ms REAL,
                    abs_delta_ms REAL,
                    judgement TEXT,
                    score_delta INTEGER,
                    combo_after INTEGER,
                    stamina_after REAL,
                    grit_after REAL,
                    fever_active INTEGER
                );

                CREATE INDEX IF NOT EXISTS idx_judgements_run ON note_judgements(run_id, note_id);
                """
            )

            columns = {row["name"] for row in conn.execute("PRAGMA table_info(events)")}
            if "schema_version" not in columns:
                conn.execute("ALTER TABLE events ADD COLUMN schema_version TEXT")

    def ingest_batch(self, raw_events: list[dict[str, Any]]) -> dict[str, Any]:
        server_ts = utc_now_iso()
        accepted = duplicates = quarantined = 0
        normalized_lines = []
        reasons = []
        with self._connect() as conn:
            conn.execute("BEGIN IMMEDIATE")
            for raw in raw_events:
                record, reason = validate_event(raw)
                if reason:
                    conn.execute(
                        "INSERT INTO quarantine(received_at, reason, record) VALUES (?, ?, ?)",
                        (server_ts, reason, json.dumps(raw, ensure_ascii=False)),
                    )
                    quarantined += 1
                    if len(reasons) < 5:
                        reasons.append(reason)
                    continue
                record["server_ts_iso"] = server_ts
                cur = conn.execute(
                    """
                    INSERT OR IGNORE INTO events (
                        event_id, session_id, player_id, seq_no, event_name,
                        event_category, client_ts_iso, server_ts_iso,
                        session_elapsed_ms, screen, run_id, client_meta_json, payload_json, schema_version
                    ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
                    """,
                    (
                        record["event_id"],
                        record["session_id"],
                        record["player_id"],
                        record["seq_no"],
                        record["event_name"],
                        record["event_category"],
                        record["client_ts_iso"],
                        record["server_ts_iso"],
                        record["session_elapsed_ms"],
                        record["screen"],
                        record["run_id"],
                        json.dumps(record["client_meta"], separators=(",", ":")),
                        json.dumps(record["payload"], separators=(",", ":")),
                        record["schema_version"],
                    ),
                )

                if cur.rowcount == 0:
                    duplicates += 1
                    continue

                accepted += 1
                normalized_lines.append(json.dumps(record, ensure_ascii=False))
                self._index_specialized_tables(conn, record)

            if normalized_lines:
                shard = f"date={server_ts[:10]}/hour={server_ts[11:13]}/part-{uuid.uuid4().hex}.jsonl"
                conn.execute(
                    "INSERT INTO raw_outbox VALUES (?, ?)", (shard, "\n".join(normalized_lines) + "\n")
                )
        self.publish_pending()
        return {
            "ok": True,
            "accepted": accepted,
            "duplicates": duplicates,
            "quarantined": quarantined,
            "rejections": reasons,
            "server_ts_iso": server_ts,
        }

    def publish_pending(self) -> None:
        # The shard name and bytes are committed with the event IDs. A retry after
        # rename but before queue deletion replaces the same file with identical bytes.
        with self._connect() as conn:
            conn.execute("BEGIN IMMEDIATE")
            for shard, body in conn.execute("SELECT shard, body FROM raw_outbox").fetchall():
                target = self.raw_dir / shard
                target.parent.mkdir(parents=True, exist_ok=True)
                temp = target.with_suffix(".pending")
                with temp.open("wb") as fp:
                    fp.write(body.encode("utf-8"))
                    fp.flush()
                    os.fsync(fp.fileno())
                temp.replace(target)
                conn.execute("DELETE FROM raw_outbox WHERE shard = ?", (shard,))

    def _index_specialized_tables(self, conn: sqlite3.Connection, record: dict[str, Any]) -> None:
        meta = record["client_meta"] if isinstance(record["client_meta"], dict) else {}
        payload = record["payload"] if isinstance(record["payload"], dict) else {}
        ev_name = record["event_name"]

        # Upsert session state
        conn.execute(
            """
            INSERT INTO sessions (
                session_id, player_id, started_at_iso, last_seen_iso,
                user_agent, language, timezone, viewport_w, viewport_h, total_events
            ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, 1)
            ON CONFLICT(session_id) DO UPDATE SET
                started_at_iso = MIN(sessions.started_at_iso, excluded.started_at_iso),
                last_seen_iso = MAX(sessions.last_seen_iso, excluded.last_seen_iso),
                total_events = sessions.total_events + 1,
                user_agent = COALESCE(excluded.user_agent, sessions.user_agent),
                language = COALESCE(excluded.language, sessions.language),
                timezone = COALESCE(excluded.timezone, sessions.timezone),
                viewport_w = COALESCE(excluded.viewport_w, sessions.viewport_w),
                viewport_h = COALESCE(excluded.viewport_h, sessions.viewport_h)
            """,
            (
                record["session_id"],
                record["player_id"],
                record["client_ts_iso"],
                record["server_ts_iso"],
                payload.get("user_agent") if ev_name == "session_start" else None,
                payload.get("language") if ev_name == "session_start" else None,
                payload.get("timezone") if ev_name == "session_start" else None,
                meta.get("viewport_w"),
                meta.get("viewport_h"),
            ),
        )

        run_id = record.get("run_id") or payload.get("run_id")
        if ev_name == "live_start" and run_id:
            conn.execute(
                """
                INSERT INTO live_runs (
                    run_id, session_id, player_id, song_id, difficulty,
                    outfit_id, partner_id, training_id, note_speed,
                    started_at_iso, status
                ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 'started')
                ON CONFLICT(run_id) DO UPDATE SET
                    song_id = excluded.song_id,
                    difficulty = excluded.difficulty,
                    outfit_id = excluded.outfit_id,
                    partner_id = excluded.partner_id,
                    training_id = excluded.training_id,
                    started_at_iso = excluded.started_at_iso,
                    note_speed = excluded.note_speed
                """,
                (
                    run_id,
                    record["session_id"],
                    record["player_id"],
                    payload.get("song_id"),
                    payload.get("difficulty"),
                    payload.get("outfit_id"),
                    payload.get("partner_id"),
                    payload.get("training_id"),
                    payload.get("note_speed"),
                    record["client_ts_iso"],
                ),
            )
        elif ev_name == "live_complete" and run_id:
            counts = payload.get("counts") or {}
            conn.execute(
                """
                INSERT INTO live_runs (
                    run_id, session_id, player_id, song_id, difficulty,
                    ended_at_iso, status, rank, final_score, max_combo,
                    accuracy_pct, perfect_count, great_count, good_count, miss_count,
                    mean_delta_ms, std_delta_ms, unmatched_presses, skills_used, clovers_collected
                ) VALUES (?, ?, ?, ?, ?, ?, 'completed', ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
                ON CONFLICT(run_id) DO UPDATE SET
                    ended_at_iso = excluded.ended_at_iso,
                    status = 'completed',
                    rank = excluded.rank,
                    final_score = excluded.final_score,
                    max_combo = excluded.max_combo,
                    accuracy_pct = excluded.accuracy_pct,
                    perfect_count = excluded.perfect_count,
                    great_count = excluded.great_count,
                    good_count = excluded.good_count,
                    miss_count = excluded.miss_count,
                    mean_delta_ms = excluded.mean_delta_ms,
                    std_delta_ms = excluded.std_delta_ms,
                    unmatched_presses = excluded.unmatched_presses,
                    skills_used = excluded.skills_used,
                    clovers_collected = excluded.clovers_collected
                """,
                (
                    run_id,
                    record["session_id"],
                    record["player_id"],
                    payload.get("song_id"),
                    payload.get("difficulty"),
                    record["client_ts_iso"],
                    payload.get("rank"),
                    payload.get("final_score"),
                    payload.get("max_combo"),
                    payload.get("accuracy_pct"),
                    counts.get("perfect", 0),
                    counts.get("great", 0),
                    counts.get("good", 0),
                    counts.get("miss", 0),
                    payload.get("mean_delta_ms"),
                    payload.get("std_delta_ms"),
                    payload.get("unmatched_presses", 0),
                    payload.get("skills_used", 0),
                    payload.get("clovers_collected", 0),
                ),
            )
        elif ev_name == "live_abort" and run_id:
            conn.execute(
                """
                INSERT INTO live_runs (
                    run_id, session_id, player_id, song_id, difficulty,
                    ended_at_iso, status, final_score
                ) VALUES (?, ?, ?, ?, ?, ?, 'aborted', ?)
                ON CONFLICT(run_id) DO UPDATE SET
                    ended_at_iso = excluded.ended_at_iso,
                    status = 'aborted',
                    final_score = excluded.final_score
                """,
                (
                    run_id,
                    record["session_id"],
                    record["player_id"],
                    payload.get("song_id"),
                    payload.get("difficulty"),
                    record["client_ts_iso"],
                    payload.get("score_at_abort", 0),
                ),
            )
        elif ev_name == "note_judgement" and run_id:
            conn.execute(
                """
                INSERT OR IGNORE INTO note_judgements (
                    event_id, run_id, session_id, note_id, lane, note_type,
                    expected_ms, actual_ms, signed_delta_ms, abs_delta_ms,
                    judgement, score_delta, combo_after, stamina_after, grit_after, fever_active
                ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
                """,
                (
                    record["event_id"],
                    run_id,
                    record["session_id"],
                    payload.get("note_id"),
                    payload.get("lane"),
                    payload.get("note_type"),
                    payload.get("expected_ms"),
                    payload.get("actual_ms"),
                    payload.get("signed_delta_ms"),
                    payload.get("abs_delta_ms"),
                    payload.get("judgement"),
                    payload.get("score_delta"),
                    payload.get("combo_after"),
                    payload.get("stamina_after"),
                    payload.get("grit_after"),
                    1 if payload.get("fever_active") else 0,
                ),
            )

    def get_status(self, session_id: str | None = None) -> dict[str, Any]:
        with self._connect() as conn:
            totals = conn.execute(
                """
                SELECT
                    (SELECT COUNT(*) FROM quarantine) AS quarantined,
                    (SELECT COUNT(*) FROM sessions) AS total_sessions,
                    (SELECT COUNT(*) FROM events) AS total_events,
                    (SELECT COUNT(*) FROM live_runs) AS total_runs,
                    (SELECT COUNT(*) FROM live_runs WHERE status = 'completed') AS completed_runs,
                    (SELECT COUNT(*) FROM note_judgements) AS total_judgements
                """
            ).fetchone()

            by_category = [
                dict(row)
                for row in conn.execute(
                    """
                    SELECT event_category, COUNT(*) AS count
                    FROM events
                    GROUP BY event_category
                    ORDER BY count DESC
                    """
                ).fetchall()
            ]

            by_name = [
                dict(row)
                for row in conn.execute(
                    """
                    SELECT event_name, COUNT(*) AS count
                    FROM events
                    GROUP BY event_name
                    ORDER BY count DESC
                    LIMIT 15
                    """
                ).fetchall()
            ]

            if session_id:
                recent_rows = conn.execute(
                    """
                    SELECT event_id, seq_no, event_name, event_category, client_ts_iso, screen, run_id, payload_json
                    FROM events
                    WHERE session_id = ?
                    ORDER BY seq_no DESC
                    LIMIT 20
                    """,
                    (session_id,),
                ).fetchall()
            else:
                recent_rows = conn.execute(
                    """
                    SELECT event_id, seq_no, event_name, event_category, client_ts_iso, screen, run_id, payload_json
                    FROM events
                    ORDER BY rowid DESC
                    LIMIT 20
                    """
                ).fetchall()

        recent_events = []
        for r in recent_rows:
            d = dict(r)
            try:
                d["payload"] = json.loads(d.pop("payload_json") or "{}")
            except json.JSONDecodeError:
                d["payload"] = {}
            recent_events.append(d)

        jsonl_files = sorted(self.raw_dir.rglob("*.jsonl"))
        jsonl_bytes = sum(p.stat().st_size for p in jsonl_files)
        db_bytes = 0
        for path in (self.db_path, Path(str(self.db_path) + "-wal")):
            try:
                db_bytes += path.stat().st_size
            except FileNotFoundError:
                pass

        return {
            "ok": True,
            "storage": {
                "raw_dir": "raw/",
                "jsonl_files": [p.name for p in jsonl_files],
                "jsonl_bytes": jsonl_bytes,
                "sqlite_path": self.db_path.name,
                "sqlite_bytes": db_bytes,
            },
            "counts": dict(totals) if totals else {},
            "by_category": by_category,
            "by_event_name": by_name,
            "recent_events": recent_events,
        }

    def export_jsonl(self, session_id: str | None = None, run_id: str | None = None) -> Iterator[str]:
        query = """
            SELECT event_id, session_id, player_id, seq_no, event_name, event_category,
                   client_ts_iso, server_ts_iso, session_elapsed_ms, screen, run_id,
                   client_meta_json, payload_json, schema_version
            FROM events
        """
        clauses = []
        params: list[Any] = []
        if session_id:
            clauses.append("session_id = ?")
            params.append(session_id)
        if run_id:
            clauses.append("run_id = ?")
            params.append(run_id)
        if clauses:
            query += " WHERE " + " AND ".join(clauses)
        query += " ORDER BY rowid ASC"

        with self._connect() as conn:
            for row in conn.execute(query, params):
                obj = {
                    "event_id": row["event_id"],
                    "session_id": row["session_id"],
                    "player_id": row["player_id"],
                    "seq_no": row["seq_no"],
                    "event_name": row["event_name"],
                    "event_category": row["event_category"],
                    "client_ts_iso": row["client_ts_iso"],
                    "server_ts_iso": row["server_ts_iso"],
                    "session_elapsed_ms": row["session_elapsed_ms"],
                    "screen": row["screen"],
                    "run_id": row["run_id"],
                    "client_meta": json.loads(row["client_meta_json"] or "{}"),
                    "payload": json.loads(row["payload_json"] or "{}"),
                }
                if row["schema_version"]:
                    obj["schema_version"] = row["schema_version"]
                yield json.dumps(obj, ensure_ascii=False) + "\n"
