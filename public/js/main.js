/**
 * Main Application Controller
 * Coordinates UI state, Idol Prep story vignettes, Stage Live execution,
 * and the Live Telemetry Inspector Drawer.
 */

import { IdolSynthAudio } from "./audio.js";
import {
  createCustomSongFromAudioBuffer,
  exportCustomChartBundle,
} from "./autoCharter.js";
import {
  DIFFICULTIES,
  MINORI_OUTFITS,
  MMJ_CHARACTERS,
  ROOFTOP_TRAININGS,
  SONGS,
  STORY_VIGNETTES,
  buildChart,
  getChartStats,
} from "./gameData.js";
import { CloverLiveEngine } from "./liveEngine.js";
import { TelemetryCollector } from "./telemetry.js";

const telemetry = new TelemetryCollector();
const audio = new IdolSynthAudio();

const state = {
  vignetteIndex: 0,
  vignetteShownPerfMs: performance.now(),
  chosenDialogueBonus: 0,
  selectedSongId: SONGS[0].id,
  selectedDifficulty: "spotlight",
  selectedOutfitId: MINORI_OUTFITS[0].id,
  selectedPartnerId: "haruka",
  selectedTrainingId: ROOFTOP_TRAININGS[0].id,
  noteSpeed: 1.0,
  drawerOpen: false,
  audioOffsetMs: Math.max(-150, Math.min(150, Number(localStorage.getItem("clover-offset")) || 0)),
};

// Screen switcher
const screens = {
  title: document.getElementById("screen-title"),
  story_prep: document.getElementById("screen-prep"),
  live_stage: document.getElementById("screen-live"),
  results: document.getElementById("screen-results"),
};

function updatePreviewButtonLabel() {
  const btn = document.getElementById("previewTrackBtn");
  if (!btn) return;
  const active = audio.isPreviewing(state.selectedSongId);
  btn.textContent = active ? "■ Stop preview" : "♪ Preview chorus";
}

function switchScreen(screenKey) {
  audio.stopPreview();
  updatePreviewButtonLabel();
  Object.entries(screens).forEach(([k, el]) => {
    el.classList.toggle("active", k === screenKey);
  });
  window.scrollTo(0, 0);
  telemetry.setScreen(screenKey);
  const target = screens[screenKey];
  target.tabIndex = -1;
  target.focus({ preventScroll: true });
}

// Live Engine Setup
const liveEngine = new CloverLiveEngine({
  canvas: document.getElementById("stageCanvas"),
  audio,
  telemetry,
  onHudUpdate: (hud) => {
    document.getElementById("hudScore").textContent = hud.score.toLocaleString();
    document.getElementById("hudProgressFill").style.width = `${(hud.progress * 100).toFixed(1)}%`;
    document.getElementById("hudStaminaFill").style.width = `${Math.max(
      0,
      (hud.stamina / hud.maxStamina) * 100,
    ).toFixed(1)}%`;
    document.getElementById("hudGritFill").style.width = `${Math.min(100, hud.grit).toFixed(1)}%`;
    document.getElementById("hudFeverFill").style.width = `${Math.min(100, hud.feverGauge).toFixed(1)}%`;
    document.getElementById("hudFeverLabel").textContent = hud.feverActive
      ? "SUPER MORE JUMP! (1.5x)"
      : "Fever Gauge";

    const cheer = document.getElementById("cheerBtn");
    cheer.disabled = hud.grit < 45;
    cheer.textContent = cheer.disabled ? "Cheer · 45 grit" : "Partner cheer ready!";
    const shieldBadge = document.getElementById("hudShieldBadge");
    if (hud.shieldCharges > 0) {
      shieldBadge.classList.remove("hidden");
      shieldBadge.textContent = `🛡️ ×${hud.shieldCharges}`;
    } else {
      shieldBadge.classList.add("hidden");
    }
  },
  onComplete: (summary) => {
    renderResultsScreen(summary);
    switchScreen("results");
    if (state.drawerOpen) void refreshServerInspector();
  },
});

