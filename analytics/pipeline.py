#!/usr/bin/env python3
"""
End-to-End Medallion Telemetry ETL & Behavioral Analytics Engine
Bronze (Raw JSONL) -> Silver (Cleaned SQLite Warehouse + DQ Audit) -> Gold (CSV Marts + JSON + MD Report)
"""

from __future__ import annotations

import argparse
import csv
import datetime as dt
import json
import math
import sqlite3
import statistics
import sys
import tempfile
from collections import Counter, defaultdict
from contextlib import closing
from pathlib import Path
from typing import Any

PROJECT_ROOT = Path(__file__).resolve().parent.parent
if str(PROJECT_ROOT) not in sys.path:
    sys.path.insert(0, str(PROJECT_ROOT))
from analytics.columnar import build_columnar
from server.schemas import validate_event

DEFAULT_DATA_DIR = PROJECT_ROOT / "data"

LANE_KEYS = {0: "D", 1: "F", 2: "J", 3: "K"}
LANE_HAND = {0: "Left", 1: "Left", 2: "Right", 3: "Right"}
LANE_ZONE = {0: "Outer", 1: "Inner", 2: "Inner", 3: "Outer"}

SONG_DURATIONS_MS = {
    "clovers_first_step": 46500.0,
    "blue_penguin_sky": 46717.0,
    "peach_wink_symphony": 44833.0,
    "aqua_ribbon_serenade": 45500.0,
    "more_jump_tomorrow": 44577.0,
}


def parse_iso_ms(ts_str: str | None) -> float | None:
    if not ts_str or not isinstance(ts_str, str):
        return None
    try:
        cleaned = ts_str.replace("Z", "+00:00")
        return dt.datetime.fromisoformat(cleaned).timestamp() * 1000.0
    except ValueError:
        return None


def percentile(sorted_vals: list[float], pct: float) -> float:
    if not sorted_vals:
        return 0.0
    if len(sorted_vals) == 1:
        return sorted_vals[0]
    k = (len(sorted_vals) - 1) * (pct / 100.0)
    f = math.floor(k)
    c = math.ceil(k)
    if f == c:
        return sorted_vals[int(k)]
    return sorted_vals[f] * (c - k) + sorted_vals[c] * (k - f)


def safe_round(val: float | None, digits: int = 2) -> float | None:
    if val is None or not math.isfinite(val):
        return None
    return round(val, digits)


def write_csv(path: Path, rows: list[dict[str, Any]], fieldnames: list[str]) -> None:
    path.parent.mkdir(parents=True, exist_ok=True)
    with open(path, "w", newline="", encoding="utf-8") as fp:
        writer = csv.DictWriter(fp, fieldnames=fieldnames)
        writer.writeheader()
        for r in rows:
            writer.writerow({k: r.get(k) for k in fieldnames})


def run_analytics_pipeline(
    raw_dir: Path | None = None,
    out_dir: Path | None = None,
) -> dict[str, Any]:
    """Executes Bronze -> Silver -> Gold ETL and returns structured Gold analytics report."""
    base_out = out_dir or DEFAULT_DATA_DIR
    source_raw = raw_dir or (base_out / "raw")

    base_out.mkdir(parents=True, exist_ok=True)
    # One builder per output directory, including CLI processes. Readers retain
    # the previous report until all products of a successful build exist.
    with closing(sqlite3.connect(base_out / ".build-lock.sqlite3", timeout=120)) as lock, lock:
        lock.execute("BEGIN IMMEDIATE")
        with tempfile.TemporaryDirectory(prefix=".build-", dir=base_out) as temp:
            staging = Path(temp)
            report = _build(source_raw, staging)
            files = sorted(
                (p for p in staging.rglob("*") if p.is_file()),
                key=lambda p: p.name == "analytics_report.json",
            )
            for path in files:
                target = base_out / path.relative_to(staging)
                target.parent.mkdir(parents=True, exist_ok=True)
                path.replace(target)
    return report


def measured_onset(hit):
    delta = hit["signed_delta_ms"]
    return (
        hit["is_onset"] == 1
        and hit["actual_ms"] is not None
        and delta is not None
        and abs(delta) <= 150
        and hit["judgement"] in ("PERFECT", "GREAT", "GOOD")
    )


def funnel_stage(events):
    stage = 0
    started_runs = set()
    for ev in events:
        name = ev["event_name"]
        payload = ev["payload"]
        run = ev.get("run_id") or payload.get("run_id")
        if stage == 0 and name == "session_start":
            stage = 1
        elif stage == 1 and name == "screen_view" and payload.get("to_screen") == "story_prep":
            stage = 2
        elif stage == 2 and name == "loadout_configured":
            stage = 3
        elif stage >= 3 and name == "live_start":
            started_runs.add(run)
            stage = max(stage, 4)
        elif stage == 4 and name == "live_complete" and run in started_runs:
            stage = 5
    return stage


