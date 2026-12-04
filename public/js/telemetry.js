/**
 * TelemetryCollector SDK
 * Buffered batch event collection with monotonic sequencing, retry queue,
 * sendBeacon unload persistence, and live UI subscriber hooks.
 */

const PLAYER_ID_KEY = "mmj_clover_player_id";
const FALLBACK_QUEUE_KEY = "mmj_clover_unsent_events";
const OUTBOX_PREFIX = "mmj_clover_outbox:";
const LIFETIME_RUNS_KEY = "mmj_clover_lifetime_runs";

function randomHex(len = 8) {
  const bytes = new Uint8Array(Math.ceil(len / 2));
  crypto.getRandomValues(bytes);
  return Array.from(bytes, (b) => b.toString(16).padStart(2, "0"))
    .join("")
    .slice(0, len);
}

export class TelemetryCollector {
  constructor(options = {}) {
    this.endpoint = options.endpoint || "/api/telemetry/batch";
    this.statusEndpoint = options.statusEndpoint || "/api/telemetry/status";
    this.batchThreshold = options.batchThreshold || 25;
    this.flushIntervalMs = options.flushIntervalMs || 3000;
    this.heartbeatIntervalMs = options.heartbeatIntervalMs || 15000;

    this.bootPerfMs = performance.now();
    const returning = Boolean(localStorage.getItem(PLAYER_ID_KEY));
    this.playerId = localStorage.getItem(PLAYER_ID_KEY) || `plr_${randomHex(12)}`;
    localStorage.setItem(PLAYER_ID_KEY, this.playerId);

    this.sessionId = `sess_${Math.floor(Date.now() / 1000)}_${randomHex(6)}`;
    this.seqNo = 0;
    this.currentScreen = "title";
    this.screenEnteredPerfMs = this.bootPerfMs;
    this.currentRunId = null;
    this.audioBaseLatencyMs = null;

    this.queue = this._loadFallbackQueue();
    this.recentLocalEvents = [];
    this.stats = {
      queued: this.queue.length,
      sent: 0,
      rejected: 0,
      batchesSucceeded: 0,
      batchesFailed: 0,
      livesStarted: 0,
      livesCompleted: 0,
      lastFlushIso: null,
    };

    this.listeners = new Set();
    this._flushing = false;
    this._ended = false;

    this._setupTimersAndLifecycle();
    this._emitSessionStart(returning);
  }

  onUpdate(fn) {
    this.listeners.add(fn);
    fn(this.getSnapshot());
    return () => this.listeners.delete(fn);
  }

  _notify() {
    const snap = this.getSnapshot();
    for (const fn of this.listeners) {
      try {
        fn(snap);
      } catch {
        // Ignore UI observer errors
      }
    }
  }

  getSnapshot() {
    return {
      playerId: this.playerId,
      sessionId: this.sessionId,
      currentScreen: this.currentScreen,
      currentRunId: this.currentRunId,
      seqNo: this.seqNo,
      stats: { ...this.stats, queued: this.queue.length },
      recentLocalEvents: this.recentLocalEvents.slice(0, 25),
    };
  }

  setAudioLatencyMs(ms) {
    if (typeof ms === "number" && Number.isFinite(ms)) {
      this.audioBaseLatencyMs = Math.round(ms * 100) / 100;
    }
  }

  setRunId(runId) {
    this.currentRunId = runId || null;
    this._notify();
  }

  setScreen(nextScreen) {
    const nowPerf = performance.now();
    const dwellMs = Math.round((nowPerf - this.screenEnteredPerfMs) * 10) / 10;
    const prevScreen = this.currentScreen;
    this.currentScreen = nextScreen;
    this.screenEnteredPerfMs = nowPerf;

    this.track("screen_view", "navigation", {
      from_screen: prevScreen,
      to_screen: nextScreen,
      dwell_ms_on_prev: dwellMs,
    });
  }

