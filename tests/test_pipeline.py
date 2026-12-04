"""Regression cases from game, collector and warehouse integration."""

import gzip
import json
from concurrent.futures import ThreadPoolExecutor

import duckdb
import httpx
import pytest

from analytics.pipeline import run_analytics_pipeline
from analytics.simulate_sessions import simulate_cohort
from server.app import create_app
from server.ingest import TelemetryStore


def event(seq, name="session_start", payload=None, run=None):
    return {
        "event_id": f"fixture_{seq}",
        "seq_no": seq,
        "session_id": "sess_demo",
        "player_id": "player_demo",
        "event_name": name,
        "client_ts_iso": "2026-12-01T00:00:00Z",
        "run_id": run,
        "payload": payload or {},
    }


def store_at(root):
    return TelemetryStore(root, root / "raw", root / "telemetry.db")


def test_concurrent_replay_and_restart(tmp_path):
    store = store_at(tmp_path)
    with ThreadPoolExecutor(4) as pool:
        batches = list(pool.map(store.ingest_batch, [[event(1)]] * 6))
    assert sum(b["accepted"] for b in batches) == 1
    assert sum(b["duplicates"] for b in batches) == 5
    assert store_at(tmp_path).ingest_batch([event(1)])["duplicates"] == 1
    assert len(list((tmp_path / "raw").rglob("*.jsonl"))) == 1
    assert len(list(store.export_jsonl(session_id="sess_demo"))) == 1


def test_outbox_recovered_after_write_failure(tmp_path, monkeypatch):
    store = store_at(tmp_path)

    def fail():
        raise OSError("interrupted before publishing")

    monkeypatch.setattr(store, "publish_pending", fail)
    with pytest.raises(OSError):
        store.ingest_batch([event(1)])
    restored = store_at(tmp_path)
    assert restored.ingest_batch([event(1)])["duplicates"] == 1
    assert [json.loads(p.read_text())["event_id"] for p in (tmp_path / "raw").rglob("*.jsonl")] == [
        "fixture_1"
    ]


@pytest.fixture
def anyio_backend():
    return "asyncio"


@pytest.mark.anyio
async def test_api_gzip_quarantine_and_export(tmp_path):
    app = create_app(tmp_path)
    async with httpx.AsyncClient(transport=httpx.ASGITransport(app=app), base_url="http://test") as c:
        rows = [event(1), event(2, "unknown"), event(3) | {"schema_version": "99"}]
        data = gzip.compress(json.dumps({"events": rows}).encode())
        reply = await c.post("/api/telemetry/batch", content=data, headers={"Content-Encoding": "gzip"})
        assert reply.status_code == 200
        result = reply.json()
        assert (result["accepted"], result["duplicates"], result["quarantined"]) == (1, 0, 2)
        assert (await c.get("/api/telemetry/status")).json()["counts"]["quarantined"] == 2
        assert (
            json.loads((await c.get("/api/telemetry/export?session_id=sess_demo")).text)["event_id"]
            == "fixture_1"
        )
        assert (await c.get("/api/analytics/report?source=other")).status_code == 422
        assert (
            await c.post("/api/telemetry/batch", content=b"bad", headers={"Content-Encoding": "gzip"})
        ).status_code == 400
        assert (await c.post("/api/telemetry/batch", json={"events": [None] * 2001})).status_code == 422
        assert (await c.get("/")).status_code == 200


def run_rows(root, rows):
    raw = root / "raw"
    raw.mkdir(exist_ok=True)
    (raw / "events_legacy.jsonl").write_text(
        "".join(json.dumps(row) + "\n" for row in rows), encoding="utf-8"
    )
    return run_analytics_pipeline(raw, root)


