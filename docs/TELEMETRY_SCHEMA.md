# Telemetry Architecture & Data Collection Schema

This document specifies **what** data is collected, **when** each collection trigger fires, **how** events are transported, and **how** records are stored on disk for future data processing.

---

## Transport and reliability

The browser creates a pseudonymous player ID in local storage and a session ID at page boot. Events carry an ID and strictly increasing sequence number. The SDK normally flushes every three seconds or at 25 queued records. A request carries up to 120 records. Larger requests use gzip when CompressionStream is available.

Records are saved to a browser-local retry queue until an HTTP acknowledgement accounts for accepted, duplicate and quarantined events. On page hide, a small beacon sends up to 32 pending records when it fits the browser byte budget. The records remain eligible for replay until an acknowledged request completes. Browser storage quota and clearing site data can affect recovery.

The collector accepts JSON and gzip at `POST /api/telemetry/batch`. The body and expanded content are bounded to 2 MiB, with up to 2,000 entries. A malformed batch gets an HTTP error. Valid batches can contain rejected records. The response includes `accepted`, `duplicates`, `quarantined` and sample rejection reasons.

## A synthetic example

```json
{
  "schema_version": "1.0",
  "event_id": "example_note_42",
  "session_id": "example_session",
  "player_id": "example_player",
  "seq_no": 42,
  "event_name": "note_judgement",
  "event_category": "gameplay_micro",
  "client_ts_iso": "2026-01-15T12:00:01.020Z",
  "session_elapsed_ms": 9500,
  "screen": "live_stage",
  "run_id": "example_run",
  "client_meta": {"viewport_w": 1440, "viewport_h": 900},
  "payload": {"note_id": 4, "lane": 1, "note_type": "tap", "expected_ms": 1000,
              "actual_ms": 1020, "signed_delta_ms": 20, "judgement": "PERFECT"}
}
```

The server assigns the canonical category and the UTC receipt time. A missing version or legacy version `0` maps to version `1.0`. Unsupported versions and unknown event names enter quarantine. The exact required fields and payload checks are defined in [the Pydantic registry](../server/schemas.py).

## 3. Event Taxonomy & Collection Triggers

### Tier A: Session & UI Funnel (`category = "session"` / `"navigation"`)

| `event_name` | Collection Trigger (When) | Key `payload` Fields |
| :--- | :--- | :--- |
| `session_start` | Immediately when the web app initializes | `user_agent`, `language`, `timezone`, `returning_player`, `saved_lifetime_runs` |
| `screen_view` | Whenever the player switches screens (`title`, `story_prep`, `live_stage`, `results`) | `from_screen`, `to_screen`, `dwell_ms_on_prev` |
| `settings_updated` | When the player changes note speed, audio volume, or timing offset | `setting_key`, `old_value`, `new_value` |
| `session_heartbeat` | Every 15 seconds while session is active | `active_screen`, `is_playing_live`, `cumulative_events_sent` |
| `session_end` | On `visibilitychange` (hidden) or `pagehide` via `sendBeacon` | `total_session_ms`, `lives_started`, `lives_completed` |

### Tier B: Idol Prep & Player Preference (`category = "idol_prep"`)

| `event_name` | Collection Trigger (When) | Key `payload` Fields |
| :--- | :--- | :--- |
| `dialogue_choice` | Player selects a response in Minori's pre-live story vignette | `vignette_id`, `partner_id`, `choice_index`, `choice_tag` (`grit` / `cheer` / `idol_dream`), `reading_time_ms`, `cheer_bonus` |
| `training_selected` | Player selects a pre-live Rooftop Training card | `training_id`, `mentor_character` (`minori` / `haruka` / `airi` / `shizuku`), `buff_type` |
| `loadout_configured` | Player clicks **Start Stage Live!** | `song_id`, `song_bpm`, `difficulty`, `outfit_id`, `partner_id`, `training_id`, `note_speed` |

