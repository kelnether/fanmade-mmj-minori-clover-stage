/**
 * CloverLiveEngine
 * 60fps HTML5 Canvas 4-Lane Rhythm & Clover Stage Engine with full micro/macro telemetry.
 */

const LANE_KEYS = ["KeyD", "KeyF", "KeyJ", "KeyK"];
const LANE_LABELS = ["D", "F", "J", "K"];
const LANE_COLORS = ["#FF9E7D", "#7ED957", "#6495ED", "#FF85B3"];

export class CloverLiveEngine {
  constructor({ canvas, audio, telemetry, onHudUpdate, onComplete }) {
    this.canvas = canvas;
    this.ctx = canvas.getContext("2d");
    this.audio = audio;
    this.telemetry = telemetry;
    this.onHudUpdate = onHudUpdate;
    this.onComplete = onComplete;

    this.running = false;
    this.rafId = null;

    this.keyDownState = [false, false, false, false];
    this.laneFlashMs = [0, 0, 0, 0];
    this.particles = [];
    this.floatingTexts = [];
    this.cutInBanner = null;

    this._boundKeyDown = (e) => this._handleKeyDown(e);
    this._boundKeyUp = (e) => this._handleKeyUp(e);
    this._boundPointerDown = (e) => this._handlePointerDown(e);
    this._boundPointerUp = e => this._handlePointerUp(e);
    this.pointerLanes = new Map();
    this._boundResize = () => this._resizeCanvas();
  }

  startRun(config) {
    this.stop();

    this.runId = config.runId;
    this.song = config.song;
    this.difficultyId = config.difficultyId;
    this.outfit = config.outfit;
    this.partner = config.partner;
    this.training = config.training;
    this.noteSpeed = config.noteSpeed || 1.0; // 0.7x .. 1.8x
    this.audioOffsetMs = config.audioOffsetMs || 0;
    this.storyCheerBonus = config.storyCheerBonus || 0;

    // Pre-compute simultaneous chord pairs for horizontal tie-bar rendering
    const notesByTime = new Map();
    for (const n of config.chart) {
      if (!notesByTime.has(n.timeMs)) notesByTime.set(n.timeMs, []);
      notesByTime.get(n.timeMs).push(n.lane);
    }

    // Build runtime state for notes
    this.notes = config.chart.map((n) => {
      const peers = notesByTime.get(n.timeMs) || [];
      return {
        ...n,
        isSimulChord: peers.length >= 2,
        chordMinLane: peers.length >= 2 ? Math.min(...peers) : n.lane,
        chordMaxLane: peers.length >= 2 ? Math.max(...peers) : n.lane,
        headJudged: false,
        tailJudged: n.type !== "hold",
        holding: false,
        missed: false,
      };
    });

    this.lastSectionBar = -1;
    this.sectionBanner = null;

    this.maxStamina = 100 + (this.outfit.maxStaminaBonus || 0);
    this.stamina = this.maxStamina;
    this.grit = this.training.startingGrit || 0; // 0..100, Partner Cheer costs 50 Grit (also charges slowly on hits!)
    this.shieldCharges = this.training.startingShield || 0;

    this.score = this.storyCheerBonus;
    this.combo = 0;
    this.maxCombo = 0;

    this.feverGauge = 0; // 0..100
    this.feverActive = false;
    this.feverEndsAtMs = 0;

    this.partnerBuffEndsAtMs = 0;
    this.partnerPerfectBonus = 0;

    this.counts = { PERFECT: 0, GREAT: 0, GOOD: 0, MISS: 0 };
    this.signedDeltas = [];
    this.laneMissCounts = [0, 0, 0, 0];
    this.unmatchedPresses = 0;
    this.skillsUsed = 0;
    this.cloversCollected = 0;

    this.nextSampleSongMs = 2000;
    this.rollingInputs2s = 0;
    this.rollingNotes2s = 0;

    this.minoriMood = "sparkle"; // "sparkle" | "fever" | "grit"
    this.particles = [];
    this.floatingTexts = [];
    this.cutInBanner = null;
    this.keyDownState = [false, false, false, false];

    this._resizeCanvas();
    window.addEventListener("keydown", this._boundKeyDown);
    window.addEventListener("keyup", this._boundKeyUp);
    this.canvas.addEventListener("pointerdown", this._boundPointerDown);
    window.addEventListener("pointerup", this._boundPointerUp);
    window.addEventListener("pointercancel", this._boundPointerUp);
    window.addEventListener("resize", this._boundResize);

    this.audio.startSong(this.song, 1800);
    this.telemetry.setAudioLatencyMs(this.audio.getBaseLatencyMs());
    this.telemetry.setRunId(this.runId);

    this.telemetry.track(
      "live_start",
      "gameplay_micro",
      {
        run_id: this.runId,
        song_id: this.song.id,
        song_bpm: this.song.bpm,
        difficulty: this.difficultyId,
        total_notes: this.notes.length,
        duration_ms: this.song.durationMs,
        outfit_id: this.outfit.id,
        partner_id: this.partner.id,
        training_id: this.training.id,
        note_speed: this.noteSpeed,
        audio_offset_ms: this.audioOffsetMs,
        story_cheer_bonus: this.storyCheerBonus,
      },
      { immediate: true }
    );

    this.running = true;
    this._loop();
  }

  abortRun() {
    if (!this.running) return;
    const songTimeMs = Math.max(0, Math.round(this.audio.getSongTimeMs()));
    const progressPct = Math.min(100, Math.round((songTimeMs / this.song.durationMs) * 1000) / 10);

    this.telemetry.track(
      "live_abort",
      "gameplay_macro",
      {
        run_id: this.runId,
        song_id: this.song.id,
        difficulty: this.difficultyId,
        abort_at_song_ms: songTimeMs,
        progress_pct: progressPct,
        score_at_abort: Math.round(this.score),
        stamina_at_abort: Math.round(this.stamina * 10) / 10,
        misses_at_abort: this.counts.MISS,
      },
      { immediate: true }
    );

    this.stop();
    this.telemetry.setRunId(null);
  }