def test_empty_missing_steps_and_minimal_loadout(tmp_path):
    report = run_analytics_pipeline(out_dir=tmp_path)
    assert report["kpis"]["data_quality_score"] is None
    assert report["kpis"]["clean_onset_std_ms"] is None
    report = run_rows(
        tmp_path,
        [
            event(1, "live_complete", run="run_demo"),
            event(2, "loadout_configured", {"song_id": "a", "difficulty": "b"}),
        ],
    )
    assert [s["sessions_reached"] for s in report["funnel"]] == [0] * 5
    assert report["player_profiles"][0]["favorite_partner"] == "—"


def test_timing_residual_and_misses(tmp_path):
    song = {"song_id": "a", "difficulty": "spotlight"}
    rows = [
        event(1),
        event(2, "screen_view", {"to_screen": "story_prep"}),
        event(3, "loadout_configured", song),
        event(4, "live_start", song | {"audio_offset_ms": 10}, "run_demo"),
    ]
    base = {
        "lane": 0,
        "expected_ms": 1000,
        "actual_ms": 1020,
        "signed_delta_ms": 20,
        "note_type": "tap",
        "judgement": "PERFECT",
    }
    for i in range(12):
        rows.append(event(i + 5, "note_judgement", base | {"note_id": i}, "run_demo"))
    for i, (note, verdict, delta) in enumerate(
        [
            ("hold_tail", "PERFECT", 0),
            ("hold_tail", "MISS", -650),
            ("tap", "GOOD_SHIELDED", 0),
            ("tap", "MISS", None),
        ]
    ):
        rows.append(
            event(
                17 + i,
                "note_judgement",
                base | {"note_id": 20 + i, "note_type": note, "signed_delta_ms": delta, "judgement": verdict},
                "run_demo",
            )
        )
    rows.extend(
        [
            event(21, "unmatched_keypress", {"lane": 0}, "run_demo"),
            event(22, "live_complete", song, "run_demo"),
        ]
    )
    report = run_rows(tmp_path, rows + [rows[-1], None])
    assert report["kpis"]["observed_onsets"] == 12
    assert report["kpis"]["clean_onset_mean_ms"] == 20
    assert report["runs"][0]["recommended_offset_ms"] == 30
    assert report["kpis"]["no_candidate_ghosts"] == 1
    assert report["kpis"]["duplicates_dropped"] == 1
    assert [s["sessions_reached"] for s in report["funnel"]] == [1] * 5
    assert report["cohort_timing"][0]["ci_low_ms"] is None
    assert report["dq_summary"]["counts_by_type"]["INVALID_CONTRACT"] == 1


def test_seeded_cohort_repeatable_and_isolated(tmp_path):
    base = tmp_path / "sandbox_sim"
    simulate_cohort(24, base)
    one = run_analytics_pipeline(out_dir=base)
    two = run_analytics_pipeline(out_dir=base)
    assert one["kpis"] == two["kpis"]
    assert one["cohort_timing"] == two["cohort_timing"]
    assert any(row["ci_low_ms"] is not None for row in one["cohort_timing"])
    k = one["kpis"]
    assert (k["total_players"], k["total_sessions"], k["completed_runs"], k["deduplicated_events"]) == (
        24,
        38,
        34,
        6156,
    )
    with duckdb.connect() as db:
        assert (
            db.execute(
                "SELECT count(*) FROM read_parquet(?)",
                [str(base / "warehouse/parquet/silver_events.parquet")],
            ).fetchone()[0]
            == 6156
        )
    assert not (tmp_path / "raw").exists()


def test_partial_live_keeps_observed_notes(tmp_path):
    raw = {
        "note_id": 1,
        "lane": 0,
        "expected_ms": 1000,
        "actual_ms": 997,
        "signed_delta_ms": -3,
        "note_type": "tap",
        "judgement": "PERFECT",
    }
    report = run_rows(tmp_path, [event(1, "note_judgement", raw, "run_partial")])
    assert report["kpis"]["total_note_judgements"] == 1
    assert report["kpis"]["completed_runs"] == 0
    assert report["runs"][0]["status"] == "partial"
    assert report["dq_summary"]["counts_by_type"]["MISSING_RUN_START"] == 1
