const byId = (id) => document.getElementById(id);
const signed = (value) => (value == null ? "—" : `${value > 0 ? "+" : ""}${value} ms`);
const set = (id, text) => {
  byId(id).textContent = text;
};
const node = (tag, text, cls) => {
  const element = document.createElement(tag);
  if (text != null) element.textContent = text;
  if (cls) element.className = cls;
  return element;
};
const trackNames = {
  clovers_first_step: "Clover’s First Step!",
  blue_penguin_sky: "Blue Penguin & Apricot Sky",
  peach_wink_symphony: "Peach-Colored Wink!",
  aqua_ribbon_serenade: "Aqua Ribbon Serenade",
  more_jump_tomorrow: "MORE! JUMP! TOMORROW!",
};
let source = "live";
let requestNumber = 0;

async function loadReport(next = source, rebuild = false) {
  source = next;
  const request = ++requestNumber;
  byId("srcLiveBtn").setAttribute("aria-pressed", next === "live");
  byId("srcSandboxBtn").setAttribute("aria-pressed", next === "sandbox");
  byId("reportBody").hidden = true;
  byId("rerunEtlBtn").disabled = true;
  set("studioMeta", rebuild ? "Rebuilding the warehouse and report…" : "Loading dataset…");
  try {
    const route = rebuild ? "run" : "report";
    const res = await fetch(`/api/analytics/${route}?source=${next}`, {
      method: rebuild ? "POST" : "GET",
      cache: "no-store",
    });
    if (!res.ok) throw new Error(`HTTP ${res.status}`);
    const { report } = await res.json();
    if (request !== requestNumber) return;
    render(report);
    byId("reportBody").hidden = false;
  } catch (error) {
    if (request === requestNumber)
      set("studioMeta", `Could not load this report (${error.message}). Use Rebuild report to retry.`);
  } finally {
    if (request === requestNumber) byId("rerunEtlBtn").disabled = false;
  }
}

function table(id, headings, rows, empty = "No observations yet.") {
  const wrap = byId(id);
  wrap.replaceChildren();
  if (!rows.length) {
    wrap.append(node("p", empty, "empty"));
    return;
  }
  const t = node("table"),
    head = t.createTHead().insertRow();
  headings.forEach((label) => {
    const th = node("th", label);
    th.scope = "col";
    head.append(th);
  });
  const body = t.createTBody();
  rows.forEach((values) => {
    const row = body.insertRow();
    values.forEach((value) => {
      row.insertCell().textContent = value ?? "—";
    });
  });
  const scroll = node("div", null, "table-scroll");
  scroll.tabIndex = 0;
  scroll.setAttribute("aria-label", headings.join(", "));
  scroll.append(t);
  wrap.append(scroll);
}

function bar(fraction, cls) {
  const track = node("div", null, "bar-track"),
    fill = node("i", null, cls);
  fill.style.width = `${Math.max(0, Math.min(100, fraction))}%`;
  track.append(fill);
  return track;
}