  incrementLifetimeRuns() {
    const prev = Number(localStorage.getItem(LIFETIME_RUNS_KEY) || "0");
    const next = prev + 1;
    localStorage.setItem(LIFETIME_RUNS_KEY, String(next));
    return next;
  }

  track(eventName, eventCategory = "general", payload = {}, options = {}) {
    this.seqNo += 1;
    const nowIso = new Date().toISOString();
    const elapsedMs = Math.round((performance.now() - this.bootPerfMs) * 10) / 10;

    if (eventName === "live_start") this.stats.livesStarted += 1;
    if (eventName === "live_complete") this.stats.livesCompleted += 1;

    const eventRecord = {
      schema_version: "1.0",
      event_id: `evt_${this.sessionId.slice(-6)}_${String(this.seqNo).padStart(5, "0")}_${randomHex(4)}`,
      session_id: this.sessionId,
      player_id: this.playerId,
      seq_no: this.seqNo,
      event_name: eventName,
      event_category: eventCategory,
      client_ts_iso: nowIso,
      session_elapsed_ms: elapsedMs,
      screen: this.currentScreen,
      run_id: options.runId !== undefined ? options.runId : this.currentRunId,
      client_meta: {
        viewport_w: window.innerWidth,
        viewport_h: window.innerHeight,
        device_pixel_ratio: window.devicePixelRatio || 1,
        audio_base_latency_ms: this.audioBaseLatencyMs,
      },
      payload,
    };

    this.queue.push(eventRecord);
    try {
      localStorage.setItem(OUTBOX_PREFIX + eventRecord.event_id, JSON.stringify(eventRecord));
    } catch {
      /* Memory queue remains usable if browser storage is full. */
    }
    this.recentLocalEvents.unshift(eventRecord);
    if (this.recentLocalEvents.length > 60) {
      this.recentLocalEvents.length = 60;
    }
    this.stats.queued = this.queue.length;
    this._notify();

    if (options.immediate || this.queue.length >= this.batchThreshold) {
      void this.flush();
    }

    return eventRecord;
  }

  async flush() {
    if (this._flushing || this.queue.length === 0) return;
    this._flushing = true;

    const batch = this.queue.slice(0, 120);
    this.stats.queued = this.queue.length;
    this._notify();

    const body = JSON.stringify({
      batch_id: `bat_${Date.now()}_${randomHex(4)}`,
      sent_at_iso: new Date().toISOString(),
      events: batch,
    });

    try {
      const compress = body.length > 8192 && typeof CompressionStream === "function";
      const headers = { "Content-Type": "application/json" };
      let bytes = body;
      if (compress) {
        bytes = await new Response(
          new Blob([body]).stream().pipeThrough(new CompressionStream("gzip")),
        ).blob();
        headers["Content-Encoding"] = "gzip";
      }
      const resp = await fetch(this.endpoint, { method: "POST", headers, body: bytes });
      if (!resp.ok) throw new Error(`HTTP ${resp.status}`);
      const ack = await resp.json();
      if (ack.accepted + ack.duplicates + ack.quarantined !== batch.length)
        throw new Error("Incomplete acknowledgement");
      this.queue.splice(0, batch.length);
      for (const event of batch) localStorage.removeItem(OUTBOX_PREFIX + event.event_id);
      this.stats.sent += ack.accepted + ack.duplicates;
      this.stats.rejected += ack.quarantined;
      this.stats.batchesSucceeded += 1;
      this.stats.lastFlushIso = new Date().toISOString();
    } catch {
      // Items remain queued until the collector acknowledges the batch.
      this.stats.batchesFailed += 1;
    } finally {
      this.stats.queued = this.queue.length;
      this._flushing = false;
      this._notify();
    }
  }