  stop() {
    this.running = false;
    if (this.rafId) {
      cancelAnimationFrame(this.rafId);
      this.rafId = null;
    }
    this.audio.stopSong();
    window.removeEventListener("keydown", this._boundKeyDown);
    window.removeEventListener("keyup", this._boundKeyUp);
    this.canvas.removeEventListener("pointerdown", this._boundPointerDown);
    window.removeEventListener("pointerup", this._boundPointerUp);
    window.removeEventListener("pointercancel", this._boundPointerUp);
    window.removeEventListener("resize", this._boundResize);
    this.pointerLanes.clear();
  }

  _resizeCanvas() {
    const dpr = window.devicePixelRatio || 1;
    const rect = this.canvas.getBoundingClientRect();
    const w = rect.width || 900;
    const h = rect.height || 560;
    this.canvas.width = Math.floor(w * dpr);
    this.canvas.height = Math.floor(h * dpr);
    this.ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    this.trackWidth = w * (w < 680 ? 0.94 : 0.48);
    this.trackLeft = (w - this.trackWidth) / 2;
    this.viewW = w;
    this.viewH = h;
  }

  _getSongClockMs() {
    return this.audio.getSongTimeMs() - this.audioOffsetMs;
  }

  _handlePointerDown(e) {
    if (!this.running) return;
    const rect = this.canvas.getBoundingClientRect();
    const x = e.clientX - rect.left;
    const trackLeft = this.trackLeft;
    const trackWidth = this.trackWidth;
    if (x >= trackLeft && x <= trackLeft + trackWidth) {
      const lane = Math.min(3, Math.max(0, Math.floor(((x - trackLeft) / trackWidth) * 4)));
      this.keyDownState[lane] = true;
      this.pointerLanes.set(e.pointerId, lane);
      this.canvas.setPointerCapture(e.pointerId);
      this._processLanePress(lane, `PointerLane${lane}`);
    }
  }

  _handlePointerUp(e) {
    const lane = this.pointerLanes.get(e.pointerId);
    if (lane === undefined) return;
    this.pointerLanes.delete(e.pointerId);
    if (![...this.pointerLanes.values()].includes(lane)) {
      this.keyDownState[lane] = false;
      this._processLaneRelease(lane);
    }
  }

  _handleKeyDown(e) {
    if (!this.running || e.repeat || this.canvas.closest("[inert]")) return;

    if (e.code === "Space") {
      e.preventDefault();
      this.activateCheer();
      return;
    }

    const lane = LANE_KEYS.indexOf(e.code);
    if (lane !== -1) {
      e.preventDefault();
      this.keyDownState[lane] = true;
      this._processLanePress(lane, e.code);
    }
  }

  _handleKeyUp(e) {
    if (!this.running) return;
    const lane = LANE_KEYS.indexOf(e.code);
    if (lane !== -1) {
      this.keyDownState[lane] = false;
      this._processLaneRelease(lane);
    }
  }

  _processLanePress(lane, keyCode) {
    const nowMs = this._getSongClockMs();
    this.laneFlashMs[lane] = performance.now();
    this.rollingInputs2s += 1;

    // Find earliest unjudged note in this lane within hit window (150ms)
    const hitWindowMs = 150;
    let bestNote = null;
    let nearestAnyDist = Infinity;

    for (const note of this.notes) {
      if (note.lane !== lane || note.headJudged) continue;
      const dist = Math.abs(nowMs - note.timeMs);
      if (dist < nearestAnyDist) nearestAnyDist = dist;
      if (dist <= hitWindowMs) {
        bestNote = note;
        break;
      }
      if (note.timeMs - nowMs > hitWindowMs) break;
    }

    if (!bestNote) {
      // Ghost tap / unmatched input -> valuable panic/spam metric!
      if (nowMs >= 0) {
        this.unmatchedPresses += 1;
        this.telemetry.track("unmatched_keypress", "gameplay_micro", {
          lane,
          key_code: keyCode,
          song_time_ms: Math.round(nowMs * 10) / 10,
          nearest_note_dist_ms: Number.isFinite(nearestAnyDist) ? Math.round(nearestAnyDist) : null,
          current_stamina: Math.round(this.stamina * 10) / 10,
          current_combo: this.combo,
        });
      }
      return;
    }

    const signedDelta = nowMs - bestNote.timeMs; // negative = EARLY, positive = LATE
    const absDelta = Math.abs(signedDelta);

    const perfectWin = 46 + (this.training.perfectWindowBonusMs || 0);
    const greatWin = 92;

    let judgement = "GOOD";
    if (absDelta <= perfectWin) {
      judgement = "PERFECT";
    } else if (absDelta <= greatWin) {
      judgement = "GREAT";
    }

    bestNote.headJudged = true;
    if (bestNote.type === "hold") {
      bestNote.holding = true;
    }

    const eventNoteType = bestNote.type === "hold" ? "hold_head" : bestNote.type;
    this._applyJudgement({
      note: bestNote,
      noteTypeLabel: eventNoteType,
      expectedMs: bestNote.timeMs,
      actualMs: nowMs,
      signedDeltaMs: signedDelta,
      judgement,
    });
  }

  _processLaneRelease(lane) {
    const nowMs = this._getSongClockMs();
    for (const note of this.notes) {
      if (note.lane !== lane || note.type !== "hold" || !note.holding || note.tailJudged) continue;

      const tailTimeMs = note.timeMs + note.durationMs;
      const signedDelta = nowMs - tailTimeMs;
      const absDelta = Math.abs(signedDelta);

      note.holding = false;
      note.tailJudged = true;

      if (nowMs < tailTimeMs - 140) {
        // Released way too early
        this._applyJudgement({
          note,
          noteTypeLabel: "hold_tail",
          expectedMs: tailTimeMs,
          actualMs: nowMs,
          signedDeltaMs: signedDelta,
          judgement: "GOOD",
        });
      } else {
        const judgement = absDelta <= 75 ? "PERFECT" : "GREAT";
        this._applyJudgement({
          note,
          noteTypeLabel: "hold_tail",
          expectedMs: tailTimeMs,
          actualMs: nowMs,
          signedDeltaMs: signedDelta,
          judgement,
        });
      }
    }
  }