def _build(source_raw: Path, base_out: Path) -> dict[str, Any]:
    warehouse_dir = base_out / "warehouse"
    marts_dir = base_out / "marts"
    reports_dir = base_out / "reports"
    warehouse_dir.mkdir(parents=True, exist_ok=True)
    marts_dir.mkdir(parents=True, exist_ok=True)
    reports_dir.mkdir(parents=True, exist_ok=True)

    warehouse_db = warehouse_dir / "analytics_warehouse.db"

    # =========================================================================
    # STAGE 1: BRONZE INGESTION & DATA QUALITY AUDIT
    # =========================================================================
    raw_files = sorted(source_raw.rglob("*.jsonl"))
    seen_event_ids: set[str] = set()
    raw_line_count = 0
    duplicate_count = 0
    malformed_count = 0

    dq_issues: list[dict[str, Any]] = []
    bronze_events: list[dict[str, Any]] = []

    for fpath in raw_files:
        with open(fpath, encoding="utf-8") as fp:
            for line_no, line in enumerate(fp, start=1):
                stripped = line.strip()
                if not stripped:
                    continue
                raw_line_count += 1
                try:
                    ev = json.loads(stripped)
                except json.JSONDecodeError as exc:
                    malformed_count += 1
                    dq_issues.append(
                        {
                            "issue_type": "MALFORMED_JSON",
                            "severity": "HIGH",
                            "session_id": None,
                            "run_id": None,
                            "event_id": None,
                            "detail": f"{fpath.name}:L{line_no} invalid JSON ({exc})",
                        }
                    )
                    continue

                normalized, error = validate_event(ev)
                if error:
                    malformed_count += 1
                    dq_issues.append(
                        {
                            "issue_type": "INVALID_CONTRACT",
                            "severity": "HIGH",
                            "session_id": None,
                            "run_id": None,
                            "event_id": None,
                            "detail": f"{fpath.name}:L{line_no} {error}",
                        }
                    )
                    continue
                normalized["server_ts_iso"] = ev.get("server_ts_iso")
                ev = normalized
                ev_id, sess_id = ev["event_id"], ev["session_id"]

                if ev_id in seen_event_ids:
                    duplicate_count += 1
                    continue
                seen_event_ids.add(ev_id)

                client_ms = parse_iso_ms(ev.get("client_ts_iso"))
                server_ms = parse_iso_ms(ev.get("server_ts_iso"))
                ingest_lag_ms = (
                    round(server_ms - client_ms, 1)
                    if (client_ms is not None and server_ms is not None)
                    else None
                )

                if ingest_lag_ms is not None and ingest_lag_ms > 10000:
                    dq_issues.append(
                        {
                            "issue_type": "HIGH_INGEST_LAG",
                            "severity": "LOW",
                            "session_id": sess_id,
                            "run_id": ev.get("run_id"),
                            "event_id": ev_id,
                            "detail": f"Delayed batch flush: ingest_lag_ms={ingest_lag_ms}ms",
                        }
                    )

                if ev.get("event_name") == "client_error":
                    payload = ev.get("payload") or {}
                    dq_issues.append(
                        {
                            "issue_type": "CLIENT_RUNTIME_ERROR",
                            "severity": "HIGH",
                            "session_id": sess_id,
                            "run_id": ev.get("run_id"),
                            "event_id": ev_id,
                            "detail": str(payload.get("message") or "Client JS error"),
                        }
                    )

                ev["_client_epoch_ms"] = client_ms or 0.0
                ev["_ingest_lag_ms"] = ingest_lag_ms
                bronze_events.append(ev)

    # Sort events deterministically by session & seq_no, then timestamp
    bronze_events.sort(key=lambda x: (x["session_id"], int(x.get("seq_no") or 0), x["_client_epoch_ms"]))

    # Check sequence continuity & orphan loadouts per session
    events_by_session: dict[str, list[dict[str, Any]]] = defaultdict(list)
    for ev in bronze_events:
        events_by_session[ev["session_id"]].append(ev)

    for sess_id, s_events in events_by_session.items():
        seqs = [int(e.get("seq_no") or 0) for e in s_events if int(e.get("seq_no") or 0) > 0]
        if seqs:
            ordered = sorted(set(seqs))
            gaps = [(a, b) for a, b in zip([0] + ordered[:-1], ordered, strict=True) if b - a > 1]
            if gaps:
                missing = sum(b - a - 1 for a, b in gaps)
                dq_issues.append(
                    {
                        "issue_type": "SEQUENCE_GAP",
                        "severity": "MEDIUM",
                        "session_id": sess_id,
                        "run_id": None,
                        "event_id": None,
                        "detail": f"{missing} missing sequence numbers; first missing is {gaps[0][0] + 1}",
                    }
                )

        loadouts = sum(1 for e in s_events if e.get("event_name") == "loadout_configured")
        live_starts = sum(1 for e in s_events if e.get("event_name") == "live_start")
        if loadouts > live_starts:
            dq_issues.append(
                {
                    "issue_type": "ORPHAN_LOADOUT_NO_LIVE_START",
                    "severity": "MEDIUM",
                    "session_id": sess_id,
                    "run_id": None,
                    "event_id": None,
                    "detail": f"{loadouts} loadout_configured vs {live_starts} live_start events (stage init interrupted or pre-patch session)",
                }
            )

    # =========================================================================
    # STAGE 2: SILVER LAYER NORMALIZATION & CLEANING
    # =========================================================================
    silver_sessions: list[dict[str, Any]] = []
    screen_dwells: dict[str, list[float]] = defaultdict(list)
    dialogue_records: list[dict[str, Any]] = []
    loadout_records: list[dict[str, Any]] = []

    runs_map: dict[str, dict[str, Any]] = {}
    hits_by_run: dict[str, list[dict[str, Any]]] = defaultdict(list)
    ghosts_by_run: dict[str, list[dict[str, Any]]] = defaultdict(list)
    ts_by_run: dict[str, list[dict[str, Any]]] = defaultdict(list)
    skills_by_run: dict[str, list[dict[str, Any]]] = defaultdict(list)

    for sess_id, s_events in events_by_session.items():
        player_id = s_events[0].get("player_id") or "anonymous"
        timestamps = [e["_client_epoch_ms"] for e in s_events if e["_client_epoch_ms"] > 0]
        duration_sec = round((max(timestamps) - min(timestamps)) / 1000.0, 1) if len(timestamps) >= 2 else 0.0

        meta0 = s_events[0].get("client_meta") or {}
        start_payload = next(
            (e.get("payload") or {} for e in s_events if e.get("event_name") == "session_start"),
            {},
        )

        for e in s_events:
            if e["event_name"] == "screen_view":
                payload = e["payload"]
                if payload.get("from_screen") and payload.get("dwell_ms_on_prev") is not None:
                    screen_dwells[payload["from_screen"]].append(payload["dwell_ms_on_prev"])
        max_stage = funnel_stage(s_events)

        tab_switches = sum(
            1
            for e in s_events
            if e.get("event_name") == "session_end"
            and (e.get("payload") or {}).get("exit_reason") == "visibility_hidden"
        )

        lags = [e["_ingest_lag_ms"] for e in s_events if e["_ingest_lag_ms"] is not None]

        silver_sessions.append(
            {
                "session_id": sess_id,
                "player_id": player_id,
                "started_at_iso": s_events[0].get("client_ts_iso"),
                "ended_at_iso": s_events[-1].get("client_ts_iso"),
                "duration_sec": duration_sec,
                "total_events": len(s_events),
                "tab_background_count": tab_switches,
                "max_funnel_stage": max_stage,
                "language": start_payload.get("language") or "unknown",
                "timezone": start_payload.get("timezone") or "unknown",
                "viewport": f"{meta0.get('viewport_w', 0)}x{meta0.get('viewport_h', 0)}",
                "audio_latency_ms": next(
                    (
                        (e.get("client_meta") or {}).get("audio_base_latency_ms")
                        for e in reversed(s_events)
                        if (e.get("client_meta") or {}).get("audio_base_latency_ms") is not None
                    ),
                    None,
                ),
                "median_ingest_lag_ms": safe_round(statistics.median(lags), 1) if lags else None,
            }
        )

    # Extract domain events across all sessions
    for ev in bronze_events:
        ename = ev.get("event_name")
        payload = ev.get("payload") or {}
        run_id = ev.get("run_id") or payload.get("run_id")

        if run_id and ev["event_category"] in ("gameplay_micro", "gameplay_macro"):
            if run_id not in runs_map and ename not in ("live_start", "live_complete", "live_abort"):
                runs_map[run_id] = {
                    "run_id": run_id,
                    "session_id": ev["session_id"],
                    "player_id": ev["player_id"],
                    "status": "partial",
                }
                dq_issues.append(
                    {
                        "issue_type": "MISSING_RUN_START",
                        "severity": "MEDIUM",
                        "session_id": ev["session_id"],
                        "run_id": run_id,
                        "event_id": ev["event_id"],
                        "detail": "Gameplay observed before a live_start.",
                    }
                )

        if ename == "dialogue_choice":
            dialogue_records.append(
                {
                    "session_id": ev["session_id"],
                    "player_id": ev["player_id"],
                    "vignette_id": payload.get("vignette_id"),
                    "partner_id": payload.get("partner_id"),
                    "choice_tag": payload.get("choice_tag"),
                    "reading_time_ms": payload.get("reading_time_ms"),
                    "cheer_bonus": payload.get("cheer_bonus"),
                }
            )
        elif ename == "loadout_configured":
            loadout_records.append(
                {
                    "session_id": ev["session_id"],
                    "player_id": ev["player_id"],
                    "song_id": payload.get("song_id"),
                    "difficulty": payload.get("difficulty"),
                    "outfit_id": payload.get("outfit_id"),
                    "partner_id": payload.get("partner_id"),
                    "training_id": payload.get("training_id"),
                    "note_speed": payload.get("note_speed"),
                }
            )
        elif ename == "live_start" and run_id:
            runs_map[run_id] = {
                "run_id": run_id,
                "session_id": ev["session_id"],
                "player_id": ev["player_id"],
                "song_id": payload.get("song_id"),
                "song_bpm": payload.get("song_bpm"),
                "difficulty": payload.get("difficulty"),
                "total_chart_notes": payload.get("total_notes") or 0,
                "duration_ms": payload.get("duration_ms")
                or SONG_DURATIONS_MS.get(payload.get("song_id") or "", 40000.0),
                "outfit_id": payload.get("outfit_id"),
                "partner_id": payload.get("partner_id"),
                "training_id": payload.get("training_id"),
                "note_speed": payload.get("note_speed") or 1.0,
                "audio_offset_ms": payload.get("audio_offset_ms") or 0,
                "started_at_iso": ev.get("client_ts_iso"),
                "status": "started",
            }
        elif ename == "live_complete" and run_id:
            entry = runs_map.setdefault(
                run_id,
                {
                    "run_id": run_id,
                    "session_id": ev["session_id"],
                    "player_id": ev["player_id"],
                    "song_id": payload.get("song_id"),
                    "difficulty": payload.get("difficulty"),
                    "duration_ms": SONG_DURATIONS_MS.get(payload.get("song_id") or "", 40000.0),
                },
            )
            counts = payload.get("counts") or {}
            entry.update(
                {
                    "status": "completed",
                    "ended_at_iso": ev.get("client_ts_iso"),
                    "rank": payload.get("rank"),
                    "final_score": payload.get("final_score") or 0,
                    "max_combo": payload.get("max_combo") or 0,
                    "accuracy_pct": payload.get("accuracy_pct"),
                    "perfect_count": counts.get("perfect", 0),
                    "great_count": counts.get("great", 0),
                    "good_count": counts.get("good", 0),
                    "miss_count": counts.get("miss", 0),
                    "raw_mean_delta_ms": payload.get("mean_delta_ms"),
                    "raw_std_delta_ms": payload.get("std_delta_ms"),
                    "unmatched_presses": payload.get("unmatched_presses", 0),
                    "skills_used": payload.get("skills_used", 0),
                    "clovers_collected": payload.get("clovers_collected", 0),
                    "outfit_id": entry.get("outfit_id") or payload.get("outfit_id"),
                    "partner_id": entry.get("partner_id") or payload.get("partner_id"),
                }
            )
        elif ename == "live_abort" and run_id:
            entry = runs_map.setdefault(
                run_id,
                {
                    "run_id": run_id,
                    "session_id": ev["session_id"],
                    "player_id": ev["player_id"],
                    "song_id": payload.get("song_id"),
                    "difficulty": payload.get("difficulty"),
                },
            )
            entry.update(
                {
                    "status": "aborted",
                    "ended_at_iso": ev.get("client_ts_iso"),
                    "abort_at_song_ms": payload.get("abort_at_song_ms"),
                    "abort_progress_pct": payload.get("progress_pct"),
                    "final_score": payload.get("score_at_abort", 0),
                }
            )
        elif ename == "note_judgement" and run_id:
            lane = int(payload.get("lane") if payload.get("lane") is not None else 0)
            ntype = str(payload.get("note_type") or "tap")
            judgement = str(payload.get("judgement") or "MISS")
            s_delta = payload.get("signed_delta_ms")
            s_delta_f = float(s_delta) if isinstance(s_delta, (int, float)) else None

            if ntype == "hold_tail" and s_delta_f is not None and s_delta_f < -150.0:
                dq_issues.append(
                    {
                        "issue_type": "HOLD_EARLY_RELEASE_OUTLIER",
                        "severity": "INFO",
                        "session_id": ev["session_id"],
                        "run_id": run_id,
                        "event_id": ev["event_id"],
                        "detail": f"Hold ribbon released early (signed_delta_ms={s_delta_f}ms); excluded from onset calibration stats.",
                    }
                )

            is_onset = ntype in ("tap", "clover", "hold_head")
            if judgement == "MISS":
                tbucket = "MISS"
            elif s_delta_f is None:
                tbucket = "ON_BEAT"
            elif s_delta_f < -18.0:
                tbucket = "EARLY"
            elif s_delta_f > 18.0:
                tbucket = "LATE"
            else:
                tbucket = "ON_BEAT"

            hits_by_run[run_id].append(
                {
                    "event_id": ev["event_id"],
                    "run_id": run_id,
                    "session_id": ev["session_id"],
                    "player_id": ev["player_id"],
                    "note_id": payload.get("note_id"),
                    "lane": lane,
                    "lane_key": LANE_KEYS.get(lane, "?"),
                    "hand": LANE_HAND.get(lane, "Unknown"),
                    "finger_zone": LANE_ZONE.get(lane, "Unknown"),
                    "note_type": ntype,
                    "is_onset": 1 if is_onset else 0,
                    "expected_ms": float(payload.get("expected_ms") or 0.0),
                    "actual_ms": float(payload["actual_ms"])
                    if payload.get("actual_ms") is not None
                    else None,
                    "signed_delta_ms": s_delta_f,
                    "abs_delta_ms": abs(s_delta_f) if s_delta_f is not None else None,
                    "judgement": judgement,
                    "timing_bucket": tbucket,
                    "score_delta": int(payload.get("score_delta") or 0),
                    "combo_after": int(payload.get("combo_after") or 0),
                    "stamina_after": float(payload.get("stamina_after") or 0.0),
                    "grit_after": float(payload.get("grit_after") or 0.0),
                    "fever_active": 1 if payload.get("fever_active") else 0,
                }
            )
        elif ename == "unmatched_keypress" and run_id:
            lane = int(payload.get("lane") if payload.get("lane") is not None else 0)
            ndist = payload.get("nearest_note_dist_ms")
            ndist_f = float(ndist) if isinstance(ndist, (int, float)) else None
            ghost_class = (
                "near_miss_window"
                if (ndist_f is not None and ndist_f <= 260.0)
                else "distant"
                if ndist_f is not None
                else "no_candidate"
            )
            ghosts_by_run[run_id].append(
                {
                    "event_id": ev["event_id"],
                    "run_id": run_id,
                    "session_id": ev["session_id"],
                    "player_id": ev["player_id"],
                    "lane": lane,
                    "lane_key": LANE_KEYS.get(lane, "?"),
                    "song_time_ms": float(payload.get("song_time_ms") or 0.0),
                    "nearest_note_dist_ms": ndist_f,
                    "ghost_class": ghost_class,
                    "current_stamina": float(payload.get("current_stamina") or 0.0),
                }
            )
        elif ename == "live_timeseries_sample" and run_id:
            ts_by_run[run_id].append(
                {
                    "run_id": run_id,
                    "song_time_ms": float(payload.get("song_time_ms") or 0.0),
                    "progress_pct": float(payload.get("progress_pct") or 0.0),
                    "score": int(payload.get("score") or 0),
                    "combo": int(payload.get("combo") or 0),
                    "stamina": float(payload.get("stamina") or 0.0),
                    "grit": float(payload.get("grit") or 0.0),
                    "fever_gauge": float(payload.get("fever_gauge") or 0.0),
                    "rolling_inputs_2s": int(payload.get("rolling_inputs_2s") or 0),
                    "rolling_notes_2s": int(payload.get("rolling_notes_2s") or 0),
                }
            )
        elif ename == "skill_activated" and run_id:
            skills_by_run[run_id].append(payload)

    # Enrich Silver Live Runs & Note Quartiles
    silver_runs: list[dict[str, Any]] = []
    all_silver_hits: list[dict[str, Any]] = []
    all_silver_ghosts: list[dict[str, Any]] = []
    all_silver_ts: list[dict[str, Any]] = []

    for run_id, rinfo in runs_map.items():
        dur_ms = float(rinfo.get("duration_ms") or SONG_DURATIONS_MS.get(rinfo.get("song_id") or "", 40000.0))
        r_hits = hits_by_run.get(run_id, [])
        r_ghosts = ghosts_by_run.get(run_id, [])
        r_ts = sorted(ts_by_run.get(run_id, []), key=lambda x: x["song_time_ms"])

        for h in r_hits:
            pct = max(0.0, min(0.999, h["expected_ms"] / max(1.0, dur_ms)))
            q_idx = int(pct * 4) + 1
            h["song_quartile"] = f"Q{q_idx}"
            all_silver_hits.append(h)

        all_silver_ghosts.extend(r_ghosts)
        all_silver_ts.extend(r_ts)

        # Cleaned Onset Timing Stats (tap, clover, hold_head within [-150, +150])
        onset_deltas = sorted([h["signed_delta_ms"] for h in r_hits if measured_onset(h)])

        onset_mean = statistics.mean(onset_deltas) if onset_deltas else None
        onset_median = statistics.median(onset_deltas) if onset_deltas else None
        onset_std = statistics.stdev(onset_deltas) if len(onset_deltas) >= 2 else None
        onset_iqr = (
            percentile(onset_deltas, 75) - percentile(onset_deltas, 25) if len(onset_deltas) >= 4 else None
        )

        rec_offset = None
        if len(onset_deltas) >= 12 and "audio_offset_ms" in rinfo:
            rec_offset = max(-150, min(150, round(rinfo["audio_offset_ms"] + onset_median)))

        # First-half vs Second-half Fatigue Accuracy
        first_half = [h for h in r_hits if h["song_quartile"] in ("Q1", "Q2")]
        second_half = [h for h in r_hits if h["song_quartile"] in ("Q3", "Q4")]

        def calc_weighted_acc(items: list[dict[str, Any]]) -> float | None:
            if not items:
                return None
            pts = sum(
                1.0
                if x["judgement"] == "PERFECT"
                else 0.75
                if x["judgement"] == "GREAT"
                else 0.4
                if x["judgement"].startswith("GOOD")
                else 0.0
                for x in items
            )
            return round((pts / len(items)) * 100.0, 2)

        h1_acc = calc_weighted_acc(first_half)
        h2_acc = calc_weighted_acc(second_half)
        fatigue_delta = round(h2_acc - h1_acc, 2) if (h1_acc is not None and h2_acc is not None) else None

        near_miss_cnt = sum(1 for g in r_ghosts if g["ghost_class"] == "near_miss_window")
        panic_spam_cnt = sum(1 for g in r_ghosts if g["ghost_class"] == "distant")
        total_judged = max(1, len(r_hits))
        ghost_ratio = round(len(r_ghosts) / total_judged, 3)

        grit_ready_windows = sum(1 for t in r_ts if t["grit"] >= 45.0)
        skills_used = int(rinfo.get("skills_used") or len(skills_by_run.get(run_id, [])))
        grit_wasted = (
            1 if (grit_ready_windows >= 3 and skills_used == 0 and rinfo.get("status") == "completed") else 0
        )

        silver_runs.append(
            {
                "run_id": run_id,
                "session_id": rinfo.get("session_id"),
                "player_id": rinfo.get("player_id"),
                "song_id": rinfo.get("song_id"),
                "difficulty": rinfo.get("difficulty"),
                "outfit_id": rinfo.get("outfit_id"),
                "partner_id": rinfo.get("partner_id"),
                "training_id": rinfo.get("training_id"),
                "note_speed": rinfo.get("note_speed"),
                "status": rinfo.get("status", "started"),
                "rank": rinfo.get("rank"),
                "final_score": rinfo.get("final_score", 0),
                "max_combo": rinfo.get("max_combo", 0),
                "accuracy_pct": rinfo.get("accuracy_pct"),
                "judged_notes": len(r_hits),
                "raw_mean_delta_ms": safe_round(rinfo.get("raw_mean_delta_ms"), 2),
                "raw_std_delta_ms": safe_round(rinfo.get("raw_std_delta_ms"), 2),
                "onset_mean_ms": safe_round(onset_mean, 2),
                "onset_median_ms": safe_round(onset_median, 2),
                "onset_std_ms": safe_round(onset_std, 2),
                "onset_iqr_ms": safe_round(onset_iqr, 2),
                "recommended_offset_ms": rec_offset,
                "h1_accuracy_pct": h1_acc,
                "h2_accuracy_pct": h2_acc,
                "fatigue_delta_pct": fatigue_delta,
                "unmatched_presses": len(r_ghosts),
                "near_miss_ghosts": near_miss_cnt,
                "panic_spam_ghosts": panic_spam_cnt,
                "ghost_tap_ratio": ghost_ratio,
                "skills_used": skills_used,
                "grit_ready_2s_windows": grit_ready_windows,
                "grit_underutilized_flag": grit_wasted,
                "clovers_collected": rinfo.get("clovers_collected", 0),
            }
        )

    # Persist Silver Warehouse SQLite
    _persist_silver_sqlite(
        warehouse_db,
        dq_issues,
        bronze_events,
        silver_sessions,
        silver_runs,
        all_silver_hits,
        all_silver_ghosts,
        all_silver_ts,
    )

    # =========================================================================
    # STAGE 3: GOLD ANALYTICAL MARTS & INSIGHTS GENERATION
    # =========================================================================

    # Mart 1: Funnel Conversion
    total_sess = len(silver_sessions)
    funnel_defs = [
        (1, "1_session_start", "Session Initialized", "title"),
        (2, "2_entered_prep", "Entered Rooftop Idol Prep", "story_prep"),
        (3, "3_loadout_configured", "Configured Stage Loadout", "story_prep"),
        (4, "4_live_started", "Started Stage Live", "live_stage"),
        (5, "5_live_completed", "Completed Stage Live", "results"),
    ]
    mart_funnel: list[dict[str, Any]] = []
    prev_cnt = total_sess
    for stage_num, stage_key, label, dwell_screen in funnel_defs:
        cnt = sum(1 for s in silver_sessions if s["max_funnel_stage"] >= stage_num)
        pct_of_total = round((cnt / total_sess) * 100.0, 1) if total_sess > 0 else 0.0
        step_conv = round((cnt / prev_cnt) * 100.0, 1) if prev_cnt > 0 else 0.0
        dwell_list = screen_dwells.get(dwell_screen, [])
        avg_dwell_sec = round(statistics.mean(dwell_list) / 1000.0, 2) if dwell_list else None
        mart_funnel.append(
            {
                "stage_order": stage_num,
                "stage_key": stage_key,
                "stage_label": label,
                "sessions_reached": cnt,
                "pct_of_all_sessions": pct_of_total,
                "step_conversion_pct": step_conv,
                "avg_screen_dwell_sec": avg_dwell_sec,
            }
        )
        prev_cnt = max(cnt, 1)

    write_csv(
        marts_dir / "mart_funnel_conversion.csv",
        mart_funnel,
        [
            "stage_order",
            "stage_key",
            "stage_label",
            "sessions_reached",
            "pct_of_all_sessions",
            "step_conversion_pct",
            "avg_screen_dwell_sec",
        ],
    )

    # Mart 2: Calibration Diagnostics (Per-run)
    mart_calibration = [
        {
            "run_id": r["run_id"],
            "player_id": r["player_id"],
            "song_id": r["song_id"],
            "difficulty": r["difficulty"],
            "status": r["status"],
            "raw_mean_delta_ms": r["raw_mean_delta_ms"],
            "raw_std_delta_ms": r["raw_std_delta_ms"],
            "onset_mean_ms": r["onset_mean_ms"],
            "onset_median_ms": r["onset_median_ms"],
            "onset_std_ms": r["onset_std_ms"],
            "onset_iqr_ms": r["onset_iqr_ms"],
            "recommended_offset_ms": r["recommended_offset_ms"],
        }
        for r in silver_runs
    ]
    write_csv(
        marts_dir / "mart_calibration_diagnostics.csv",
        mart_calibration,
        [
            "run_id",
            "player_id",
            "song_id",
            "difficulty",
            "status",
            "raw_mean_delta_ms",
            "raw_std_delta_ms",
            "onset_mean_ms",
            "onset_median_ms",
            "onset_std_ms",
            "onset_iqr_ms",
            "recommended_offset_ms",
        ],
    )

    # Mart 3: Lane & Hand Ergonomics
    mart_lanes: list[dict[str, Any]] = []
    for lane in range(4):
        l_hits = [h for h in all_silver_hits if h["lane"] == lane]
        l_ghosts = [g for g in all_silver_ghosts if g["lane"] == lane]
        l_onsets = [h["signed_delta_ms"] for h in l_hits if measured_onset(h)]
        n_total = len(l_hits)
        n_miss = sum(1 for h in l_hits if h["judgement"] == "MISS")
        n_perf = sum(1 for h in l_hits if h["judgement"] == "PERFECT")
        pts = sum(
            1.0
            if h["judgement"] == "PERFECT"
            else 0.75
            if h["judgement"] == "GREAT"
            else 0.4
            if h["judgement"].startswith("GOOD")
            else 0.0
            for h in l_hits
        )
        mart_lanes.append(
            {
                "lane": lane,
                "lane_key": LANE_KEYS[lane],
                "hand": LANE_HAND[lane],
                "finger_zone": LANE_ZONE[lane],
                "total_notes": n_total,
                "perfect_rate_pct": round((n_perf / n_total) * 100.0, 2) if n_total else 0.0,
                "miss_rate_pct": round((n_miss / n_total) * 100.0, 2) if n_total else 0.0,
                "weighted_accuracy_pct": round((pts / n_total) * 100.0, 2) if n_total else 0.0,
                "onset_mean_ms": safe_round(statistics.mean(l_onsets), 2) if l_onsets else None,
                "onset_std_ms": safe_round(statistics.stdev(l_onsets), 2) if len(l_onsets) >= 2 else 0.0,
                "unmatched_ghost_taps": len(l_ghosts),
            }
        )

    write_csv(
        marts_dir / "mart_lane_ergonomics.csv",
        mart_lanes,
        [
            "lane",
            "lane_key",
            "hand",
            "finger_zone",
            "total_notes",
            "perfect_rate_pct",
            "miss_rate_pct",
            "weighted_accuracy_pct",
            "onset_mean_ms",
            "onset_std_ms",
            "unmatched_ghost_taps",
        ],
    )

    # Note-type breakdown for Gold JSON
    note_type_stats: list[dict[str, Any]] = []
    for ntype in ("tap", "clover", "hold_head", "hold_tail"):
        nh = [h for h in all_silver_hits if h["note_type"] == ntype]
        if not nh:
            continue
        deltas = [h["signed_delta_ms"] for h in nh if h["signed_delta_ms"] is not None]
        misses = sum(1 for h in nh if h["judgement"] == "MISS")
        perfs = sum(1 for h in nh if h["judgement"] == "PERFECT")
        note_type_stats.append(
            {
                "note_type": ntype,
                "count": len(nh),
                "perfect_rate_pct": round((perfs / len(nh)) * 100.0, 1),
                "miss_rate_pct": round((misses / len(nh)) * 100.0, 1),
                "mean_delta_ms": safe_round(statistics.mean(deltas), 2) if deltas else None,
                "min_delta_ms": safe_round(min(deltas), 1) if deltas else None,
                "max_delta_ms": safe_round(max(deltas), 1) if deltas else None,
            }
        )

    # Mart 4: Idol Prep & Character Affinity
    mart_affinity: list[dict[str, Any]] = []
    for dim_type, key_field in [
        ("partner", "partner_id"),
        ("outfit", "outfit_id"),
        ("training", "training_id"),
        ("song", "song_id"),
    ]:
        counter: Counter[str] = Counter()
        for lr in loadout_records:
            val = lr.get(key_field)
            if val:
                counter[str(val)] += 1

        total_dim = max(1, sum(counter.values()))
        for item_id, picks in counter.most_common():
            matching_runs = [
                r for r in silver_runs if r.get(key_field) == item_id and r.get("status") == "completed"
            ]
            accuracies = [r["accuracy_pct"] for r in matching_runs if r["accuracy_pct"] is not None]
            avg_acc = round(statistics.mean(accuracies), 2) if accuracies else None
            avg_score = (
                round(statistics.mean([int(r["final_score"]) for r in matching_runs]))
                if matching_runs
                else None
            )
            mart_affinity.append(
                {
                    "dimension": dim_type,
                    "item_id": item_id,
                    "selection_events": picks,
                    "share_pct": round((picks / total_dim) * 100.0, 1),
                    "completed_runs": len(matching_runs),
                    "avg_accuracy_pct": avg_acc,
                    "avg_score": avg_score,
                }
            )

    write_csv(
        marts_dir / "mart_idol_prep_affinity.csv",
        mart_affinity,
        [
            "dimension",
            "item_id",
            "selection_events",
            "share_pct",
            "completed_runs",
            "avg_accuracy_pct",
            "avg_score",
        ],
    )

    # Mart 5: Intra-Song Timeseries & Fatigue Deciles (10% buckets)
    decile_buckets: dict[int, list[dict[str, Any]]] = defaultdict(list)
    for ts in all_silver_ts:
        dec = min(10, max(1, int(math.ceil(ts["progress_pct"] / 10.0))))
        decile_buckets[dec].append(ts)

    mart_timeseries: list[dict[str, Any]] = []
    for dec in range(1, 11):
        rows = decile_buckets.get(dec, [])
        if not rows:
            continue
        mart_timeseries.append(
            {
                "progress_decile": f"{(dec - 1) * 10}-{dec * 10}%",
                "sample_count": len(rows),
                "avg_stamina": round(statistics.mean([r["stamina"] for r in rows]), 2),
                "avg_grit": round(statistics.mean([r["grit"] for r in rows]), 2),
                "avg_fever": round(statistics.mean([r["fever_gauge"] for r in rows]), 2),
                "avg_inputs_per_sec": round(statistics.mean([r["rolling_inputs_2s"] / 2.0 for r in rows]), 2),
                "avg_notes_per_sec": round(statistics.mean([r["rolling_notes_2s"] / 2.0 for r in rows]), 2),
                "input_to_note_ratio": round(
                    sum(r["rolling_inputs_2s"] for r in rows)
                    / max(1, sum(r["rolling_notes_2s"] for r in rows)),
                    2,
                ),
            }
        )

    write_csv(
        marts_dir / "mart_timeseries_fatigue.csv",
        mart_timeseries,
        [
            "progress_decile",
            "sample_count",
            "avg_stamina",
            "avg_grit",
            "avg_fever",
            "avg_inputs_per_sec",
            "avg_notes_per_sec",
            "input_to_note_ratio",
        ],
    )

    # Mart 6: Player Behavioral Feature Store & Archetypes
    players_set = sorted({s["player_id"] for s in silver_sessions})
    mart_players: list[dict[str, Any]] = []

    for pid in players_set:
        p_sess = [s for s in silver_sessions if s["player_id"] == pid]
        p_runs = [r for r in silver_runs if r["player_id"] == pid and r["status"] == "completed"]
        p_hits = [h for h in all_silver_hits if h["player_id"] == pid and measured_onset(h)]
        p_loadouts = [lr for lr in loadout_records if lr["player_id"] == pid]
        partners = Counter(lr["partner_id"] for lr in p_loadouts if lr.get("partner_id"))
        fav_partner = partners.most_common(1)[0][0] if partners else "—"

        accuracies = [r["accuracy_pct"] for r in p_runs if r["accuracy_pct"] is not None]
        avg_acc = round(statistics.mean(accuracies), 2) if accuracies else None
        mean_onset = round(statistics.mean([h["signed_delta_ms"] for h in p_hits]), 2) if p_hits else None
        std_onset = (
            round(statistics.stdev([h["signed_delta_ms"] for h in p_hits]), 2) if len(p_hits) >= 2 else None
        )
        avg_ghost_ratio = (
            round(statistics.mean([r["ghost_tap_ratio"] for r in p_runs]), 3) if p_runs else None
        )
        total_skills = sum(r["skills_used"] for r in p_runs)

        # Rule-based behavioral archetype
        if not p_runs:
            archetype = "No completed live"
        elif avg_acc is not None and avg_acc >= 88.0 and std_onset is not None and std_onset <= 35.0:
            archetype = "Precision Stage Ace"
        elif mean_onset is not None and mean_onset < -14.0 and (avg_ghost_ratio or 0) >= 0.35:
            archetype = "Eager Early Tempo Sprinter"
        elif mean_onset is not None and mean_onset > 14.0:
            archetype = "Reactive Late-Beat Catcher"
        elif total_skills == 0 and any(r["grit_underutilized_flag"] for r in p_runs):
            archetype = "Solo Grit Purist (Skill Untapped)"
        else:
            archetype = "Balanced Clover Idol Producer"

        mart_players.append(
            {
                "player_id": pid,
                "sessions_count": len(p_sess),
                "completed_runs": len(p_runs),
                "favorite_partner": fav_partner,
                "avg_accuracy_pct": avg_acc,
                "onset_mean_ms": mean_onset,
                "onset_std_ms": std_onset,
                "avg_ghost_tap_ratio": avg_ghost_ratio,
                "total_skills_cast": total_skills,
                "behavioral_archetype": archetype,
            }
        )

    write_csv(
        marts_dir / "mart_player_features.csv",
        mart_players,
        [
            "player_id",
            "sessions_count",
            "completed_runs",
            "favorite_partner",
            "avg_accuracy_pct",
            "onset_mean_ms",
            "onset_std_ms",
            "avg_ghost_tap_ratio",
            "total_skills_cast",
            "behavioral_archetype",
        ],
    )

    # Global Raw vs Cleaned Timing Histogram (15 bins from -150ms to +150ms, width 20ms)
    hist_bins = []
    all_raw_deltas = [h["signed_delta_ms"] for h in all_silver_hits if h["signed_delta_ms"] is not None]
    all_clean_onsets = sorted([h["signed_delta_ms"] for h in all_silver_hits if measured_onset(h)])

    for b in range(15):
        lo = -150 + b * 20
        hi = lo + 20
        raw_c = sum(
            1 for v in all_raw_deltas if (lo <= v < hi) or (b == 14 and v >= hi) or (b == 0 and v < lo)
        )
        clean_c = sum(1 for v in all_clean_onsets if (lo <= v < hi) or (b == 14 and v == hi))
        hist_bins.append(
            {
                "bin_label": "< -130ms" if b == 0 else "≥ 130ms" if b == 14 else f"{lo}..{hi}ms",
                "center_ms": lo + 10,
                "raw_count": raw_c,
                "clean_onset_count": clean_c,
            }
        )

    # Global KPIs & Automated Actionable Insights
    global_raw_mean = safe_round(statistics.mean(all_raw_deltas), 2) if all_raw_deltas else None
    global_raw_std = safe_round(statistics.stdev(all_raw_deltas), 2) if len(all_raw_deltas) >= 2 else None
    global_clean_mean = safe_round(statistics.mean(all_clean_onsets), 2) if all_clean_onsets else None
    global_clean_median = safe_round(statistics.median(all_clean_onsets), 2) if all_clean_onsets else None
    global_clean_std = (
        safe_round(statistics.stdev(all_clean_onsets), 2) if len(all_clean_onsets) >= 2 else None
    )
    high_sev_issues = sum(1 for i in dq_issues if i["severity"] == "HIGH")
    med_sev_issues = sum(1 for i in dq_issues if i["severity"] == "MEDIUM")
    dq_score = max(
        0.0,
        round(100.0 - high_sev_issues * 8.0 - med_sev_issues * 2.5 - malformed_count * 5.0, 1),
    )

    insights = _generate_automated_insights(
        mart_lanes=mart_lanes,
        silver_runs=silver_runs,
        all_silver_ghosts=all_silver_ghosts,
        global_raw_std=global_raw_std,
        global_clean_mean=global_clean_mean,
        global_clean_std=global_clean_std,
        dq_issues=dq_issues,
    )

    cohort = build_columnar(warehouse_db)
    write_csv(
        marts_dir / "mart_cohort_timing.csv",
        cohort,
        ["song_id", "difficulty", "players", "hits", "median_ms", "mad_ms", "ci_low_ms", "ci_high_ms"],
    )
    report = {
        "report_version": 2,
        "cohort_timing": cohort,
        "generated_at_iso": dt.datetime.now(dt.UTC).isoformat(timespec="seconds").replace("+00:00", "Z"),
        "storage": {
            "raw_files": [p.name for p in raw_files],
            "warehouse_db": "warehouse/analytics_warehouse.db",
            "marts_dir": "marts/",
            "silver_parquet": "warehouse/parquet/",
        },
        "kpis": {
            "total_players": len(players_set),
            "total_sessions": total_sess,
            "raw_lines_scanned": raw_line_count,
            "deduplicated_events": len(bronze_events),
            "duplicates_dropped": duplicate_count,
            "completed_runs": sum(1 for r in silver_runs if r["status"] == "completed"),
            "total_note_judgements": len(all_silver_hits),
            "total_unmatched_keypresses": len(all_silver_ghosts),
            "near_miss_ghosts": sum(1 for g in all_silver_ghosts if g["ghost_class"] == "near_miss_window"),
            "panic_spam_ghosts": sum(1 for g in all_silver_ghosts if g["ghost_class"] == "distant"),
            "raw_mean_delta_ms": global_raw_mean,
            "raw_std_delta_ms": global_raw_std,
            "clean_onset_mean_ms": global_clean_mean,
            "clean_onset_median_ms": global_clean_median,
            "clean_onset_std_ms": global_clean_std,
            "observed_onsets": len(all_clean_onsets),
            "no_candidate_ghosts": sum(g["ghost_class"] == "no_candidate" for g in all_silver_ghosts),
            "data_quality_score": dq_score if raw_line_count else None,
        },
        "funnel": mart_funnel,
        "timing_histogram": hist_bins,
        "lane_ergonomics": mart_lanes,
        "note_type_breakdown": note_type_stats,
        "timeseries_deciles": mart_timeseries,
        "idol_prep_affinity": mart_affinity,
        "dialogue_telemetry": dialogue_records,
        "runs": silver_runs,
        "player_profiles": mart_players,
        "dq_summary": {
            "score": dq_score,
            "counts_by_type": dict(Counter(i["issue_type"] for i in dq_issues)),
            "issues": dq_issues[:25],
        },
        "insights": insights,
    }

    report_json_path = marts_dir / "analytics_report.json"
    report_json_path.write_text(json.dumps(report, indent=2, ensure_ascii=False), encoding="utf-8")

    md_report_path = reports_dir / "latest_insights.md"
    md_report_path.write_text(_render_markdown_report(report), encoding="utf-8")

    return report