// Story Vignette Renderer
function renderVignette() {
  const vig = STORY_VIGNETTES[state.vignetteIndex % STORY_VIGNETTES.length];
  state.vignetteShownPerfMs = performance.now();
  state.chosenDialogueBonus = 0;

  const partner = MMJ_CHARACTERS[vig.partnerId];
  document.getElementById("vignetteLocation").textContent = vig.location;
  document.getElementById("vignetteSpeaker").textContent = vig.speaker;
  document.getElementById("vignettePartnerLabel").textContent = partner ? partner.name : "MMJ";
  document.getElementById("vignetteLine").textContent = `"${vig.line}"`;

  const replyBox = document.getElementById("vignetteReplyBox");
  replyBox.classList.add("hidden");

  const stack = document.getElementById("vignetteChoices");
  stack.innerHTML = "";

  vig.choices.forEach((choice, idx) => {
    const btn = document.createElement("button");
    btn.type = "button";
    btn.className = "choice-btn";
    btn.textContent = choice.label;
    btn.addEventListener("click", () => {
      audio.playUiClick("confirm");
      const readingMs = Math.round(performance.now() - state.vignetteShownPerfMs);
      state.chosenDialogueBonus = choice.cheerBonus;

      Array.from(stack.children).forEach((c) => c.classList.remove("selected"));
      btn.classList.add("selected");

      document.getElementById("vignetteReplyText").textContent = `Minori: "${choice.minoriReply}"`;
      document.getElementById("vignetteBonusTag").textContent =
        `🍀 +${choice.cheerBonus} Starting Hope Score Bonus!`;
      replyBox.classList.remove("hidden");

      telemetry.track("dialogue_choice", "idol_prep", {
        vignette_id: vig.id,
        partner_id: vig.partnerId,
        choice_index: idx,
        choice_tag: choice.tag,
        reading_time_ms: readingMs,
        cheer_bonus: choice.cheerBonus,
      });
    });
    stack.appendChild(btn);
  });
}