  activateCheer() {
    if (!this.running) return;
    const nowMs = this._getSongClockMs();
    if (nowMs < 0 || this.grit < 45) return;

    const gritConsumed = Math.round(this.grit * 10) / 10;
    const staminaBefore = Math.round(this.stamina * 10) / 10;

    this.grit = 0;
    this.skillsUsed += 1;
    const buff = this.partner.buff;

    this.stamina = Math.min(this.maxStamina, this.stamina + buff.staminaHeal);
    this.shieldCharges += buff.shieldCharges || 0;
    this.partnerBuffEndsAtMs = nowMs + buff.durationMs;
    this.partnerPerfectBonus = buff.perfectBonus || 0;

    this._addFever(buff.feverGain || 20, nowMs);
    this.audio.playSkillChime(this.partner.id);

    this.cutInBanner = {
      partnerName: this.partner.name,
      skillName: this.partner.skillName,
      quote: this.partner.callQuote,
      color: this.partner.color,
      expiresPerfMs: performance.now() + 2400,
    };

    this._spawnParticles(this.viewW * 0.5, this.viewH * 0.35, this.partner.color, 26);

    this.telemetry.track("skill_activated", "gameplay_micro", {
      partner_id: this.partner.id,
      skill_name: this.partner.skillName,
      song_time_ms: Math.round(nowMs),
      combo_at_cast: this.combo,
      stamina_before: staminaBefore,
      stamina_after: Math.round(this.stamina * 10) / 10,
      grit_consumed: gritConsumed,
    });
  }

  _addFever(amount, nowMs) {
    if (this.feverActive) return;
    const mult = (this.training.feverGainMult || 1.0) * (this.outfit.feverRate || 1.0);
    this.feverGauge = Math.min(100, this.feverGauge + amount * mult);
    if (this.feverGauge >= 100) {
      this.feverActive = true;
      this.feverGauge = 100;
      this.feverEndsAtMs = nowMs + 7500;
      this.minoriMood = "fever";
      this._spawnFloatingText("SUPER MORE JUMP!! ×1.5", this.viewW * 0.5, this.viewH * 0.28, "#7ED957");
      this.telemetry.track("fever_state_change", "gameplay_micro", {
        state: "activated",
        song_time_ms: Math.round(nowMs),
        current_combo: this.combo,
      });
    }
  }

  _applyJudgement({ note, noteTypeLabel, expectedMs, actualMs, signedDeltaMs, judgement }) {
    this.rollingNotes2s += 1;
    const isClover = note.type === "clover";

    let scoreDelta = 0;
    let shieldedSave = false;

    if (judgement === "MISS") {
      if (this.shieldCharges > 0) {
        // Shizuku / Composure Guard prevents combo break!
        this.shieldCharges -= 1;
        shieldedSave = true;
        this.counts.GOOD += 1;
        this.combo += 1;
        scoreDelta = 250;
        this._spawnFloatingText("CLOVER GUARD!", this._laneCenterX(note.lane), this._judgeLineY() - 34, "#6EE7D8");
      } else {
        this.counts.MISS += 1;
        this.laneMissCounts[note.lane] += 1;
        this.combo = 0;
        const drain = 7.5 * (this.training.missDrainMult || 1.0);
        this.stamina = Math.max(5, this.stamina - drain); // Minori never gives up completely!
        // Minori's signature "101st Stand" Grit surges when tripping!
        this.grit = Math.min(100, this.grit + 18 * (this.outfit.gritMultiplier || 1.0));
        this.minoriMood = "grit";
      }
      this.audio.playHitSfx("MISS", false);
    } else {
      this.counts[judgement] += 1;
      this.combo += 1;
      if (this.combo > this.maxCombo) this.maxCombo = this.combo;

      if (signedDeltaMs !== null && signedDeltaMs !== undefined) {
        this.signedDeltas.push(signedDeltaMs);
      }

      let base = judgement === "PERFECT" ? 1000 : judgement === "GREAT" ? 720 : 400;
      if (judgement === "PERFECT" && this.training.perfectScoreMult) {
        base *= this.training.perfectScoreMult;
      }
      if (judgement === "PERFECT" && actualMs < this.partnerBuffEndsAtMs) {
        base *= 1 + this.partnerPerfectBonus;
      }
      if (isClover) {
        this.cloversCollected += 1;
        base *= 1.6 + (this.outfit.cloverBonus || 0);
        this.stamina = Math.min(this.maxStamina, this.stamina + 4.5);
        this._addFever(14, actualMs || expectedMs);
      } else {
        this._addFever(judgement === "PERFECT" ? 5.2 : judgement === "GREAT" ? 3.5 : 1.5, actualMs || expectedMs);
      }

      // Steady Grit buildup even on hits so players can use Partner Cheer proactively too
      this.grit = Math.min(100, this.grit + (isClover ? 8 : 3.2));

      const comboMult = 1 + Math.min(0.5, Math.floor(this.combo / 15) * 0.05);
      const feverMult = this.feverActive ? 1.5 : 1.0;
      const outfitMult = 1 + (this.outfit.scoreBonus || 0);
      // Slight penalty if stamina is critically low (<20)
      const staminaFactor = this.stamina < 20 ? 0.75 : 1.0;

      scoreDelta = Math.round(base * comboMult * feverMult * outfitMult * staminaFactor);
      this.score += scoreDelta;
      if (!this.feverActive) this.minoriMood = "sparkle";

      this.audio.playHitSfx(judgement, isClover);

      const cx = this._laneCenterX(note.lane);
      const cy = this._judgeLineY();
      this._spawnParticles(cx, cy, isClover ? "#FFD166" : LANE_COLORS[note.lane], isClover ? 18 : 9);
    }

    if (!shieldedSave) {
      const tagColor =
        judgement === "PERFECT"
          ? "#FFE066"
          : judgement === "GREAT"
          ? "#7ED957"
          : judgement === "GOOD"
          ? "#74C0FC"
          : "#FF6B6B";
      const subLabel =
        judgement !== "MISS" && signedDeltaMs !== null && Math.abs(signedDeltaMs) > 18
          ? `${judgement} (${signedDeltaMs < 0 ? "EARLY" : "LATE"})`
          : judgement;
      this._spawnFloatingText(subLabel, this._laneCenterX(note.lane), this._judgeLineY() - 28, tagColor);
    }

    // Emit high-precision micro-telemetry event
    this.telemetry.track("note_judgement", "gameplay_micro", {
      note_id: note.id,
      lane: note.lane,
      note_type: noteTypeLabel,
      expected_ms: Math.round(expectedMs * 10) / 10,
      actual_ms: actualMs !== null ? Math.round(actualMs * 10) / 10 : null,
      signed_delta_ms: signedDeltaMs !== null ? Math.round(signedDeltaMs * 10) / 10 : null,
      abs_delta_ms: signedDeltaMs !== null ? Math.round(Math.abs(signedDeltaMs) * 10) / 10 : null,
      judgement: shieldedSave ? "GOOD_SHIELDED" : judgement,
      score_delta: scoreDelta,
      combo_after: this.combo,
      stamina_after: Math.round(this.stamina * 10) / 10,
      grit_after: Math.round(this.grit * 10) / 10,
      fever_active: this.feverActive,
    });
  }

