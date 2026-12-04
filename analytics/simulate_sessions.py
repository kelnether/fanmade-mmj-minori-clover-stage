#!/usr/bin/env python3
"""
Synthetic Multi-Player Telemetry Cohort Simulator
Generates realistic raw JSONL event streams across distinct player personas
into an ISOLATED sandbox directory (`data/sandbox_sim` by default) to test
cohort segmentation, funnel analytics, and calibration algorithms at scale.
"""

from __future__ import annotations

import argparse
import datetime as dt
import json
import random
from pathlib import Path

PROJECT_ROOT = Path(__file__).resolve().parent.parent
DEFAULT_SANDBOX_DIR = PROJECT_ROOT / "data" / "sandbox_sim"

PERSONAS = [
    {
        "name": "precision_ace",
        "weight": 0.25,
        "mean_offset_ms": -3.0,
        "std_ms": 21.0,
        "miss_prob": 0.03,
        "ghost_rate": 0.04,
        "skill_prob": 0.85,
        "fav_partners": ["haruka", "shizuku"],
        "fav_diffs": ["encore", "spotlight"],
    },
    {
        "name": "early_sprinter",
        "weight": 0.30,
        "mean_offset_ms": -26.0,
        "std_ms": 48.0,
        "miss_prob": 0.16,
        "ghost_rate": 0.42,
        "skill_prob": 0.35,
        "fav_partners": ["airi", "haruka"],
        "fav_diffs": ["spotlight", "encore"],
    },
    {
        "name": "reactive_rookie",
        "weight": 0.30,
        "mean_offset_ms": 24.0,
        "std_ms": 58.0,
        "miss_prob": 0.24,
        "left_hand_penalty": 0.14,
        "ghost_rate": 0.28,
        "skill_prob": 0.10,
        "fav_partners": ["shizuku", "haruka", "airi"],
        "fav_diffs": ["breeze", "spotlight"],
    },
    {
        "name": "story_explorer",
        "weight": 0.15,
        "prep_only_prob": 0.65,
        "mean_offset_ms": 8.0,
        "std_ms": 42.0,
        "miss_prob": 0.12,
        "ghost_rate": 0.12,
        "skill_prob": 0.50,
        "fav_partners": ["haruka", "airi", "shizuku"],
        "fav_diffs": ["breeze"],
    },
]

SONGS = [
    ("clovers_first_step", 124, 38000, 86),
    ("blue_penguin_sky", 138, 41000, 104),
    ("more_jump_tomorrow", 152, 44000, 124),
]
OUTFITS = ["clover_uniform", "prism_stage_dress", "samo_morning_hoodie"]
TRAININGS = [
    ("stamina_samo_jog", "minori", "Endurance"),
    ("choreo_haruka_drill", "haruka", "Precision"),
    ("mc_airi_workshop", "airi", "Fever Appeal"),
    ("vocal_shizuku_harmony", "shizuku", "Composure"),
]
VIGNETTES = [
    ("vig_rooftop_notebook", "haruka", "big_dream", 180),
    ("vig_sekai_greenroom", "airi", "fan_connection", 180),
    ("vig_livestream_letter", "shizuku", "idol_dream", 200),
]


def fmt_iso(ts: dt.datetime) -> str:
    return ts.astimezone(dt.timezone.utc).isoformat(timespec="milliseconds").replace("+00:00", "Z")