// Loadout Selectors
function renderLoadoutOptions() {
  const previousFocus = document.activeElement;
  const focusGroup = previousFocus?.parentElement;
  const focusIndex = focusGroup ? Array.from(focusGroup.children).indexOf(previousFocus) : -1;
  document.getElementById("selectedOutfit").textContent = MINORI_OUTFITS.find(
    (o) => o.id === state.selectedOutfitId,
  ).name;
  document.getElementById("selectedPartner").textContent = MMJ_CHARACTERS[state.selectedPartnerId].name;
  document.getElementById("selectedTraining").textContent = ROOFTOP_TRAININGS.find(
    (t) => t.id === state.selectedTrainingId,
  ).tag;
  // 1. Songs
  const songWrap = document.getElementById("songSelector");
  songWrap.innerHTML = "";
  SONGS.forEach((song) => {
    const btn = document.createElement("button");
    btn.type = "button";
    btn.className = `option-card ${song.id === state.selectedSongId ? "active" : ""}`;
    btn.innerHTML = `<strong>${song.title}</strong><small>${song.bpm} BPM • ${song.subtitle}</small>`;
    btn.addEventListener("click", () => {
      const changed = state.selectedSongId !== song.id;
      if (changed && audio.isPreviewing(state.selectedSongId)) {
        audio.stopPreview();
      }
      audio.playUiClick();
      state.selectedSongId = song.id;
      renderLoadoutOptions();
      updatePreviewButtonLabel();
    });
    songWrap.appendChild(btn);
  });

  const activeSong = SONGS.find((s) => s.id === state.selectedSongId) || SONGS[0];
  const chartStats = getChartStats(activeSong, state.selectedDifficulty);
  const statsEl = document.getElementById("chartStatsSummary");
  if (statsEl) {
    const totalSec = Math.round(activeSong.durationMs / 1000);
    const durStr = `${Math.floor(totalSec / 60)}:${String(totalSec % 60).padStart(2, "0")}`;
    const srcTag = activeSong.isCustomAudio ? "MIR Auto-Chart" : "Studio Chart";
    statsEl.textContent = `${srcTag}: ${chartStats.totalNotes} notes (${chartStats.nps} NPS) · ${chartStats.holds} holds · ${chartStats.chords} jump chords · 🍀 ${chartStats.clovers} clovers · ${durStr}`;
  }

  renderMirStudioPanel(activeSong);

  // 2. Difficulties
  const diffWrap = document.getElementById("difficultySelector");
  diffWrap.innerHTML = "";
  Object.values(DIFFICULTIES).forEach((d) => {
    const btn = document.createElement("button");
    btn.type = "button";
    btn.className = `pill-btn ${d.id === state.selectedDifficulty ? "active" : ""}`;
    btn.textContent = d.label;
    btn.title = d.desc;
    btn.addEventListener("click", () => {
      audio.playUiClick();
      state.selectedDifficulty = d.id;
      renderLoadoutOptions();
    });
    diffWrap.appendChild(btn);
  });

  // 3. Outfits
  const outfitWrap = document.getElementById("outfitSelector");
  outfitWrap.innerHTML = "";
  MINORI_OUTFITS.forEach((o) => {
    const btn = document.createElement("button");
    btn.type = "button";
    btn.className = `option-card ${o.id === state.selectedOutfitId ? "active" : ""}`;
    btn.innerHTML = `<strong>${o.name}</strong><small>${o.desc}</small>`;
    btn.addEventListener("click", () => {
      audio.playUiClick();
      state.selectedOutfitId = o.id;
      renderLoadoutOptions();
    });
    outfitWrap.appendChild(btn);
  });

  // 4. Partners
  const partnerWrap = document.getElementById("partnerSelector");
  partnerWrap.innerHTML = "";
  ["haruka", "airi", "shizuku"].forEach((pid) => {
    const p = MMJ_CHARACTERS[pid];
    const btn = document.createElement("button");
    btn.type = "button";
    btn.className = `option-card ${p.id === state.selectedPartnerId ? "active" : ""}`;
    btn.innerHTML = `<strong>${p.name}</strong><small>${p.skillName}: ${p.skillDesc}</small>`;
    btn.addEventListener("click", () => {
      audio.playUiClick();
      state.selectedPartnerId = p.id;
      renderLoadoutOptions();
    });
    partnerWrap.appendChild(btn);
  });

  // 5. Rooftop Trainings
  const trainWrap = document.getElementById("trainingSelector");
  trainWrap.innerHTML = "";
  ROOFTOP_TRAININGS.forEach((tr) => {
    const btn = document.createElement("button");
    btn.type = "button";
    btn.className = `option-card ${tr.id === state.selectedTrainingId ? "active" : ""}`;
    btn.innerHTML = `<strong>${tr.title}</strong><small>[${tr.tag}] ${tr.desc}</small>`;
    btn.addEventListener("click", () => {
      audio.playUiClick();
      state.selectedTrainingId = tr.id;
      telemetry.track("training_selected", "idol_prep", {
        training_id: tr.id,
        mentor_character: tr.mentor,
        buff_type: tr.tag,
      });
      renderLoadoutOptions();
    });
    trainWrap.appendChild(btn);
  });
  document
    .querySelectorAll(".option-card,.pill-btn")
    .forEach((button) =>
      button.setAttribute("aria-pressed", String(button.classList.contains("active"))),
    );
  if (focusIndex >= 0 && previousFocus?.matches(".option-card,.pill-btn"))
    focusGroup.children[focusIndex]?.focus({ preventScroll: true });
}