  _updateSimulation(nowMs) {
    // Trigger musical section callout banners synced to song.arrangement or MIR sections
    if (nowMs >= 0 && this.song.arrangement) {
      const barMs = (60 / this.song.bpm) * 4000;
      const curBar = Math.floor(nowMs / barMs);
      if (curBar !== this.lastSectionBar && curBar < this.song.arrangement.length) {
        this.lastSectionBar = curBar;
        const label = this.song.arrangement[curBar]?.sectionLabel;
        if (label) {
          this.sectionBanner = {
            text: label,
            expiresPerfMs: performance.now() + 2200,
          };
        }
      }
    } else if (nowMs >= 0 && this.song.mirAnalysis?.sections) {
      const secIdx = this.song.mirAnalysis.sections.findIndex(
        (s) => nowMs >= s.startMs && nowMs < s.endMs,
      );
      if (secIdx >= 0 && secIdx !== this.lastSectionBar) {
        this.lastSectionBar = secIdx;
        const label = this.song.mirAnalysis.sections[secIdx]?.label;
        if (label) {
          this.sectionBanner = {
            text: label,
            expiresPerfMs: performance.now() + 2200,
          };
        }
      }
    }

    // Expire Fever if ended
    if (this.feverActive && nowMs >= this.feverEndsAtMs) {
      this.feverActive = false;
      this.feverGauge = 0;
      this.minoriMood = "sparkle";
      this.telemetry.track("fever_state_change", "gameplay_micro", {
        state: "ended",
        song_time_ms: Math.round(nowMs),
        current_combo: this.combo,
      });
    }

    // Check missed notes & completed hold tails
    const missAfterMs = 150;
    for (const note of this.notes) {
      if (!note.headJudged && nowMs - note.timeMs > missAfterMs) {
        note.headJudged = true;
        note.tailJudged = true;
        note.missed = true;
        this._applyJudgement({
          note,
          noteTypeLabel: note.type === "hold" ? "hold_head" : note.type,
          expectedMs: note.timeMs,
          actualMs: null,
          signedDeltaMs: null,
          judgement: "MISS",
        });
      } else if (note.type === "hold" && note.holding && !note.tailJudged) {
        // Gentle hold-ribbon sparkle feedback along the judgement line
        if (Math.random() < 0.32 && this.viewW) {
          this._spawnParticles(
            this._laneCenterX(note.lane),
            this._judgeLineY(),
            LANE_COLORS[note.lane],
            1,
          );
        }
        const tailTimeMs = note.timeMs + note.durationMs;
        if (nowMs >= tailTimeMs) {
          note.holding = false;
          note.tailJudged = true;
          this._applyJudgement({
            note,
            noteTypeLabel: "hold_tail",
            expectedMs: tailTimeMs,
            actualMs: tailTimeMs,
            signedDeltaMs: 0,
            judgement: "PERFECT",
          });
        }
      }
    }

    // Periodic 2,000ms timeseries telemetry sample
    if (nowMs >= this.nextSampleSongMs && nowMs <= this.song.durationMs) {
      const progressPct = Math.min(100, Math.round((nowMs / this.song.durationMs) * 1000) / 10);
      this.telemetry.track("live_timeseries_sample", "gameplay_macro", {
        song_time_ms: Math.round(nowMs),
        progress_pct: progressPct,
        score: Math.round(this.score),
        combo: this.combo,
        stamina: Math.round(this.stamina * 10) / 10,
        grit: Math.round(this.grit * 10) / 10,
        fever_gauge: Math.round(this.feverGauge * 10) / 10,
        rolling_inputs_2s: this.rollingInputs2s,
        rolling_notes_2s: this.rollingNotes2s,
      });
      this.rollingInputs2s = 0;
      this.rollingNotes2s = 0;
      this.nextSampleSongMs += 2000;
    }

    // Push live HUD state
    if (this.onHudUpdate) {
      const progress = Math.max(0, Math.min(1, nowMs / this.song.durationMs));
      this.onHudUpdate({
        score: Math.round(this.score),
        combo: this.combo,
        stamina: this.stamina,
        maxStamina: this.maxStamina,
        grit: this.grit,
        feverGauge: this.feverGauge,
        feverActive: this.feverActive,
        shieldCharges: this.shieldCharges,
        progress,
      });
    }

    // Check song completion
    if (nowMs >= this.song.durationMs) {
      this._finishRun();
    }
  }