  flushBeaconOnExit(reason = "pagehide") {
    if (!this._ended) {
      this._ended = true;
      const elapsedMs = Math.round((performance.now() - this.bootPerfMs) * 10) / 10;
      this.track(
        "session_end",
        "session",
        {
          exit_reason: reason,
          total_session_ms: elapsedMs,
          lives_started: this.stats.livesStarted,
          lives_completed: this.stats.livesCompleted,
        },
        { immediate: false },
      );
    }

    if (this.queue.length === 0) return;

    const batch = this.queue.slice(0, 32);
    const blob = new Blob(
      [
        JSON.stringify({
          batch_id: `beacon_${Date.now()}`,
          sent_at_iso: new Date().toISOString(),
          events: batch,
        }),
      ],
      { type: "application/json" },
    );

    // Beacon acceptance confirms browser queueing only. Replay persisted IDs
    // through the acknowledged endpoint on resume; the collector deduplicates.
    if (navigator.sendBeacon && blob.size <= 60000) navigator.sendBeacon(this.endpoint, blob);
  }

  async fetchServerStatus() {
    const url = `${this.statusEndpoint}?session_id=${encodeURIComponent(this.sessionId)}`;
    const resp = await fetch(url, { cache: "no-store" });
    if (!resp.ok) throw new Error(`Status HTTP ${resp.status}`);
    return resp.json();
  }

  _emitSessionStart(returning) {
    const savedRuns = Number(localStorage.getItem(LIFETIME_RUNS_KEY) || "0");
    let tz = "UTC";
    try {
      tz = Intl.DateTimeFormat().resolvedOptions().timeZone || "UTC";
    } catch {
      // ignore
    }

    this.track(
      "session_start",
      "session",
      {
        user_agent: navigator.userAgent,
        language: navigator.language || "en-US",
        timezone: tz,
        returning_player: returning,
        saved_lifetime_runs: savedRuns,
      },
      { immediate: true },
    );
  }

  _setupTimersAndLifecycle() {
    this._flushTimer = window.setInterval(() => {
      if (this.queue.length > 0) {
        void this.flush();
      }
    }, this.flushIntervalMs);

    this._heartbeatTimer = window.setInterval(() => {
      this.track("session_heartbeat", "session", {
        active_screen: this.currentScreen,
        is_playing_live: this.currentScreen === "live_stage" && Boolean(this.currentRunId),
        cumulative_events_sent: this.stats.sent,
      });
    }, this.heartbeatIntervalMs);

    document.addEventListener("visibilitychange", () => {
      if (document.visibilityState === "hidden") {
        this.flushBeaconOnExit("visibility_hidden");
      } else {
        this._ended = false;
      }
    });

    window.addEventListener("pagehide", () => {
      this.flushBeaconOnExit("pagehide");
    });

    window.addEventListener("error", (ev) => {
      this.track(
        "client_error",
        "diagnostics",
        {
          message: String(ev.message || "Unknown error"),
          filename: ev.filename || null,
          lineno: ev.lineno || null,
          colno: ev.colno || null,
        },
        { immediate: true },
      );
    });

    window.addEventListener("unhandledrejection", (ev) => {
      this.track(
        "client_error",
        "diagnostics",
        {
          message: String(ev.reason?.message || ev.reason || "Unhandled promise rejection"),
          kind: "unhandledrejection",
        },
        { immediate: true },
      );
    });
  }

  _loadFallbackQueue() {
    try {
      const old = JSON.parse(localStorage.getItem(FALLBACK_QUEUE_KEY) || "[]");
      if (Array.isArray(old)) {
        for (const ev of old) {
          if (ev?.event_id) localStorage.setItem(OUTBOX_PREFIX + ev.event_id, JSON.stringify(ev));
        }
        localStorage.removeItem(FALLBACK_QUEUE_KEY);
      }
      const pending = Object.keys(localStorage)
        .filter((key) => key.startsWith(OUTBOX_PREFIX))
        .map((key) => JSON.parse(localStorage.getItem(key)))
        .filter(Boolean);
      return pending.sort(
        (a, b) => a.client_ts_iso.localeCompare(b.client_ts_iso) || a.seq_no - b.seq_no,
      );
    } catch {
      return [];
    }
  }
}