// Launch Stage Live
function startStageLive() {
  audio.ensureContext();
  audio.playUiClick("confirm");

  const song = SONGS.find((s) => s.id === state.selectedSongId) || SONGS[0];
  const outfit = MINORI_OUTFITS.find((o) => o.id === state.selectedOutfitId) || MINORI_OUTFITS[0];
  const partner = MMJ_CHARACTERS[state.selectedPartnerId] || MMJ_CHARACTERS.haruka;
  const training =
    ROOFTOP_TRAININGS.find((t) => t.id === state.selectedTrainingId) || ROOFTOP_TRAININGS[0];

  const chart = buildChart(song, state.selectedDifficulty);
  const runId = `run_${crypto.randomUUID()}`;

  telemetry.track("loadout_configured", "idol_prep", {
    song_id: song.id,
    song_bpm: song.bpm,
    difficulty: state.selectedDifficulty,
    outfit_id: outfit.id,
    partner_id: partner.id,
    training_id: training.id,
    note_speed: state.noteSpeed,
    audio_offset_ms: state.audioOffsetMs,
    story_cheer_bonus: state.chosenDialogueBonus,
    is_custom_audio: Boolean(song.isCustomAudio),
    beat_confidence: song.mirAnalysis?.beatConfidence ?? null,
  });

  document.getElementById("hudSongTitle").textContent =
    `${song.title} (${state.selectedDifficulty.toUpperCase()})`;
  switchScreen("live_stage");

  // Allow DOM layout before sizing canvas
  requestAnimationFrame(() => {
    liveEngine.startRun({
      runId,
      song,
      chart,
      difficultyId: state.selectedDifficulty,
      outfit,
      partner,
      training,
      noteSpeed: state.noteSpeed,
      audioOffsetMs: state.audioOffsetMs,
      storyCheerBonus: state.chosenDialogueBonus,
    });
  });
}

// Results Renderer + Timing Histogram
function renderResultsScreen(summary) {
  document.getElementById("resRankBadge").textContent = summary.rank;
  document.getElementById("resSongTitle").textContent =
    `${summary.song_title} • ${summary.difficulty.toUpperCase()}`;

  const comments = {
    S: 'Minori: "WE DID IT!! Every single penlight in Stage SEKAI was shining back at us—Motto Motto!!"',
    A: 'Minori: "Ehehe, did you see that chorus jump?! Haruka-chan gave me a huge thumbs-up backstage!"',
    B: 'Minori: "Phew, I wobbled once or twice, but our smiles reached the back row! Let\'s aim even higher!"',
    C: 'Minori: "100 stumbles mean 101 jumps! Let\'s catch our breath with Samo-chan and try one more encore!"',
  };
  document.getElementById("resMinoriComment").textContent = comments[summary.rank] || comments.B;

  document.getElementById("resScore").textContent = summary.final_score.toLocaleString();
  document.getElementById("resMaxCombo").textContent = summary.max_combo;
  document.getElementById("resAccuracy").textContent = `${summary.accuracy_pct.toFixed(1)}%`;
  document.getElementById("resClovers").textContent = `🍀 ${summary.clovers_collected}`;

  document.getElementById("resPerfect").textContent = summary.counts.perfect;
  document.getElementById("resGreat").textContent = summary.counts.great;
  document.getElementById("resGood").textContent = summary.counts.good;
  document.getElementById("resMiss").textContent = summary.counts.miss;

  const signPrefix = summary.mean_delta_ms > 0 ? "+" : "";
  document.getElementById("resTimingSummary").textContent =
    `Mean: ${signPrefix}${summary.mean_delta_ms} ms • Std: ${summary.std_delta_ms} ms (Early: ${summary.early_count} / Late: ${summary.late_count})`;

  // 13-bin histogram across [-130ms, +130ms]
  const bins = new Array(13).fill(0);
  for (const d of summary.signed_deltas || []) {
    const idx = Math.min(12, Math.max(0, Math.floor((d + 130) / 20)));
    bins[idx] += 1;
  }
  const maxBin = Math.max(1, ...bins);
  const histEl = document.getElementById("timingHistogram");
  histEl.innerHTML = "";
  bins.forEach((count, i) => {
    const bar = document.createElement("div");
    bar.className = `hist-bar ${i === 6 ? "center" : ""}`;
    bar.style.height = `${Math.max(4, Math.round((count / maxBin) * 60))}px`;
    bar.title = `Bin ${-130 + i * 20}ms .. ${-110 + i * 20}ms: ${count} hits`;
    histEl.appendChild(bar);
  });
}