  _finishRun() {
    this.stop();

    const totalJudged =
      this.counts.PERFECT + this.counts.GREAT + this.counts.GOOD + this.counts.MISS;
    const weightedHits =
      this.counts.PERFECT * 1.0 + this.counts.GREAT * 0.75 + this.counts.GOOD * 0.4;
    const accuracyPct =
      totalJudged > 0 ? Math.round((weightedHits / totalJudged) * 10000) / 100 : 100;

    let rank = "C";
    if (accuracyPct >= 93) rank = "S";
    else if (accuracyPct >= 83) rank = "A";
    else if (accuracyPct >= 70) rank = "B";

    let meanDeltaMs = 0;
    let stdDeltaMs = 0;
    let earlyCount = 0;
    let lateCount = 0;

    if (this.signedDeltas.length > 0) {
      const sum = this.signedDeltas.reduce((a, b) => a + b, 0);
      meanDeltaMs = Math.round((sum / this.signedDeltas.length) * 100) / 100;
      const variance =
        this.signedDeltas.reduce((acc, v) => acc + Math.pow(v - meanDeltaMs, 2), 0) /
        this.signedDeltas.length;
      stdDeltaMs = Math.round(Math.sqrt(variance) * 100) / 100;
      for (const d of this.signedDeltas) {
        if (d < -10) earlyCount += 1;
        else if (d > 10) lateCount += 1;
      }
    }

    const summary = {
      run_id: this.runId,
      song_id: this.song.id,
      song_title: this.song.title,
      difficulty: this.difficultyId,
      cleared: true,
      rank,
      final_score: Math.round(this.score),
      max_combo: this.maxCombo,
      accuracy_pct: accuracyPct,
      counts: {
        perfect: this.counts.PERFECT,
        great: this.counts.GREAT,
        good: this.counts.GOOD,
        miss: this.counts.MISS,
      },
      mean_delta_ms: meanDeltaMs,
      std_delta_ms: stdDeltaMs,
      early_count: earlyCount,
      late_count: lateCount,
      signed_deltas: this.signedDeltas,
      lane_miss_counts: this.laneMissCounts,
      unmatched_presses: this.unmatchedPresses,
      skills_used: this.skillsUsed,
      clovers_collected: this.cloversCollected,
      partner_id: this.partner.id,
      outfit_id: this.outfit.id,
    };

    this.telemetry.incrementLifetimeRuns();
    this.telemetry.track("live_complete", "gameplay_macro", {
      ...summary,
      signed_deltas: undefined, // Keep event payload compact; individual deltas are already in note_judgement
    }, { immediate: true });
    this.telemetry.setRunId(null);

    if (this.onComplete) {
      this.onComplete(summary);
    }
  }

  _laneCenterX(lane) {
    const trackLeft = this.trackLeft;
    const laneW = (this.trackWidth) / 4;
    return trackLeft + laneW * (lane + 0.5);
  }

  _judgeLineY() {
    return this.viewH * 0.84;
  }

  _spawnParticles(x, y, color, count = 10) {
    for (let i = 0; i < count; i += 1) {
      const angle = (Math.PI * 2 * i) / count + Math.random() * 0.4;
      const speed = 1.6 + Math.random() * 3.8;
      this.particles.push({
        x,
        y,
        vx: Math.cos(angle) * speed,
        vy: Math.sin(angle) * speed - 1.2,
        life: 1.0,
        color,
        size: 3 + Math.random() * 4,
      });
    }
  }

  _spawnFloatingText(text, x, y, color) {
    this.floatingTexts.push({
      text,
      x,
      y,
      color,
      life: 1.0,
    });
  }

  _loop() {
    if (!this.running) return;
    const nowMs = this._getSongClockMs();
    this._updateSimulation(nowMs);
    if (this.running) {
      this._render(nowMs);
      this.rafId = requestAnimationFrame(() => this._loop());
    }
  }

