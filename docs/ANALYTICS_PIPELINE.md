# Analytics methods

The unit of analysis changes from a browser event to a judgement, live, session or player. The denominator matters. A missed note contributes to accuracy, while timing estimates require an observed input.

## Rebuild and inspect

```bash
uv run --frozen python analytics/pipeline.py
uv run --frozen python analytics/pipeline.py --raw-dir /path/to/legacy/raw --out-dir data/replay
```

The input directory can contain both older `events_*.jsonl` and UTC receipt-time partitions under `date=YYYY-MM-DD/hour=HH/`. The pipeline reads a sorted file list, validates records, preserves the original server time and deduplicates event IDs. Malformed records, sequence gaps, delayed receipt, client exceptions, unmatched loadout counts and early hold releases appear in the quality audit. The scalar DQ score is a rule-based penalty score over the batch. Inspect the issue counts when comparing differently sized datasets.

Output defaults to `data/`. The sandbox uses the same layout under `data/sandbox_sim/`.

| Output | Contents |
| --- | --- |
| `warehouse/analytics_warehouse.db` | SQLite tables for sessions, runs, events, note judgements, unmatched inputs, two-second samples and quality flags. |
| `warehouse/parquet/*.parquet` | The same seven tables in typed columnar form with Zstandard compression, readable without the operational SQLite store. |
| `marts/mart_funnel_conversion.csv` | Unique sessions reaching each step in order, shares of all observed sessions, step conversion and average dwell from observed screen transitions. |
| `marts/mart_calibration_diagnostics.csv` | Per-run raw and onset timing, variability and suggested absolute offset when enough samples exist. |
| `marts/mart_lane_ergonomics.csv` | Per-key judgements, miss rate, weighted accuracy, timing and unmatched taps. Hand and finger labels describe the default keyboard layout. |
| `marts/mart_idol_prep_affinity.csv` | Committed preferences by dimension plus descriptive outcomes of completed runs. |
| `marts/mart_timeseries_fatigue.csv` | Input density, stamina, fever and grit by tenth of song duration. Changing stamina or accuracy alone cannot establish fatigue. |
| `marts/mart_player_features.csv` | Player-level aggregates and rule-based profiles. |
| `marts/mart_cohort_timing.csv` | Sample sizes, player-weighted median, median absolute deviation and interval by song and difficulty. |
| `marts/analytics_report.json`, `reports/latest_insights.md` | Studio snapshot and readable report. |

The API builds a missing snapshot on first read and serves the cached snapshot thereafter. **Rebuild report** refreshes it. A SQLite writer lock serializes concurrent CLI and HTTP builds for each output directory. Products are generated in a temporary directory, then each file is replaced atomically. The JSON report is replaced last. External consumers reading several files across a rebuild should wait for the job to finish.

## Metric definitions

- **Funnel.** Within each session, sort by sequence number and require session start → view of rooftop prep → configured loadout → live start → completion of a started run. The first matching progression counts once. A completion with missing earlier steps remains visible as an observed outcome and cannot fill the earlier funnel stages.
- **Timing.** The engine subtracts the current offset from the audio clock before judging. A negative signed delta indicates early input. The cleaned population contains tap, golden clover and hold-head judgements with observed input, a hit verdict and absolute delta at most 150 ms. Untouched misses, shield saves and hold tails are excluded. Latency estimates apply only to hits inside the judgement window. The first and last histogram bins also include out-of-range raw tails.
- **Per-run calibration.** With at least 12 measured onsets, the proposed offset in milliseconds is the rounded sum of the current offset and the median residual, limited to the slider range of −150 to +150 ms. A player currently at +10 ms with a median residual of +20 ms gets +30 ms. Below 12 onsets the suggestion is empty. Review it before changing the rehearsal slider.
- **Cohort comparison.** Within a song and difficulty, each player needs at least eight eligible onsets. Pool that player’s hits across runs and take their median. Across players report the median and the unscaled median absolute deviation (MAD). From five players onward, resample whole player medians with replacement 2,000 times, using a fixed random seed, and report the 2.5th and 97.5th percentiles. Small cohorts can yield wide or discrete intervals. The counts of both players and qualifying hits accompany each result.
- **Unmatched taps.** Classify distance to the nearest pending note in the same lane as near (at most 260 ms), distant (over 260 ms) or unknown (no candidate). The legacy output field `panic_spam_ghosts` counts distant taps only. The distance is observable while player intent is unknown.
- **Accuracy.** Judgements earn weights of 1, 0.75, 0.4 and 0 for perfect, great, good and miss. A shielded good is worth 0.4. Counts include judged hold tails. The song-half comparison is descriptive.
- **Clocks.** Client UTC timestamps and server receipt timestamps include clock skew and batching delay. Their difference is a delivery diagnostic. Song timing uses Web Audio, and session elapsed time uses a monotonic clock.

## Query the columnar output

After building the sandbox, run this from the repository root.

```bash
uv run --frozen python - <<'PY'
import duckdb
rows = duckdb.sql("""
  SELECT lane_key, count(*) AS judgements,
         count(*) FILTER (WHERE judgement = 'MISS') AS misses
  FROM 'data/sandbox_sim/warehouse/parquet/silver_note_hits.parquet'
  GROUP BY lane_key ORDER BY lane_key
""").fetchall()
print(rows)
PY
```

The normalizer performs a full local batch rebuild and holds selected history in memory. Cohort SQL reads Parquet locally with DuckDB. The seeded simulator generates tap and clover onsets. Its pooled and cleaned histograms can coincide. Real holds exercise the separate release path. Synthetic figures are appropriate for reproducing the UI and testing the pipeline.

[DuckDB Parquet documentation](https://duckdb.org/docs/2.0/data/parquet/overview.html) · [DuckDB aggregate functions](https://duckdb.org/docs/2.0/sql/functions/aggregates.html)