// Telemetry Inspector Drawer
async function refreshServerInspector() {
  try {
    const data = await telemetry.fetchServerStatus();
    if (!data.ok) return;

    document.getElementById("inspDbEvents").textContent = (
      data.counts.total_events || 0
    ).toLocaleString();
    document.getElementById("inspDbJudgements").textContent = (
      data.counts.total_judgements || 0
    ).toLocaleString();
    document.getElementById("inspDbRuns").textContent = `${data.counts.completed_runs || 0} / ${
      data.counts.total_runs || 0
    }`;

    const kbJsonl = ((data.storage.jsonl_bytes || 0) / 1024).toFixed(1);
    const kbDb = ((data.storage.sqlite_bytes || 0) / 1024).toFixed(1);
    document.getElementById("inspStoragePaths").textContent =
      `JSONL (${kbJsonl} KB): ${data.storage.raw_dir}\nSQLite (${kbDb} KB): ${data.storage.sqlite_path}`;

    const chipsWrap = document.getElementById("inspEventChips");
    chipsWrap.innerHTML = "";
    (data.by_event_name || []).forEach((item) => {
      const span = document.createElement("span");
      span.className = "ev-chip";
      span.textContent = `${item.event_name} · ${item.count}`;
      chipsWrap.appendChild(span);
    });
  } catch {
    // Offline or flushing
  }
}

let drawerTrigger;
function toggleDrawer(open) {
  state.drawerOpen = open !== undefined ? open : !state.drawerOpen;
  document.getElementById("telemetryDrawer").classList.toggle("hidden", !state.drawerOpen);
  if (state.drawerOpen) drawerTrigger = document.activeElement;
  document.querySelector("main").inert = state.drawerOpen;
  document.querySelector("header").inert = state.drawerOpen;
  if (!state.drawerOpen) drawerTrigger?.focus();
  if (state.drawerOpen) {
    document.getElementById("closeTelemetryBtn").focus();
    void telemetry.flush().then(() => refreshServerInspector());
  }
}

telemetry.onUpdate((snap) => {
  document.getElementById("pillSentCount").textContent = snap.stats.sent.toLocaleString();
  document.getElementById("inspPlayerId").textContent = snap.playerId;
  document.getElementById("inspSessionId").textContent = snap.sessionId;
  document.getElementById("inspClientCounts").textContent =
    `${snap.stats.sent} confirmed · ${snap.stats.queued} queued · ${snap.stats.rejected} rejected`;

  if (state.drawerOpen) {
    const streamWrap = document.getElementById("inspRecentStream");
    streamWrap.innerHTML = "";
    snap.recentLocalEvents.slice(0, 12).forEach((ev) => {
      const div = document.createElement("div");
      div.className = "ev-item";
      const heading = document.createElement("strong");
      heading.textContent = `#${ev.seq_no} · ${ev.event_name}`;
      const payload = document.createElement("pre");
      payload.textContent = JSON.stringify(ev.payload, null, 2);
      div.append(heading, payload);
      streamWrap.appendChild(div);
    });
  }
});