def _persist_silver_sqlite(
    db_path: Path,
    dq_issues: list[dict[str, Any]],
    bronze_events: list[dict[str, Any]],
    silver_sessions: list[dict[str, Any]],
    silver_runs: list[dict[str, Any]],
    silver_hits: list[dict[str, Any]],
    silver_ghosts: list[dict[str, Any]],
    silver_ts: list[dict[str, Any]],
) -> None:
    with sqlite3.connect(str(db_path)) as conn:
        conn.executescript(
            """
            CREATE TABLE dq_issues (
                id INTEGER PRIMARY KEY AUTOINCREMENT,
                issue_type TEXT,
                severity TEXT,
                session_id TEXT,
                run_id TEXT,
                event_id TEXT,
                detail TEXT
            );

            CREATE TABLE silver_events (
                event_id TEXT PRIMARY KEY,
                session_id TEXT,
                player_id TEXT,
                seq_no INTEGER,
                event_name TEXT,
                event_category TEXT,
                client_ts_iso TEXT,
                server_ts_iso TEXT,
                ingest_lag_ms REAL,
                screen TEXT,
                run_id TEXT
            );

            CREATE TABLE silver_sessions (
                session_id TEXT PRIMARY KEY,
                player_id TEXT,
                started_at_iso TEXT,
                ended_at_iso TEXT,
                duration_sec REAL,
                total_events INTEGER,
                tab_background_count INTEGER,
                max_funnel_stage INTEGER,
                language TEXT,
                timezone TEXT,
                viewport TEXT,
                audio_latency_ms REAL,
                median_ingest_lag_ms REAL
            );

            CREATE TABLE silver_live_runs (
                run_id TEXT PRIMARY KEY,
                session_id TEXT,
                player_id TEXT,
                song_id TEXT,
                difficulty TEXT,
                outfit_id TEXT,
                partner_id TEXT,
                training_id TEXT,
                note_speed REAL,
                status TEXT,
                rank TEXT,
                final_score INTEGER,
                max_combo INTEGER,
                accuracy_pct REAL,
                judged_notes INTEGER,
                raw_mean_delta_ms REAL,
                raw_std_delta_ms REAL,
                onset_mean_ms REAL,
                onset_median_ms REAL,
                onset_std_ms REAL,
                onset_iqr_ms REAL,
                recommended_offset_ms INTEGER,
                h1_accuracy_pct REAL,
                h2_accuracy_pct REAL,
                fatigue_delta_pct REAL,
                unmatched_presses INTEGER,
                near_miss_ghosts INTEGER,
                panic_spam_ghosts INTEGER,
                ghost_tap_ratio REAL,
                skills_used INTEGER,
                grit_ready_2s_windows INTEGER,
                grit_underutilized_flag INTEGER,
                clovers_collected INTEGER
            );

            CREATE TABLE silver_note_hits (
                event_id TEXT PRIMARY KEY,
                run_id TEXT,
                session_id TEXT,
                player_id TEXT,
                note_id INTEGER,
                lane INTEGER,
                lane_key TEXT,
                hand TEXT,
                finger_zone TEXT,
                note_type TEXT,
                is_onset INTEGER,
                song_quartile TEXT,
                expected_ms REAL,
                actual_ms REAL,
                signed_delta_ms REAL,
                abs_delta_ms REAL,
                judgement TEXT,
                timing_bucket TEXT,
                score_delta INTEGER,
                combo_after INTEGER,
                stamina_after REAL,
                grit_after REAL,
                fever_active INTEGER
            );

            CREATE TABLE silver_unmatched_inputs (
                event_id TEXT PRIMARY KEY,
                run_id TEXT,
                session_id TEXT,
                player_id TEXT,
                lane INTEGER,
                lane_key TEXT,
                song_time_ms REAL,
                nearest_note_dist_ms REAL,
                ghost_class TEXT,
                current_stamina REAL
            );

            CREATE TABLE silver_timeseries (
                id INTEGER PRIMARY KEY AUTOINCREMENT,
                run_id TEXT,
                song_time_ms REAL,
                progress_pct REAL,
                score INTEGER,
                combo INTEGER,
                stamina REAL,
                grit REAL,
                fever_gauge REAL,
                rolling_inputs_2s INTEGER,
                rolling_notes_2s INTEGER
            );
            """
        )

        conn.executemany(
            "INSERT INTO dq_issues (issue_type, severity, session_id, run_id, event_id, detail) VALUES (?, ?, ?, ?, ?, ?)",
            [
                (
                    i["issue_type"],
                    i["severity"],
                    i["session_id"],
                    i["run_id"],
                    i["event_id"],
                    i["detail"],
                )
                for i in dq_issues
            ],
        )

        conn.executemany(
            "INSERT INTO silver_events VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)",
            [
                (
                    e["event_id"],
                    e["session_id"],
                    e.get("player_id"),
                    int(e.get("seq_no") or 0),
                    e.get("event_name"),
                    e.get("event_category"),
                    e.get("client_ts_iso"),
                    e.get("server_ts_iso"),
                    e.get("_ingest_lag_ms"),
                    e.get("screen"),
                    e.get("run_id"),
                )
                for e in bronze_events
            ],
        )

        conn.executemany(
            "INSERT INTO silver_sessions VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)",
            [tuple(s.values()) for s in silver_sessions],
        )

        conn.executemany(
            "INSERT INTO silver_live_runs VALUES (" + ",".join(["?"] * 33) + ")",
            [tuple(r.values()) for r in silver_runs],
        )

        conn.executemany(
            "INSERT INTO silver_note_hits VALUES (" + ",".join(["?"] * 23) + ")",
            [
                (
                    h["event_id"],
                    h["run_id"],
                    h["session_id"],
                    h["player_id"],
                    h["note_id"],
                    h["lane"],
                    h["lane_key"],
                    h["hand"],
                    h["finger_zone"],
                    h["note_type"],
                    h["is_onset"],
                    h["song_quartile"],
                    h["expected_ms"],
                    h["actual_ms"],
                    h["signed_delta_ms"],
                    h["abs_delta_ms"],
                    h["judgement"],
                    h["timing_bucket"],
                    h["score_delta"],
                    h["combo_after"],
                    h["stamina_after"],
                    h["grit_after"],
                    h["fever_active"],
                )
                for h in silver_hits
            ],
        )

        conn.executemany(
            "INSERT INTO silver_unmatched_inputs VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)",
            [tuple(g.values()) for g in silver_ghosts],
        )

        conn.executemany(
            "INSERT INTO silver_timeseries (run_id, song_time_ms, progress_pct, score, combo, stamina, grit, fever_gauge, rolling_inputs_2s, rolling_notes_2s) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)",
            [tuple(t.values()) for t in silver_ts],
        )