  _render(nowMs) {
    const ctx = this.ctx;
    const w = this.viewW;
    const h = this.viewH;

    // 1. Stage SEKAI Sky & Spotlight Backdrop
    const bgGrad = ctx.createLinearGradient(0, 0, 0, h);
    if (this.feverActive) {
      bgGrad.addColorStop(0, "#1d3b34");
      bgGrad.addColorStop(0.55, "#2b254a");
      bgGrad.addColorStop(1, "#15192b");
    } else {
      bgGrad.addColorStop(0, "#1b243b");
      bgGrad.addColorStop(0.6, "#232d4b");
      bgGrad.addColorStop(1, "#131829");
    }
    ctx.fillStyle = bgGrad;
    ctx.fillRect(0, 0, w, h);

    // Sweeping idol stage spotlights synced to BPM
    const beatPhase = ((Math.max(0, nowMs) / 1000) * (this.song.bpm / 60)) % 4;
    this._drawStageLights(ctx, w, h, beatPhase);

    // Waving audience penlights on left & right wings
    this._drawPenlightCrowd(ctx, w, h, beatPhase);

    // Minori & Partner Stage Portrait Badges on wings
    if (w >= 680) this._drawSideIdolCards(ctx, w, h, beatPhase);

    // 2. 4-Lane Clover Runway
    const trackLeft = this.trackLeft;
    const trackWidth = this.trackWidth;
    const laneW = trackWidth / 4;
    const judgeY = this._judgeLineY();

    ctx.fillStyle = "rgba(14, 19, 34, 0.86)";
    ctx.fillRect(trackLeft, 0, trackWidth, h);

    // Borders & Lane dividers
    ctx.strokeStyle = this.feverActive ? "#7ED957" : "rgba(255, 255, 255, 0.22)";
    ctx.lineWidth = 2;
    ctx.strokeRect(trackLeft, 0, trackWidth, h);

    for (let l = 0; l < 4; l += 1) {
      const lx = trackLeft + l * laneW;
      if (l > 0) {
        ctx.strokeStyle = "rgba(255, 255, 255, 0.1)";
        ctx.lineWidth = 1;
        ctx.beginPath();
        ctx.moveTo(lx, 0);
        ctx.lineTo(lx, h);
        ctx.stroke();
      }

      // Active key press beam
      const flashAge = performance.now() - this.laneFlashMs[l];
      if (this.keyDownState[l] || flashAge < 110) {
        const alpha = this.keyDownState[l] ? 0.22 : Math.max(0, (110 - flashAge) / 500);
        const beamGrad = ctx.createLinearGradient(0, judgeY - 220, 0, judgeY + 30);
        beamGrad.addColorStop(0, "rgba(255,255,255,0)");
        beamGrad.addColorStop(1, this._hexWithAlpha(LANE_COLORS[l], alpha));
        ctx.fillStyle = beamGrad;
        ctx.fillRect(lx + 1, judgeY - 220, laneW - 2, 250);
      }
    }

    // Judgement Line + Key Caps
    ctx.strokeStyle = "#FFE066";
    ctx.lineWidth = 4;
    ctx.beginPath();
    ctx.moveTo(trackLeft, judgeY);
    ctx.lineTo(trackLeft + trackWidth, judgeY);
    ctx.stroke();

    for (let l = 0; l < 4; l += 1) {
      const cx = this._laneCenterX(l);
      ctx.fillStyle = this.keyDownState[l] ? LANE_COLORS[l] : "rgba(255,255,255,0.12)";
      ctx.beginPath();
      ctx.roundRect(cx - 24, judgeY + 14, 48, 34, 8);
      ctx.fill();

      ctx.fillStyle = this.keyDownState[l] ? "#131829" : "#F8F9FA";
      ctx.font = "700 15px system-ui, -apple-system, sans-serif";
      ctx.textAlign = "center";
      ctx.fillText(LANE_LABELS[l], cx, judgeY + 36);
    }

    // 3. Draw Scrolling 4/4 Measure & Beat Grid Lines + Falling Notes
    const visibleAheadMs = 1550 / this.noteSpeed;
    const pxPerMs = judgeY / visibleAheadMs;
    const mirBeats = this.song.mirAnalysis?.beatTimesMs;

    if (mirBeats && mirBeats.length > 0) {
      for (let i = 0; i < mirBeats.length; i += 1) {
        const beat = mirBeats[i];
        if (beat.timeMs < nowMs - 120) continue;
        if (beat.timeMs > nowMs + visibleAheadMs) break;
        const by = judgeY - (beat.timeMs - nowMs) * pxPerMs;
        if (by < 0 || by > judgeY + 4) continue;
        ctx.strokeStyle = beat.isDownbeat ? "rgba(255, 255, 255, 0.24)" : "rgba(255, 255, 255, 0.07)";
        ctx.lineWidth = beat.isDownbeat ? 1.6 : 1;
        ctx.beginPath();
        ctx.moveTo(trackLeft + 2, by);
        ctx.lineTo(trackLeft + trackWidth - 2, by);
        ctx.stroke();
      }
    } else {
      const msPerBeat = (60 / this.song.bpm) * 1000;
      const firstBeatIdx = Math.max(0, Math.floor((nowMs - 120) / msPerBeat));
      const lastBeatIdx = Math.ceil((nowMs + visibleAheadMs) / msPerBeat);
      for (let b = firstBeatIdx; b <= lastBeatIdx; b += 1) {
        const beatMs = b * msPerBeat;
        if (beatMs > this.song.durationMs - 600) break;
        const by = judgeY - (beatMs - nowMs) * pxPerMs;
        if (by < 0 || by > judgeY + 4) continue;
        const isBarLine = b % 4 === 0;
        ctx.strokeStyle = isBarLine ? "rgba(255, 255, 255, 0.24)" : "rgba(255, 255, 255, 0.07)";
        ctx.lineWidth = isBarLine ? 1.6 : 1;
        ctx.beginPath();
        ctx.moveTo(trackLeft + 2, by);
        ctx.lineTo(trackLeft + trackWidth - 2, by);
        ctx.stroke();
      }
    }

    // Simultaneous Chord Horizontal Tie-Bars (drawn right behind note heads)
    const drawnChordTimes = new Set();
    for (const note of this.notes) {
      if (!note.isSimulChord || note.missed || note.headJudged) continue;
      if (drawnChordTimes.has(note.timeMs)) continue;
      const headDeltaMs = note.timeMs - nowMs;
      if (headDeltaMs > visibleAheadMs + 100) break;
      if (headDeltaMs < -150) continue;
      drawnChordTimes.add(note.timeMs);

      const y = judgeY - headDeltaMs * pxPerMs;
      const x1 = this._laneCenterX(note.chordMinLane);
      const x2 = this._laneCenterX(note.chordMaxLane);
      ctx.strokeStyle = "rgba(255, 224, 102, 0.88)";
      ctx.lineWidth = 5;
      ctx.beginPath();
      ctx.moveTo(x1, y);
      ctx.lineTo(x2, y);
      ctx.stroke();
    }

    for (const note of this.notes) {
      if (note.missed) continue;
      if (note.type !== "hold" && note.headJudged) continue;
      if (note.type === "hold" && note.tailJudged) continue;

      const headDeltaMs = note.timeMs - nowMs;
      const tailDeltaMs = note.timeMs + note.durationMs - nowMs;

      if (headDeltaMs > visibleAheadMs + 100) break;
      if (tailDeltaMs < -180) continue;

      const cx = this._laneCenterX(note.lane);
      const headY = note.holding ? judgeY : judgeY - headDeltaMs * pxPerMs;

      // Hold ribbon body
      if (note.type === "hold") {
        const tailY = judgeY - tailDeltaMs * pxPerMs;
        const ribbonTop = Math.min(headY, tailY);
        const ribbonH = Math.max(6, Math.abs(headY - tailY));
        ctx.fillStyle = this._hexWithAlpha(LANE_COLORS[note.lane], note.holding ? 0.76 : 0.48);
        ctx.beginPath();
        ctx.roundRect(cx - laneW * 0.28, ribbonTop, laneW * 0.56, ribbonH, 8);
        ctx.fill();

        // Center stripe inside hold ribbon
        ctx.fillStyle = "rgba(255, 255, 255, 0.35)";
        ctx.fillRect(cx - 2, ribbonTop + 4, 4, Math.max(2, ribbonH - 8));

        // Tail cap
        ctx.fillStyle = "#FFFFFF";
        ctx.fillRect(cx - laneW * 0.3, tailY - 4, laneW * 0.6, 8);
      }

      // Note head
      if (note.type === "clover") {
        this._drawCloverNote(ctx, cx, headY, 18, nowMs);
      } else {
        ctx.fillStyle = LANE_COLORS[note.lane];
        ctx.beginPath();
        ctx.roundRect(cx - laneW * 0.38, headY - 10, laneW * 0.76, 20, 9);
        ctx.fill();
        ctx.strokeStyle = note.isSimulChord ? "#FFE066" : "#FFFFFF";
        ctx.lineWidth = note.isSimulChord ? 2.6 : 2;
        ctx.stroke();

        // Crisp center highlight on 16th off-beat syncopation notes
        if (note.offbeat) {
          ctx.fillStyle = "rgba(255, 255, 255, 0.85)";
          ctx.beginPath();
          ctx.roundRect(cx - laneW * 0.16, headY - 3, laneW * 0.32, 6, 3);
          ctx.fill();
        }
      }
    }

    // Center-Runway Partner Cheer Ready Indicator (right in player's peripheral vision!)
    if (nowMs >= 0 && this.grit >= 45) {
      const pulse = 0.75 + 0.25 * Math.sin(performance.now() * 0.01);
      ctx.save();
      ctx.fillStyle = this._hexWithAlpha("#FFE066", 0.18 * pulse);
      ctx.strokeStyle = this._hexWithAlpha("#FFE066", 0.85 * pulse);
      ctx.lineWidth = 1.8;
      ctx.beginPath();
      ctx.roundRect(w * 0.5 - 118, judgeY - 66, 236, 24, 12);
      ctx.fill();
      ctx.stroke();
      ctx.fillStyle = "#FFE066";
      ctx.font = "800 11px system-ui, -apple-system, sans-serif";
      ctx.textAlign = "center";
      ctx.fillText("★ [SPACE] PARTNER CHEER READY! ★", w * 0.5, judgeY - 50);
      ctx.restore();
    }

    // Musical Section Transition Callout Pill
    if (
      this.sectionBanner &&
      performance.now() < this.sectionBanner.expiresPerfMs &&
      (!this.cutInBanner || performance.now() >= this.cutInBanner.expiresPerfMs)
    ) {
      const remain = this.sectionBanner.expiresPerfMs - performance.now();
      const alpha = Math.min(1, remain / 400);
      ctx.save();
      ctx.fillStyle = `rgba(25, 34, 58, ${0.84 * alpha})`;
      ctx.strokeStyle = this._hexWithAlpha("#7ED957", 0.85 * alpha);
      ctx.lineWidth = 1.8;
      ctx.beginPath();
      ctx.roundRect(w * 0.5 - 135, 18, 270, 32, 16);
      ctx.fill();
      ctx.stroke();
      ctx.fillStyle = `rgba(255, 255, 255, ${alpha})`;
      ctx.font = "800 12px system-ui, -apple-system, sans-serif";
      ctx.textAlign = "center";
      ctx.fillText(this.sectionBanner.text, w * 0.5, 39);
      ctx.restore();
    }

    // 4. Count-In Overlay before 0ms
    if (nowMs < 0) {
      const secLeft = Math.ceil(Math.abs(nowMs) / (60000 / this.song.bpm));
      ctx.fillStyle = "rgba(255, 255, 255, 0.92)";
      ctx.font = "800 34px system-ui, -apple-system, sans-serif";
      ctx.textAlign = "center";
      ctx.fillText(`MORE! MORE! READY... ${secLeft}`, w * 0.5, h * 0.42);
    }

    // 5. Combo Watermark in Center Track
    if (this.combo >= 3) {
      ctx.fillStyle = "rgba(255, 255, 255, 0.14)";
      ctx.font = "900 54px system-ui, -apple-system, sans-serif";
      ctx.textAlign = "center";
      ctx.fillText(`${this.combo}`, w * 0.5, h * 0.46);
      ctx.font = "700 13px system-ui, -apple-system, sans-serif";
      ctx.fillText("HOPE COMBO", w * 0.5, h * 0.5);
    }

    // 6. Particles & Floating Judgements
    this._renderEffects(ctx);

    // 7. Partner Cheer Cut-In Banner
    if (this.cutInBanner && performance.now() < this.cutInBanner.expiresPerfMs) {
      ctx.save();
      ctx.fillStyle = "rgba(19, 24, 41, 0.9)";
      ctx.strokeStyle = this.cutInBanner.color;
      ctx.lineWidth = 3;
      ctx.beginPath();
      ctx.roundRect(w * 0.22, 20, w * 0.56, 66, 14);
      ctx.fill();
      ctx.stroke();

      ctx.fillStyle = this.cutInBanner.color;
      ctx.font = "800 14px system-ui, sans-serif";
      ctx.textAlign = "center";
      ctx.fillText(
        `★ ${this.cutInBanner.partnerName.toUpperCase()} — ${this.cutInBanner.skillName} ★`,
        w * 0.5,
        43
      );
      ctx.fillStyle = "#FFFFFF";
      ctx.font = "600 13px system-ui, sans-serif";
      ctx.fillText(`"${this.cutInBanner.quote}"`, w * 0.5, 66);
      ctx.restore();
    }
  }