### Tier C: High-Frequency Rhythm Micro-Events (`category = "gameplay_micro"`)

| `event_name` | Collection Trigger (When) | Key `payload` Fields |
| :--- | :--- | :--- |
| `live_start` | Chart and audio engine start a live | `run_id`, `song_id`, `difficulty`, `total_notes`, `duration_ms`, `outfit_id`, `partner_id`, `training_id`, `note_speed`, `audio_offset_ms` |
| `note_judgement` | Every time a note is hit OR crosses the miss window | `note_id`, `lane` (`0..3`), `note_type` (`tap` / `hold_head` / `hold_tail` / `clover`), `expected_ms`, `actual_ms`, `signed_delta_ms` (`actual - expected`, `<0` early, `>0` late, `null` if untouched miss), `abs_delta_ms`, `judgement` (`PERFECT` / `GREAT` / `GOOD` / `MISS`), `score_delta`, `combo_after`, `stamina_after`, `grit_after`, `fever_active` |
| `unmatched_keypress` | Player presses `D/F/J/K` when no hittable note is within the 150 ms window on that lane | `lane`, `key_code`, `song_time_ms`, `nearest_note_dist_ms`, `current_stamina`, `current_combo` |
| `skill_activated` | Player presses `Space` or taps the ready button to fire MMJ Partner Cheer Skill | `partner_id`, `skill_name`, `song_time_ms`, `combo_at_cast`, `stamina_before`, `stamina_after`, `grit_consumed` |
| `fever_state_change` | Fever ("SUPER MORE JUMP!") activates or expires | `state` (`activated` / `ended`), `song_time_ms`, `current_combo` |

### Tier D: Periodic Time-Series & Macro Outcomes (`category = "gameplay_macro"`)

| `event_name` | Collection Trigger (When) | Key `payload` Fields |
| :--- | :--- | :--- |
| `live_timeseries_sample` | Sampled every **2,000 ms** of song time during an active live | `song_time_ms`, `progress_pct`, `score`, `combo`, `stamina`, `grit`, `fever_gauge`, `rolling_inputs_2s`, `rolling_notes_2s` |
| `live_complete` | Song reaches completion | `run_id`, `song_id`, `difficulty`, `cleared`, `rank` (`S`/`A`/`B`/`C`), `final_score`, `max_combo`, `accuracy_pct`, `counts` (`perfect`, `great`, `good`, `miss`), `mean_delta_ms`, `std_delta_ms`, `early_count`, `late_count`, `lane_miss_counts` (`[l0, l1, l2, l3]`), `unmatched_presses`, `skills_used`, `clovers_collected` |
| `live_abort` | Player leaves mid-song | `run_id`, `song_id`, `difficulty`, `abort_at_song_ms`, `progress_pct`, `score_at_abort`, `stamina_at_abort`, `misses_at_abort` |

---

The SDK also emits `client_error` for uncaught JavaScript errors and promise rejections. The registry reserves `calibration_tap` and `calibration_complete` for compatible clients. The current UI emits `settings_updated` when a player adjusts the timing slider.

## Storage and access

SQLite WAL stores `sessions`, `events`, `live_runs` and `note_judgements` in `data/telemetry.db`. Inserts use the event ID as a primary key. Valid event inserts and a pending JSONL shard are committed together. A restart replays pending writes to the same shard path and clears the outbox after publication. Rejected records and their reasons are stored locally in `quarantine`.

Bronze shards use the layout `data/raw/date=YYYY-MM-DD/hour=HH/part-<uuid>.jsonl`, partitioned by UTC receipt time. SQLite and JSONL reside on the same local host. Storage-level durability depends on the host filesystem.

`GET /api/telemetry/status` returns collector totals. A `session_id` filter limits the recent-event preview. `GET /api/telemetry/export` streams indexed events, with optional `session_id` and `run_id` filters. Player and session IDs, browser metadata, timing records and diagnostic text are local runtime data. The repository excludes the entire data directory.