def _generate_automated_insights(
    mart_lanes: list[dict[str, Any]],
    silver_runs: list[dict[str, Any]],
    all_silver_ghosts: list[dict[str, Any]],
    global_raw_std: float | None,
    global_clean_mean: float | None,
    global_clean_std: float | None,
    dq_issues: list[dict[str, Any]],
) -> list[dict[str, str]]:
    insights: list[dict[str, str]] = []

    # 1. Data Cleaning Impact (Raw vs Onset Timing)
    if (
        global_raw_std is not None
        and global_clean_std is not None
        and global_raw_std - global_clean_std > 12.0
    ):
        insights.append(
            {
                "category": "Data Cleaning & Signal Recovery",
                "title": "Timing spread narrows for measured onsets",
                "finding": (
                    f"All measured deltas had a sample SD of {global_raw_std} ms. Measured onsets had a sample SD of {global_clean_std} ms."
                ),
                "action": "Always calibrate player audio offset using Silver `is_onset = 1` records rather than raw pooled judgements.",
            }
        )

    # 2. Audio Calibration Recommendation
    if global_clean_mean is not None:
        tendency = "EARLY" if global_clean_mean < -5 else "LATE" if global_clean_mean > 5 else "ON-BEAT"
        insights.append(
            {
                "category": "Timing Calibration",
                "title": f"Player Input Bias: {tendency} ({global_clean_mean:+.1f} ms mean onset)",
                "finding": (
                    f"Across onset hits, inputs arrive at {global_clean_mean:+.1f} ms relative to the beat clock."
                ),
                "action": "For an individual setting, use the latest run with at least 12 measured onsets in the calibration mart.",
            }
        )

    # 3. Left vs Right Hand Ergonomics
    active_lanes = [lane for lane in mart_lanes if lane["total_notes"] > 0]
    if len(active_lanes) == 4:
        worst_lane = max(active_lanes, key=lambda x: x["miss_rate_pct"])
        best_lane = min(active_lanes, key=lambda x: x["miss_rate_pct"])
        if worst_lane["miss_rate_pct"] - best_lane["miss_rate_pct"] >= 12.0:
            insights.append(
                {
                    "category": "Ergonomics & Chart Balance",
                    "title": f"Asymmetric Miss Bottleneck on Key [{worst_lane['lane_key']}] ({worst_lane['hand']} {worst_lane['finger_zone']})",
                    "finding": (
                        f"Lane [{worst_lane['lane_key']}] has a {worst_lane['miss_rate_pct']}% miss rate vs "
                        f"{best_lane['miss_rate_pct']}% on [{best_lane['lane_key']}]."
                    ),
                    "action": f"Recommend 'Breeze' warm-up drills or outer-finger key remapping for {worst_lane['hand']} hand.",
                }
            )

    # 4. Ghost-Tap Taxonomy (Near-miss vs Panic Spam)
    if all_silver_ghosts:
        near_cnt = sum(1 for g in all_silver_ghosts if g["ghost_class"] == "near_miss_window")
        distant = sum(g["ghost_class"] == "distant" for g in all_silver_ghosts)
        unknown = len(all_silver_ghosts) - near_cnt - distant
        insights.append(
            {
                "category": "Input distance",
                "title": "Where extra taps landed",
                "finding": f"{near_cnt} were within 260 ms of a pending note, {distant} were farther away and {unknown} had no candidate.",
                "action": "Compare lanes and song sections before changing the chart.",
            }
        )

    # 5. Partner Cheer Skill Discoverability
    wasted_runs = [r for r in silver_runs if r["grit_underutilized_flag"] == 1]
    if wasted_runs:
        insights.append(
            {
                "category": "UX & Feature Adoption",
                "title": "MMJ Partner Cheer ([SPACE]) Left Unused Despite Full Grit",
                "finding": (
                    f"In {len(wasted_runs)} completed run(s), Grit stayed ≥45 across multiple 2s windows while `skills_used = 0`."
                ),
                "action": "Compare skill use across difficulties and practice the cheer on a slower chart.",
            }
        )

    # 6. Funnel / DQ Audit
    orphan_issues = [i for i in dq_issues if i["issue_type"] == "ORPHAN_LOADOUT_NO_LIVE_START"]
    if orphan_issues:
        insights.append(
            {
                "category": "Pipeline Data Quality",
                "title": "Loadouts without a corresponding live start",
                "finding": (
                    f"DQ audit flagged {len(orphan_issues)} session(s) where `loadout_configured` did not transition into `live_start`."
                ),
                "action": "Silver warehouse isolated incomplete initializations so Live Run KPIs reflect true completed/aborted concerts.",
            }
        )

    return insights