  _drawStageLights(ctx, w, h, beatPhase) {
    const swing = Math.sin(beatPhase * Math.PI * 0.5) * 80;
    const colors = ["#FF9E7D", "#7ED957", this.partner.color];
    colors.forEach((col, i) => {
      const originX = w * (0.2 + i * 0.3);
      ctx.save();
      ctx.beginPath();
      ctx.moveTo(originX, 0);
      ctx.lineTo(originX - 130 + swing * (i % 2 === 0 ? 1 : -1), h);
      ctx.lineTo(originX + 130 + swing * (i % 2 === 0 ? 1 : -1), h);
      ctx.closePath();
      ctx.fillStyle = this._hexWithAlpha(col, this.feverActive ? 0.14 : 0.07);
      ctx.fill();
      ctx.restore();
    });
  }

  _drawPenlightCrowd(ctx, w, h, beatPhase) {
    const penColors = ["#FF9E7D", "#7ED957", this.partner.color, "#FFE066"];
    const waveAngle = Math.sin(beatPhase * Math.PI) * 0.38;

    for (let side = 0; side < 2; side += 1) {
      const baseX = side === 0 ? w * 0.04 : w * 0.78;
      for (let i = 0; i < 9; i += 1) {
        const px = baseX + (i % 3) * (w * 0.065) + 18;
        const py = h * 0.62 + Math.floor(i / 3) * 58;
        const col = penColors[(i + side) % penColors.length];

        ctx.save();
        ctx.translate(px, py);
        ctx.rotate(waveAngle + (i % 2) * 0.12);
        ctx.strokeStyle = col;
        ctx.lineWidth = 5;
        ctx.lineCap = "round";
        ctx.beginPath();
        ctx.moveTo(0, 0);
        ctx.lineTo(0, -24);
        ctx.stroke();
        ctx.restore();
      }
    }
  }

