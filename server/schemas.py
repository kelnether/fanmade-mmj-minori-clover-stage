"""
Versioned telemetry data contracts (schema registry) for TOMORROW'S CLOVER.

* Envelope + per-event payload models are defined with Pydantic v2.
* The registry is CLOSED: unknown event names are rejected into the quarantine
  (dead-letter) sink instead of silently polluting the lake.
* Payload models allow extra fields (forward-compatible), but enforce the types
  of the fields that downstream SQL models depend on.
* Legacy v0 events (no `schema_version`) are up-cast to v1 on ingest.
"""

from __future__ import annotations

import datetime as dt
from typing import Any, Literal

from pydantic import BaseModel, ConfigDict, Field, ValidationError, field_validator

CURRENT_SCHEMA_VERSION = "1.0"


class _Payload(BaseModel):
    model_config = ConfigDict(extra="allow", allow_inf_nan=False)


# --------------------------------------------------------------------- session
class SessionStart(_Payload):
    user_agent: str | None = None
    language: str | None = None
    timezone: str | None = None
    returning_player: bool | None = None
    saved_lifetime_runs: int | None = None


class SessionHeartbeat(_Payload):
    active_screen: str | None = None
    is_playing_live: bool | None = None
    cumulative_events_sent: int | None = None


class SessionEnd(_Payload):
    exit_reason: str | None = None
    total_session_ms: float | None = None
    lives_started: int | None = None
    lives_completed: int | None = None


# ------------------------------------------------------------------ navigation
class ScreenView(_Payload):
    from_screen: str | None = None
    to_screen: str
    dwell_ms_on_prev: float | None = Field(default=None, ge=0)


class SettingsUpdated(_Payload):
    setting_key: str
    old_value: Any = None
    new_value: Any = None


# ------------------------------------------------------------------- idol prep
class DialogueChoice(_Payload):
    vignette_id: str
    partner_id: str | None = None
    choice_index: int = Field(ge=0)
    choice_tag: str | None = None
    reading_time_ms: float | None = Field(default=None, ge=0)
    cheer_bonus: int | None = None


class TrainingSelected(_Payload):
    training_id: str
    mentor_character: str | None = None
    buff_type: str | None = None


class LoadoutConfigured(_Payload):
    song_id: str
    difficulty: str
    song_bpm: float | None = None
    outfit_id: str | None = None
    partner_id: str | None = None
    training_id: str | None = None
    note_speed: float | None = None
    audio_offset_ms: float | None = None


# ----------------------------------------------------------------- calibration
class CalibrationTap(_Payload):
    tap_index: int = Field(ge=0)
    beat_index: int | None = None
    beat_ms: float
    tap_ms: float
    signed_delta_ms: float
    bpm: float | None = None


class CalibrationComplete(_Payload):
    taps: int = Field(ge=0)
    median_offset_ms: float | None = None
    mad_ms: float | None = None
    applied: bool = False
    applied_offset_ms: float | None = None


# -------------------------------------------------------------- gameplay micro
NoteType = Literal["tap", "clover", "hold", "hold_head", "hold_tail"]
Judgement = Literal["PERFECT", "GREAT", "GOOD", "MISS", "GOOD_SHIELDED"]


class LiveStart(_Payload):
    outfit_id: str | None = None
    partner_id: str | None = None
    training_id: str | None = None
    run_id: str | None = None
    song_id: str
    difficulty: str
    total_notes: int | None = Field(default=None, ge=0)
    duration_ms: float | None = Field(default=None, gt=0)
    note_speed: float | None = None
    audio_offset_ms: float | None = None


class NoteJudgement(_Payload):
    note_id: int
    lane: int = Field(ge=0, le=3)
    note_type: NoteType
    expected_ms: float
    abs_delta_ms: float | None = None
    actual_ms: float | None = None
    signed_delta_ms: float | None = None
    judgement: Judgement
    score_delta: int | None = None
    combo_after: int | None = Field(default=None, ge=0)
    stamina_after: float | None = None
    grit_after: float | None = None
    fever_active: bool | None = None

    @field_validator("signed_delta_ms")
    @classmethod
    def _sane_delta(cls, v: float | None) -> float | None:
        if v is not None and abs(v) > 10_000:
            raise ValueError("signed_delta_ms out of physical range (|x| > 10s)")
        return v


class UnmatchedKeypress(_Payload):
    lane: int = Field(ge=0, le=3)
    song_time_ms: float | None = None
    nearest_note_dist_ms: float | None = None
    current_stamina: float | None = None
    current_combo: int | None = None


class SkillActivated(_Payload):
    partner_id: str | None = None
    song_time_ms: float | None = None
    combo_at_cast: int | None = None
    stamina_before: float | None = None
    stamina_after: float | None = None
    grit_consumed: float | None = None


class FeverStateChange(_Payload):
    state: Literal["activated", "ended"]
    song_time_ms: float | None = None
    current_combo: int | None = None


# -------------------------------------------------------------- gameplay macro
class LiveTimeseriesSample(_Payload):
    song_time_ms: float
    progress_pct: float = Field(ge=0, le=100.5)
    score: int | None = None
    combo: int | None = None
    stamina: float | None = None
    grit: float | None = None
    fever_gauge: float | None = None
    rolling_inputs_2s: int | None = None
    rolling_notes_2s: int | None = None