def simulate_cohort(num_players: int, out_dir: Path, seed: int = 42) -> Path:
    rng = random.Random(seed)
    raw_dir = out_dir / "raw"
    raw_dir.mkdir(parents=True, exist_ok=True)
    out_file = raw_dir / "events_simulated_cohort.jsonl"

    base_time = dt.datetime(2026, 12, 4, 4, 0, 0, tzinfo=dt.timezone.utc)
    lines: list[str] = []

    for p_idx in range(1, num_players + 1):
        persona = rng.choices(PERSONAS, weights=[p["weight"] for p in PERSONAS], k=1)[0]
        player_id = f"plr_sim_{persona['name'][:4]}_{p_idx:03d}"
        num_sessions = rng.randint(1, 2)

        for s_idx in range(num_sessions):
            sess_start = base_time + dt.timedelta(minutes=p_idx * 7 + s_idx * 45)
            sess_id = f"sess_sim_{p_idx:03d}_{s_idx + 1}"
            seq = 0
            cur_time = sess_start

            def emit(name: str, cat: str, screen: str, payload: dict, run_id: str | None = None):
                nonlocal seq, cur_time
                seq += 1
                elapsed = (cur_time - sess_start).total_seconds() * 1000.0
                srv_time = cur_time + dt.timedelta(milliseconds=rng.uniform(40, 950))
                ev = {
                    "event_id": f"evt_sim_{p_idx:03d}_{s_idx + 1}_{seq:05d}",
                    "session_id": sess_id,
                    "player_id": player_id,
                    "seq_no": seq,
                    "event_name": name,
                    "event_category": cat,
                    "client_ts_iso": fmt_iso(cur_time),
                    "server_ts_iso": fmt_iso(srv_time),
                    "session_elapsed_ms": round(elapsed, 1),
                    "screen": screen,
                    "run_id": run_id,
                    "client_meta": {
                        "viewport_w": 1440,
                        "viewport_h": 900,
                        "device_pixel_ratio": 2,
                        "audio_base_latency_ms": 5.4,
                    },
                    "payload": payload,
                }
                lines.append(json.dumps(ev))

            emit(
                "session_start",
                "session",
                "title",
                {
                    "user_agent": "SimulatedBrowser/1.0",
                    "language": "en-US",
                    "timezone": "UTC",
                    "returning_player": s_idx > 0,
                    "saved_lifetime_runs": s_idx,
                },
            )

            dwell_title = rng.uniform(2500, 9500)
            cur_time += dt.timedelta(milliseconds=dwell_title)
            emit(
                "screen_view",
                "navigation",
                "story_prep",
                {"from_screen": "title", "to_screen": "story_prep", "dwell_ms_on_prev": round(dwell_title, 1)},
            )

            # Story choice
            vig_id, vig_partner, c_tag, bonus = rng.choice(VIGNETTES)
            read_ms = round(rng.uniform(1800, 7200))
            cur_time += dt.timedelta(milliseconds=read_ms)
            emit(
                "dialogue_choice",
                "idol_prep",
                "story_prep",
                {
                    "vignette_id": vig_id,
                    "partner_id": vig_partner,
                    "choice_index": rng.randint(0, 2),
                    "choice_tag": c_tag,
                    "reading_time_ms": read_ms,
                    "cheer_bonus": bonus,
                },
            )

            tr_id, tr_mentor, tr_tag = rng.choice(TRAININGS)
            cur_time += dt.timedelta(milliseconds=1400)
            emit(
                "training_selected",
                "idol_prep",
                "story_prep",
                {"training_id": tr_id, "mentor_character": tr_mentor, "buff_type": tr_tag},
            )

            # Check if explorer drops off in prep
            if rng.random() < persona.get("prep_only_prob", 0.05):
                cur_time += dt.timedelta(seconds=5)
                emit(
                    "session_end",
                    "session",
                    "story_prep",
                    {
                        "exit_reason": "pagehide",
                        "total_session_ms": round((cur_time - sess_start).total_seconds() * 1000, 1),
                        "lives_started": 0,
                        "lives_completed": 0,
                    },
                )
                continue

            song_id, bpm, dur_ms, base_notes = rng.choice(SONGS)
            diff = rng.choice(persona["fav_diffs"])
            outfit_id = rng.choice(OUTFITS)
            partner_id = rng.choice(persona["fav_partners"])
            total_notes = int(base_notes * (0.65 if diff == "breeze" else 1.0 if diff == "spotlight" else 1.35))

            cur_time += dt.timedelta(seconds=2)
            emit(
                "loadout_configured",
                "idol_prep",
                "story_prep",
                {
                    "song_id": song_id,
                    "song_bpm": bpm,
                    "difficulty": diff,
                    "outfit_id": outfit_id,
                    "partner_id": partner_id,
                    "training_id": tr_id,
                    "note_speed": 1.0,
                    "story_cheer_bonus": bonus,
                },
            )

            emit(
                "screen_view",
                "navigation",
                "live_stage",
                {"from_screen": "story_prep", "to_screen": "live_stage", "dwell_ms_on_prev": 8500.0},
            )

            run_id = f"run_sim_{p_idx:03d}_{s_idx + 1}"
            emit(
                "live_start",
                "gameplay_micro",
                "live_stage",
                {
                    "run_id": run_id,
                    "song_id": song_id,
                    "song_bpm": bpm,
                    "difficulty": diff,
                    "total_notes": total_notes,
                    "duration_ms": dur_ms,
                    "outfit_id": outfit_id,
                    "partner_id": partner_id,
                    "training_id": tr_id,
                    "note_speed": 1.0,
                    "audio_offset_ms": 0,
                    "story_cheer_bonus": bonus,
                },
                run_id=run_id,
            )

            # Simulate notes & 2s timeseries
            stamina = 100.0
            grit = 0.0
            combo = 0
            max_combo = 0
            score = bonus
            counts = {"perfect": 0, "great": 0, "good": 0, "miss": 0}
            deltas: list[float] = []
            skills_used = 0
            clovers = 0
            unmatched = 0

            step_ms = (dur_ms - 2000) / max(1, total_notes)
            next_ts_ms = 2000.0
            r_notes_2s = 0
            r_inputs_2s = 0

            for n_idx in range(1, total_notes + 1):
                exp_ms = round(1000.0 + n_idx * step_ms, 1)
                cur_time = sess_start + dt.timedelta(milliseconds=15000 + exp_ms)
                lane = rng.randint(0, 3)
                ntype = "clover" if n_idx % 9 == 0 else "tap"

                miss_p = persona["miss_prob"] + (
                    persona.get("left_hand_penalty", 0.0) if lane in (0, 1) else 0.0
                )
                # Slight late-song fatigue
                if exp_ms > dur_ms * 0.65:
                    miss_p += 0.04

                if rng.random() < miss_p:
                    judg = "MISS"
                    s_delta = None
                    combo = 0
                    stamina = max(10.0, stamina - 7.0)
                    grit = min(100.0, grit + 18.0)
                    s_pts = 0
                    counts["miss"] += 1
                else:
                    s_delta = round(
                        max(-145.0, min(145.0, rng.gauss(persona["mean_offset_ms"], persona["std_ms"]))),
                        1,
                    )
                    deltas.append(s_delta)
                    ad = abs(s_delta)
                    if ad <= 46:
                        judg = "PERFECT"
                        s_pts = 1100
                        counts["perfect"] += 1
                    elif ad <= 92:
                        judg = "GREAT"
                        s_pts = 750
                        counts["great"] += 1
                    else:
                        judg = "GOOD"
                        s_pts = 400
                        counts["good"] += 1
                    if ntype == "clover":
                        clovers += 1
                        s_pts += 600
                    combo += 1
                    max_combo = max(max_combo, combo)
                    score += s_pts
                    grit = min(100.0, grit + 3.5)
                    r_inputs_2s += 1

                r_notes_2s += 1
                emit(
                    "note_judgement",
                    "gameplay_micro",
                    "live_stage",
                    {
                        "note_id": n_idx,
                        "lane": lane,
                        "note_type": ntype,
                        "expected_ms": exp_ms,
                        "actual_ms": round(exp_ms + s_delta, 1) if s_delta is not None else None,
                        "signed_delta_ms": s_delta,
                        "abs_delta_ms": abs(s_delta) if s_delta is not None else None,
                        "judgement": judg,
                        "score_delta": s_pts,
                        "combo_after": combo,
                        "stamina_after": round(stamina, 1),
                        "grit_after": round(grit, 1),
                        "fever_active": combo >= 20,
                    },
                    run_id=run_id,
                )

                # Occasional unmatched ghost keypress
                if rng.random() < persona["ghost_rate"]:
                    unmatched += 1
                    r_inputs_2s += 1
                    emit(
                        "unmatched_keypress",
                        "gameplay_micro",
                        "live_stage",
                        {
                            "lane": rng.randint(0, 3),
                            "key_code": "KeyD",
                            "song_time_ms": round(exp_ms + 80, 1),
                            "nearest_note_dist_ms": rng.randint(165, 480),
                            "current_stamina": round(stamina, 1),
                            "current_combo": combo,
                        },
                        run_id=run_id,
                    )

                # Partner cheer activation
                if grit >= 45.0 and rng.random() < persona["skill_prob"] * 0.25:
                    skills_used += 1
                    before_st = stamina
                    stamina = min(100.0, stamina + 18.0)
                    emit(
                        "skill_activated",
                        "gameplay_micro",
                        "live_stage",
                        {
                            "partner_id": partner_id,
                            "skill_name": "Partner Cheer",
                            "song_time_ms": round(exp_ms),
                            "combo_at_cast": combo,
                            "stamina_before": round(before_st, 1),
                            "stamina_after": round(stamina, 1),
                            "grit_consumed": round(grit, 1),
                        },
                        run_id=run_id,
                    )
                    grit = 0.0

                if exp_ms >= next_ts_ms:
                    emit(
                        "live_timeseries_sample",
                        "gameplay_macro",
                        "live_stage",
                        {
                            "song_time_ms": next_ts_ms,
                            "progress_pct": round((next_ts_ms / dur_ms) * 100.0, 1),
                            "score": score,
                            "combo": combo,
                            "stamina": round(stamina, 1),
                            "grit": round(grit, 1),
                            "fever_gauge": min(100.0, combo * 4.0),
                            "rolling_inputs_2s": r_inputs_2s,
                            "rolling_notes_2s": r_notes_2s,
                        },
                        run_id=run_id,
                    )
                    r_inputs_2s = 0
                    r_notes_2s = 0
                    next_ts_ms += 2000.0

            weighted = counts["perfect"] + 0.75 * counts["great"] + 0.4 * counts["good"]
            acc = round((weighted / max(1, total_notes)) * 100.0, 2)
            rank = "S" if acc >= 93 else "A" if acc >= 83 else "B" if acc >= 70 else "C"
            mean_d = round(sum(deltas) / len(deltas), 2) if deltas else 0.0
            std_d = (
                round(
                    (sum((x - mean_d) ** 2 for x in deltas) / len(deltas)) ** 0.5,
                    2,
                )
                if deltas
                else 0.0
            )

            emit(
                "live_complete",
                "gameplay_macro",
                "live_stage",
                {
                    "run_id": run_id,
                    "song_id": song_id,
                    "difficulty": diff,
                    "cleared": True,
                    "rank": rank,
                    "final_score": score,
                    "max_combo": max_combo,
                    "accuracy_pct": acc,
                    "counts": counts,
                    "mean_delta_ms": mean_d,
                    "std_delta_ms": std_d,
                    "unmatched_presses": unmatched,
                    "skills_used": skills_used,
                    "clovers_collected": clovers,
                    "partner_id": partner_id,
                    "outfit_id": outfit_id,
                },
                run_id=run_id,
            )

    out_file.write_text("\n".join(lines) + "\n", encoding="utf-8")
    return out_file


def main() -> None:
    parser = argparse.ArgumentParser(description="Simulate multi-player MMJ telemetry cohorts")
    parser.add_argument("--players", type=int, default=24, help="Number of synthetic players")
    parser.add_argument(
        "--out-dir",
        type=Path,
        default=DEFAULT_SANDBOX_DIR,
        help="Output sandbox directory (isolated from real data/)",
    )
    args = parser.parse_args()

    out_file = simulate_cohort(num_players=args.players, out_dir=args.out_dir)
    print(f"[Cohort Simulator] Generated {args.players} players -> {out_file}")


if __name__ == "__main__":
    main()