def _render_markdown_report(report: dict[str, Any]) -> str:
    k = report["kpis"]
    lines = [
        "# TOMORROW'S CLOVER — Executive Telemetry & Behavioral Report",
        "",
        f"- **Generated At (UTC)**: `{report['generated_at_iso']}`",
        f"- **Data Quality Score**: **{k['data_quality_score']}%**",
        f"- **Players / Sessions / Completed Runs**: `{k['total_players']}` / `{k['total_sessions']}` / `{k['completed_runs']}`",
        f"- **Deduplicated Events / Note Judgements**: `{k['deduplicated_events']}` / `{k['total_note_judgements']}`",
        f"- **Raw Delta (Mean ± Std)**: `{k['raw_mean_delta_ms']} ± {k['raw_std_delta_ms']} ms`",
        f"- **Cleaned Onset Delta (Mean ± Std)**: `{k['clean_onset_mean_ms']} ± {k['clean_onset_std_ms']} ms` "
        f"({k['observed_onsets']} observed onsets)",
        "",
        "## 1. Conversion Funnel",
        "",
        "| Stage | Sessions | % of Total | Step Conv % | Avg Screen Dwell (s) |",
        "| :--- | ---: | ---: | ---: | ---: |",
    ]
    for f in report["funnel"]:
        lines.append(
            f"| {f['stage_label']} | {f['sessions_reached']} | {f['pct_of_all_sessions']}% | "
            f"{f['step_conversion_pct']}% | {f['avg_screen_dwell_sec'] if f['avg_screen_dwell_sec'] is not None else '-'} |"
        )

    lines.extend(
        [
            "",
            "## 2. 4-Lane & Hand Ergonomics",
            "",
            "| Key | Hand | Zone | Notes | Perfect % | Miss % | Weighted Acc % | Onset Mean (ms) | Ghost Taps |",
            "| :---: | :--- | :--- | ---: | ---: | ---: | ---: | ---: | ---: |",
        ]
    )
    for lane in report["lane_ergonomics"]:
        lines.append(
            f"| **{lane['lane_key']}** | {lane['hand']} | {lane['finger_zone']} | {lane['total_notes']} | "
            f"{lane['perfect_rate_pct']}% | {lane['miss_rate_pct']}% | {lane['weighted_accuracy_pct']}% | "
            f"{lane['onset_mean_ms'] if lane['onset_mean_ms'] is not None else '-'} | {lane['unmatched_ghost_taps']} |"
        )

    lines.extend(["", "## 3. Automated Insights & Recommendations", ""])
    for ins in report["insights"]:
        lines.append(f"### [{ins['category']}] {ins['title']}")
        lines.append(f"- **Finding**: {ins['finding']}")
        lines.append(f"- **Recommended Action**: {ins['action']}")
        lines.append("")

    return "\n".join(lines)


def main() -> None:
    parser = argparse.ArgumentParser(description="Run Medallion Telemetry ETL & Analytics Suite")
    parser.add_argument("--raw-dir", type=Path, default=None, help="Override raw JSONL input dir")
    parser.add_argument("--out-dir", type=Path, default=None, help="Override output data dir")
    args = parser.parse_args()

    report = run_analytics_pipeline(raw_dir=args.raw_dir, out_dir=args.out_dir)
    k = report["kpis"]
    print("=== [MMJ Analytics Pipeline Complete] ===")
    print(
        f"Sessions: {k['total_sessions']} | Events: {k['deduplicated_events']} | Runs: {k['completed_runs']}"
    )
    print(
        f"Raw Timing: {k['raw_mean_delta_ms']} ± {k['raw_std_delta_ms']} ms  -->  "
        f"Cleaned Onset: {k['clean_onset_mean_ms']} ± {k['clean_onset_std_ms']} ms "
        f"({k['observed_onsets']} observed onsets)"
    )
    print(f"Data Quality Score: {k['data_quality_score']}%")
    print(f"Warehouse DB : {report['storage']['warehouse_db']}")
    print(f"CSV Marts Dir: {report['storage']['marts_dir']}")


if __name__ == "__main__":
    main()