  _drawSideIdolCards(ctx, w, h, beatPhase) {
    const bounce = Math.abs(Math.sin(beatPhase * Math.PI)) * 6;

    // Left Wing: Minori Hanasato Lead Stage Card
    const lx = w * 0.13;
    const ly = h * 0.28 - bounce;
    ctx.save();
    ctx.fillStyle = "rgba(255, 158, 125, 0.18)";
    ctx.strokeStyle = "#FF9E7D";
    ctx.lineWidth = 2.5;
    ctx.beginPath();
    ctx.roundRect(lx - 76, ly - 58, 152, 118, 16);
    ctx.fill();
    ctx.stroke();

    this._drawCloverNote(ctx, lx, ly - 20, 15, beatPhase * 400);
    ctx.fillStyle = "#FFFFFF";
    ctx.font = "800 14px system-ui, sans-serif";
    ctx.textAlign = "center";
    ctx.fillText("MINORI", lx, ly + 15);
    ctx.fillStyle = "#FFD8C9";
    ctx.font = "600 11px system-ui, sans-serif";
    const moodText =
      this.minoriMood === "fever"
        ? "SUPER MORE JUMP!!"
        : this.minoriMood === "grit"
        ? "101st Stand! Keep Going!"
        : "Delivering Tomorrow's Hope!";
    ctx.fillText(moodText, lx, ly + 36);
    ctx.restore();

    // Right Wing: Partner Cheer Status
    const rx = w * 0.87;
    const ry = h * 0.28 - bounce * 0.7;
    const skillReady = this.grit >= 45;
    ctx.save();
    ctx.fillStyle = skillReady ? this._hexWithAlpha(this.partner.color, 0.28) : "rgba(255,255,255,0.08)";
    ctx.strokeStyle = skillReady ? "#FFE066" : this.partner.color;
    ctx.lineWidth = skillReady ? 3 : 2;
    ctx.beginPath();
    ctx.roundRect(rx - 76, ry - 58, 152, 118, 16);
    ctx.fill();
    ctx.stroke();

    ctx.fillStyle = this.partner.color;
    ctx.font = "800 13px system-ui, sans-serif";
    ctx.textAlign = "center";
    ctx.fillText(this.partner.name.split(" ")[0].toUpperCase(), rx, ry - 22);
    ctx.fillStyle = "#FFFFFF";
    ctx.font = "700 12px system-ui, sans-serif";
    ctx.fillText(skillReady ? "PRESS [SPACE]!" : `Grit ${Math.floor(this.grit)} / 45`, rx, ry + 6);
    ctx.fillStyle = "rgba(255,255,255,0.75)";
    ctx.font = "500 11px system-ui, sans-serif";
    ctx.fillText("Partner Cheer Call", rx, ry + 30);
    ctx.restore();
  }

  _drawCloverNote(ctx, x, y, radius, timeSeed) {
    ctx.save();
    ctx.translate(x, y);
    ctx.rotate((timeSeed * 0.0025) % (Math.PI * 2));
    for (let i = 0; i < 4; i += 1) {
      ctx.rotate(Math.PI / 2);
      ctx.fillStyle = i % 2 === 0 ? "#7ED957" : "#A3F77B";
      ctx.beginPath();
      ctx.arc(0, -radius * 0.52, radius * 0.48, 0, Math.PI * 2);
      ctx.fill();
    }
    ctx.fillStyle = "#FFE066";
    ctx.beginPath();
    ctx.arc(0, 0, radius * 0.28, 0, Math.PI * 2);
    ctx.fill();
    ctx.restore();
  }

  _renderEffects(ctx) {
    for (let i = this.particles.length - 1; i >= 0; i -= 1) {
      const p = this.particles[i];
      p.x += p.vx;
      p.y += p.vy;
      p.vy += 0.08;
      p.life -= 0.035;
      if (p.life <= 0) {
        this.particles.splice(i, 1);
        continue;
      }
      ctx.fillStyle = this._hexWithAlpha(p.color, p.life);
      ctx.beginPath();
      ctx.arc(p.x, p.y, p.size * p.life, 0, Math.PI * 2);
      ctx.fill();
    }

    for (let i = this.floatingTexts.length - 1; i >= 0; i -= 1) {
      const ft = this.floatingTexts[i];
      ft.y -= 0.9;
      ft.life -= 0.03;
      if (ft.life <= 0) {
        this.floatingTexts.splice(i, 1);
        continue;
      }
      ctx.fillStyle = this._hexWithAlpha(ft.color, ft.life);
      ctx.font = "800 13px system-ui, -apple-system, sans-serif";
      ctx.textAlign = "center";
      ctx.fillText(ft.text, ft.x, ft.y);
    }
  }

  _hexWithAlpha(hex, alpha) {
    const clean = hex.replace("#", "");
    const num = parseInt(clean, 16);
    const r = (num >> 16) & 255;
    const g = (num >> 8) & 255;
    const b = num & 255;
    return `rgba(${r}, ${g}, ${b}, ${Math.max(0, Math.min(1, alpha))})`;
  }
}