class LiveComplete(_Payload):
    mean_delta_ms: float | None = None
    std_delta_ms: float | None = None
    outfit_id: str | None = None
    partner_id: str | None = None
    unmatched_presses: int | None = None
    skills_used: int | None = None
    clovers_collected: int | None = None
    run_id: str | None = None
    song_id: str | None = None
    difficulty: str | None = None
    rank: str | None = None
    final_score: int | None = None
    max_combo: int | None = None
    accuracy_pct: float | None = Field(default=None, ge=0, le=100)
    counts: dict[str, int] | None = None


class LiveAbort(_Payload):
    difficulty: str | None = None
    run_id: str | None = None
    song_id: str | None = None
    abort_at_song_ms: float | None = None
    progress_pct: float | None = None
    score_at_abort: int | None = None


# ----------------------------------------------------------------- diagnostics
class ClientError(_Payload):
    message: str
    filename: str | None = None
    lineno: int | None = None
    colno: int | None = None
    kind: str | None = None


# name -> (canonical category, payload model)
EVENT_REGISTRY: dict[str, tuple[str, type[_Payload]]] = {
    "session_start": ("session", SessionStart),
    "session_heartbeat": ("session", SessionHeartbeat),
    "session_end": ("session", SessionEnd),
    "screen_view": ("navigation", ScreenView),
    "settings_updated": ("navigation", SettingsUpdated),
    "dialogue_choice": ("idol_prep", DialogueChoice),
    "training_selected": ("idol_prep", TrainingSelected),
    "loadout_configured": ("idol_prep", LoadoutConfigured),
    "calibration_tap": ("calibration", CalibrationTap),
    "calibration_complete": ("calibration", CalibrationComplete),
    "live_start": ("gameplay_micro", LiveStart),
    "note_judgement": ("gameplay_micro", NoteJudgement),
    "unmatched_keypress": ("gameplay_micro", UnmatchedKeypress),
    "skill_activated": ("gameplay_micro", SkillActivated),
    "fever_state_change": ("gameplay_micro", FeverStateChange),
    "live_timeseries_sample": ("gameplay_macro", LiveTimeseriesSample),
    "live_complete": ("gameplay_macro", LiveComplete),
    "live_abort": ("gameplay_macro", LiveAbort),
    "client_error": ("diagnostics", ClientError),
}


class ClientMeta(BaseModel):
    model_config = ConfigDict(extra="allow", allow_inf_nan=False)
    viewport_w: int | None = None
    viewport_h: int | None = None
    device_pixel_ratio: float | None = None
    audio_base_latency_ms: float | None = None
    clock_offset_ms: float | None = None
    app_version: str | None = None


class EventEnvelope(BaseModel):
    """Common envelope shared by every telemetry event."""

    model_config = ConfigDict(extra="ignore", allow_inf_nan=False)

    schema_version: str = CURRENT_SCHEMA_VERSION
    event_id: str = Field(min_length=6, max_length=96)
    session_id: str = Field(min_length=4, max_length=96)
    player_id: str = Field(min_length=3, max_length=96)
    seq_no: int = Field(ge=0, le=2147483647)
    event_name: str
    event_category: str | None = None
    client_ts_iso: str
    session_elapsed_ms: float | None = None
    screen: str | None = None
    run_id: str | None = None
    client_meta: ClientMeta = Field(default_factory=ClientMeta)
    payload: dict[str, Any] = Field(default_factory=dict)

    @field_validator("client_ts_iso")
    @classmethod
    def check_timestamp(cls, value: str) -> str:
        parsed = dt.datetime.fromisoformat(value.replace("Z", "+00:00"))
        if parsed.tzinfo is None:
            raise ValueError("timestamp needs a timezone")
        return value


def validate_event(raw: dict[str, Any]) -> tuple[dict[str, Any] | None, str | None]:
    """Return (normalized_event, None) on success or (None, error_reason) on failure."""
    if not isinstance(raw, dict):
        return None, "event is not a JSON object"
    raw = dict(raw)
    if raw.get("schema_version") in (None, "0"):
        raw["schema_version"] = CURRENT_SCHEMA_VERSION
    if raw["schema_version"] != CURRENT_SCHEMA_VERSION:
        return None, "unsupported schema version"
    try:
        env = EventEnvelope.model_validate(raw)
    except ValidationError as exc:
        return None, f"envelope: {_short_errors(exc)}"

    spec = EVENT_REGISTRY.get(env.event_name)
    if spec is None:
        return None, f"unknown event_name '{env.event_name}' (not in schema registry)"
    category, model = spec
    try:
        payload = model.model_validate(env.payload).model_dump(mode="json", exclude_unset=True)
    except ValidationError as exc:
        return None, f"payload[{env.event_name}]: {_short_errors(exc)}"

    out = env.model_dump(mode="json")
    out["event_category"] = category  # server-side canonical category
    if category in ("gameplay_micro", "gameplay_macro"):
        out["run_id"] = env.run_id or payload.get("run_id")
        if not isinstance(out["run_id"], str) or not out["run_id"]:
            return None, "gameplay events require a run_id"
    out["payload"] = payload
    return out, None


def _short_errors(exc: ValidationError) -> str:
    parts = []
    for err in exc.errors()[:4]:
        loc = ".".join(str(x) for x in err.get("loc", ()))
        parts.append(f"{loc}: {err.get('msg')}")
    return "; ".join(parts)