// Wire DOM Events
function initApp() {
  renderVignette();
  renderLoadoutOptions();
  renderHomeTracks();

  const fileInput = document.getElementById("customAudioInput");
  const openPicker = () => fileInput?.click();
  document.getElementById("importAudioBtn")?.addEventListener("click", openPicker);
  document.getElementById("homeImportAudioBtn")?.addEventListener("click", openPicker);
  fileInput?.addEventListener("change", (e) => {
    const file = e.target.files?.[0];
    if (file) void handleCustomAudioFile(file);
    fileInput.value = "";
  });

  // Drag & Drop support on the Track section
  const dropZone = document.getElementById("trackDropZone");
  if (dropZone) {
    dropZone.addEventListener("dragover", (e) => {
      e.preventDefault();
      dropZone.classList.add("drag-over");
    });
    dropZone.addEventListener("dragleave", () => dropZone.classList.remove("drag-over"));
    dropZone.addEventListener("drop", (e) => {
      e.preventDefault();
      dropZone.classList.remove("drag-over");
      const file = e.dataTransfer?.files?.[0];
      if (file) void handleCustomAudioFile(file);
    });
  }

  // MIR BPM adjustment & JSON export tools
  document.getElementById("mirHalfBpmBtn")?.addEventListener("click", () => {
    const song = SONGS.find((s) => s.id === state.selectedSongId);
    if (song?.isCustomAudio) rechartActiveCustomSong(song.bpm * 0.5);
  });
  document.getElementById("mirDoubleBpmBtn")?.addEventListener("click", () => {
    const song = SONGS.find((s) => s.id === state.selectedSongId);
    if (song?.isCustomAudio) rechartActiveCustomSong(song.bpm * 2.0);
  });
  document.getElementById("mirApplyBpmBtn")?.addEventListener("click", () => {
    const val = Number(document.getElementById("mirCustomBpmInput")?.value);
    if (val) rechartActiveCustomSong(val);
  });
  document.getElementById("mirExportJsonBtn")?.addEventListener("click", () => {
    const song = SONGS.find((s) => s.id === state.selectedSongId);
    if (!song?.isCustomAudio) return;
    const bundle = exportCustomChartBundle(song);
    const blob = new Blob([JSON.stringify(bundle, null, 2)], { type: "application/json" });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = `${song.id}.cloverchart.json`;
    a.click();
    setTimeout(() => URL.revokeObjectURL(url), 1000);
  });

function renderHomeTracks() {
  const homeTracksEl = document.getElementById("homeTracks");
  if (!homeTracksEl) return;
  homeTracksEl.innerHTML = "";
  SONGS.forEach((song, i) => {
    const totalSec = Math.round(song.durationMs / 1000);
    const durStr = `${Math.floor(totalSec / 60)}:${String(totalSec % 60).padStart(2, "0")}`;
    const button = document.createElement("button");
    button.className = `track-card track-${i % 5}`;
    button.innerHTML = `<span class="record-sleeve" aria-hidden="true"><i></i></span>
      <span class="track-info"><small>${song.sleeveTag || "Stage track"}</small><strong>${song.title}</strong><span>${song.bpm} BPM · ${durStr}</span></span>`;
    button.addEventListener("click", () => {
      state.selectedSongId = song.id;
      renderLoadoutOptions();
      document.getElementById("startPrepBtn").click();
    });
    homeTracksEl.append(button);
  });
}

function renderMirStudioPanel(song) {
  const box = document.getElementById("mirStudioBox");
  if (!box) return;
  if (!song?.isCustomAudio || !song.mirAnalysis) {
    box.classList.add("hidden");
    return;
  }
  box.classList.remove("hidden");

  const mir = song.mirAnalysis;
  document.getElementById("mirSummaryLabel").textContent =
    `MIR Beat Grid: ${song.bpm} BPM (${Math.round(mir.beatConfidence * 100)}% lock · ${mir.onsetCount} onsets)`;
  const bpmInput = document.getElementById("mirCustomBpmInput");
  if (bpmInput) bpmInput.value = song.bpm;

  const secCounts = {};
  for (const s of mir.sections || []) {
    secCounts[s.kind] = (secCounts[s.kind] || 0) + 1;
  }
  const chorusStartMin = Math.floor((song.previewStartSec || 0) / 60);
  const chorusStartRem = String(Math.round((song.previewStartSec || 0) % 60)).padStart(2, "0");
  document.getElementById("mirSectionLegend").textContent =
    `Detected ${mir.sections.length} structural sections · Chorus preview anchored at ${chorusStartMin}:${chorusStartRem} (green bars = Chorus peak)`;

  const canvas = document.getElementById("mirWaveformCanvas");
  if (!canvas) return;
  const ctx = canvas.getContext("2d");
  const w = canvas.width;
  const h = canvas.height;
  ctx.clearRect(0, 0, w, h);

  const peaks = mir.waveformPeaks || [];
  const barW = w / Math.max(1, peaks.length);
  peaks.forEach((pk, idx) => {
    const tMs = ((idx + 0.5) / peaks.length) * song.durationMs;
    const sec = (mir.sections || []).find((s) => tMs >= s.startMs && tMs <= s.endMs);
    const kind = sec?.kind || "verse";
    ctx.fillStyle =
      kind === "chorus" || kind === "finale_chorus"
        ? "#58a546"
        : kind === "prechorus"
          ? "#df9a4f"
          : "#98a69e";
    const bh = Math.max(3, pk * (h - 10));
    ctx.fillRect(idx * barW + 0.8, (h - bh) / 2, Math.max(1.5, barW - 1.6), bh);
  });

  // Highlight Chorus preview anchor
  const prevX = ((song.previewStartSec * 1000) / Math.max(1, song.durationMs)) * w;
  ctx.strokeStyle = "#d96b43";
  ctx.lineWidth = 2;
  ctx.beginPath();
  ctx.moveTo(prevX, 2);
  ctx.lineTo(prevX, h - 2);
  ctx.stroke();
}

async function handleCustomAudioFile(file) {
  if (!file) return;
  const statsEl = document.getElementById("chartStatsSummary");
  if (statsEl) statsEl.textContent = `Analyzing "${file.name}" (STFT + Beat Tracking + Choreography)…`;

  try {
    audio.stopPreview();
    const arrayBuffer = await file.arrayBuffer();
    const audioBuffer = await audio.decodeAudioFile(arrayBuffer);
    const customSong = createCustomSongFromAudioBuffer(audioBuffer, file.name);
    customSong._sourceFileName = file.name;

    const existingIdx = SONGS.findIndex((s) => s.id === customSong.id);
    if (existingIdx >= 0) {
      SONGS[existingIdx] = customSong;
    } else {
      SONGS.unshift(customSong);
    }

    state.selectedSongId = customSong.id;
    renderHomeTracks();
    renderLoadoutOptions();

    if (telemetry.currentScreen === "title") {
      switchScreen("story_prep");
    }

    telemetry.track("settings_updated", "navigation", {
      setting_key: "custom_audio_imported",
      old_value: null,
      new_value: {
        song_id: customSong.id,
        detected_bpm: customSong.bpm,
        duration_ms: customSong.durationMs,
        beat_confidence: customSong.mirAnalysis.beatConfidence,
        breeze_notes: customSong.customCharts.breeze.length,
        spotlight_notes: customSong.customCharts.spotlight.length,
        encore_notes: customSong.customCharts.encore.length,
      },
    });
  } catch (err) {
    if (statsEl) {
      statsEl.textContent = `Could not decode audio file (${err?.message || "unsupported format"}). Try MP3, WAV, OGG, FLAC, or M4A.`;
    }
  }
}

function rechartActiveCustomSong(newBpm) {
  const song = SONGS.find((s) => s.id === state.selectedSongId);
  if (!song?.isCustomAudio || !song.audioBuffer) return;
  const clampedBpm = Math.max(60, Math.min(240, Math.round(Number(newBpm) * 2) / 2));
  if (!Number.isFinite(clampedBpm)) return;

  audio.stopPreview();
  const rebuilt = createCustomSongFromAudioBuffer(
    song.audioBuffer,
    song._sourceFileName || song.title,
    clampedBpm,
  );
  rebuilt._sourceFileName = song._sourceFileName;
  const idx = SONGS.findIndex((s) => s.id === song.id);
  if (idx >= 0) SONGS[idx] = rebuilt;
  state.selectedSongId = rebuilt.id;
  renderHomeTracks();
  renderLoadoutOptions();
}

  const previewBtn = document.getElementById("previewTrackBtn");
  if (previewBtn) {
    previewBtn.addEventListener("click", () => {
      const song = SONGS.find((s) => s.id === state.selectedSongId) || SONGS[0];
      audio.playPreview(song);
      updatePreviewButtonLabel();
    });
  }
  const offset = document.getElementById("audioOffset");
  offset.value = state.audioOffsetMs;
  const displayOffset = () => {
    document.getElementById("offsetValue").textContent = `${offset.value} ms`;
  };
  displayOffset();
  offset.addEventListener("input", displayOffset);
  offset.addEventListener("change", () => {
    const previous = state.audioOffsetMs;
    state.audioOffsetMs = Number(offset.value);
    localStorage.setItem("clover-offset", offset.value);
    telemetry.track("settings_updated", "navigation", {
      setting_key: "audio_offset_ms",
      old_value: previous,
      new_value: state.audioOffsetMs,
    });
  });
  document.getElementById("cheerBtn").addEventListener("click", () => liveEngine.activateCheer());
  document.getElementById("startPrepBtn").addEventListener("click", () => {
    audio.playUiClick("confirm");
    renderVignette();
    switchScreen("story_prep");
  });

  document.getElementById("backToTitleBtn").addEventListener("click", () => {
    audio.playUiClick();
    switchScreen("title");
  });

  document.getElementById("nextVignetteBtn").addEventListener("click", () => {
    audio.playUiClick();
    state.vignetteIndex += 1;
    renderVignette();
  });

  document.getElementById("launchLiveBtn").addEventListener("click", startStageLive);

  document.getElementById("abortLiveBtn").addEventListener("click", () => {
    liveEngine.abortRun();
    switchScreen("story_prep");
  });

  window.addEventListener("keydown", (e) => {
    if (e.code === "Escape" && state.drawerOpen) {
      toggleDrawer(false);
      return;
    }
    if (e.code === "Escape" && telemetry.currentScreen === "live_stage") {
      liveEngine.abortRun();
      switchScreen("story_prep");
    }
  });

  document.getElementById("playAgainBtn").addEventListener("click", () => {
    audio.playUiClick("confirm");
    state.vignetteIndex += 1;
    renderVignette();
    switchScreen("story_prep");
  });

  // Sliders with settings telemetry
  const speedSlider = document.getElementById("noteSpeedSlider");
  speedSlider.addEventListener("change", () => {
    const oldVal = state.noteSpeed;
    state.noteSpeed = parseFloat(speedSlider.value);
    document.getElementById("noteSpeedVal").textContent = `${state.noteSpeed.toFixed(1)}x`;
    telemetry.track("settings_updated", "navigation", {
      setting_key: "note_speed",
      old_value: oldVal,
      new_value: state.noteSpeed,
    });
  });
  speedSlider.addEventListener("input", () => {
    document.getElementById("noteSpeedVal").textContent = `${parseFloat(speedSlider.value).toFixed(1)}x`;
  });

  const volSlider = document.getElementById("volumeSlider");
  volSlider.addEventListener("change", () => {
    const oldVol = Math.round(audio.volume * 100);
    const newVol = parseInt(volSlider.value, 10);
    audio.ensureContext();
    audio.setVolume(newVol / 100);
    telemetry.track("settings_updated", "navigation", {
      setting_key: "master_volume",
      old_value: oldVol,
      new_value: newVol,
    });
  });

  // Telemetry Inspector controls
  document.getElementById("openTelemetryBtn").addEventListener("click", () => toggleDrawer());
  document.getElementById("heroInspectBtn").addEventListener("click", () => toggleDrawer(true));
  document.getElementById("resultsInspectBtn").addEventListener("click", () => toggleDrawer(true));
  document.getElementById("closeTelemetryBtn").addEventListener("click", () => toggleDrawer(false));

  document.getElementById("flushNowBtn").addEventListener("click", async () => {
    await telemetry.flush();
    await refreshServerInspector();
  });

  document.getElementById("refreshServerBtn").addEventListener("click", () => {
    void refreshServerInspector();
  });
}

initApp();