function render(report) {
  const k = report.kpis;
  set("studioTitle", source === "sandbox" ? "Synthetic cohort" : "Live sessions");
  set(
    "studioMeta",
    source === "sandbox"
      ? "A seeded rehearsal dataset for exploring timing, choices, and completion."
      : k.total_sessions
        ? "Gameplay recorded by this local collector. Rebuild to include new sessions."
        : "Play a track and rebuild this report, or explore the synthetic cohort.",
  );
  set("stamp", `Snapshot · ${new Date(report.generated_at_iso).toLocaleString()}`);
  set("kpiSessions", `${k.total_players} / ${k.total_sessions}`);
  set("kpiRunsSub", `${k.completed_runs} completed lives`);
  set("kpiEvents", k.deduplicated_events.toLocaleString());
  set("kpiDqSub", `${k.total_note_judgements.toLocaleString()} note judgements`);
  set("kpiCleanOffset", signed(k.clean_onset_mean_ms));
  set("kpiCleanStd", `${k.observed_onsets.toLocaleString()} measured onsets`);
  set("kpiGhosts", k.total_unmatched_keypresses.toLocaleString());
  set(
    "kpiGhostSplit",
    `${k.near_miss_ghosts} near · ${k.panic_spam_ghosts} distant · ${k.no_candidate_ghosts} unknown`,
  );
  set(
    "histSummary",
    `Mean of all deltas ${signed(k.raw_mean_delta_ms)} · Onset median ${signed(k.clean_onset_median_ms)}`,
  );
  const funnel = byId("funnelContainer");
  funnel.replaceChildren();
  report.funnel.forEach((s) => {
    const row = node("div", null, "funnel-row"),
      header = node("div", null, "funnel-label");
    header.append(
      node("span", s.stage_label),
      node("strong", `${s.sessions_reached} · ${s.pct_of_all_sessions}%`),
    );
    row.title = `Step conversion ${s.step_conversion_pct}% · Average screen dwell ${s.avg_screen_dwell_sec ?? "—"} s`;
    row.append(header, bar(s.pct_of_all_sessions, "green"));
    funnel.append(row);
  });
  const hist = byId("dualHistogram");
  hist.replaceChildren();
  const max = Math.max(
    1,
    ...report.timing_histogram.map((b) => Math.max(b.raw_count, b.clean_onset_count)),
  );
  report.timing_histogram.forEach((b) => {
    const pair = node("div", null, "bin");
    pair.title = `${b.bin_label} · All ${b.raw_count} · Onsets ${b.clean_onset_count}`;
    for (const [key, cls] of [
      ["raw_count", "all"],
      ["clean_onset_count", "onset"],
    ]) {
      const fill = node("i", null, cls);
      fill.style.height = `${(b[key] / max) * 100}%`;
      pair.append(fill);
    }
    hist.append(pair);
  });
  table(
    "cohortTable",
    ["Track", "Difficulty", "Players", "Onsets", "Player median", "MAD", "95% interval"],
    report.cohort_timing.map((r) => [
      trackNames[r.song_id] ?? r.song_id,
      r.difficulty,
      r.players,
      r.hits,
      signed(r.median_ms),
      `${r.mad_ms} ms`,
      r.ci_low_ms == null ? "—" : `${r.ci_low_ms} to ${r.ci_high_ms} ms`,
    ]),
    "Eight measured onsets from one player on the same chart unlock a comparison.",
  );
  table(
    "calibration",
    ["Run", "Track", "Difficulty", "Onset median", "Suggested offset"],
    report.runs
      .slice(-12)
      .reverse()
      .map((r) => [
        r.run_id,
        trackNames[r.song_id] ?? r.song_id,
        r.difficulty,
        signed(r.onset_median_ms),
        signed(r.recommended_offset_ms),
      ]),
    "Play a live to see its measured timing here.",
  );
  table(
    "lanes",
    ["Key", "Judged", "Miss", "Accuracy", "Mean onset", "Extra taps"],
    report.lane_ergonomics
      .filter((r) => r.total_notes || r.unmatched_ghost_taps)
      .map((r) => [
        r.lane_key,
        r.total_notes,
        r.total_notes ? `${r.miss_rate_pct}%` : "—",
        r.total_notes ? `${r.weighted_accuracy_pct}%` : "—",
        signed(r.onset_mean_ms),
        r.unmatched_ghost_taps,
      ]),
  );
  table(
    "notes",
    ["Type", "Judged", "Perfect", "Mean delta"],
    report.note_type_breakdown.map((r) => [
      r.note_type,
      r.count,
      `${r.perfect_rate_pct}%`,
      signed(r.mean_delta_ms),
    ]),
  );
  const times = byId("timeseriesContainer");
  times.replaceChildren();
  report.timeseries_deciles.forEach((r) => {
    const row = node("div", null, "decile-row"),
      tracks = node("div");
    tracks.append(bar(r.avg_stamina, "green"), bar(r.avg_grit, "amber"));
    row.title = `Stamina ${r.avg_stamina} · Grit ${r.avg_grit} · ${r.avg_notes_per_sec} notes/s`;
    row.append(node("span", r.progress_decile), tracks, node("small", `${r.avg_inputs_per_sec} taps/s`));
    times.append(row);
  });
  if (!times.childElementCount) times.append(node("p", "No two-second samples yet.", "empty"));
  table(
    "players",
    ["Player", "Lives", "Accuracy", "Profile"],
    report.player_profiles
      .slice(0, 12)
      .map((r) => [
        r.player_id,
        r.completed_runs,
        r.avg_accuracy_pct == null ? "—" : `${r.avg_accuracy_pct}%`,
        r.behavioral_archetype,
      ]),
  );
  table(
    "affinity",
    ["Type", "Selection", "Picks", "Share"],
    report.idol_prep_affinity.map((r) => [
      r.dimension,
      r.item_id,
      r.selection_events,
      `${r.share_pct}%`,
    ]),
  );
  const notes = byId("insightsGrid");
  notes.replaceChildren();
  report.insights.forEach((r) => {
    const card = node("article", null, "insight");
    card.append(node("span", r.category, "insight-cat"), node("h3", r.title), node("p", r.finding));
    notes.append(card);
  });
  if (!notes.childElementCount)
    notes.append(node("p", "No coaching observations for this snapshot.", "empty"));
  const q = Object.entries(report.dq_summary.counts_by_type);
  table(
    "quality",
    ["Audit flag", "Occurrences"],
    q,
    k.deduplicated_events ? "No quality flags in this snapshot." : "Awaiting gameplay events.",
  );
}
byId("srcLiveBtn").onclick = () => loadReport("live");
byId("srcSandboxBtn").onclick = () => loadReport("sandbox");
byId("rerunEtlBtn").onclick = () => loadReport(source, true);
void loadReport();
