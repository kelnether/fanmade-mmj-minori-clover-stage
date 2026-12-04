# Tomorrow’s Clover

A four-lane rhythm game starring Minori Hanasato and MORE MORE JUMP!, with a local analytics studio for the notes you actually play. Choose a rooftop conversation, build a live set and follow one performance from the first input to a queryable warehouse.

[中文上手与 GitHub 上传指南](docs/QUICKSTART.zh-CN.md) · [Event dictionary](docs/TELEMETRY_SCHEMA.md) · [Analytics methods](docs/ANALYTICS_PIPELINE.md)

![Desktop game home with Minori at rooftop rehearsal and three selectable tracks](docs/screenshots/stage-home.jpg)

## Play locally

Use Python 3.11 or 3.12 and the uv package manager. Run these commands from the directory containing this README. The first installation downloads the locked dependencies.

```bash
uv sync --frozen --python 3.12
uv run --frozen python server/app.py --port 8765
```

Open the [game](http://127.0.0.1:8765/) or the [Analytics Studio](http://127.0.0.1:8765/analytics.html). The server binds to loopback by default. Choose **Synthetic cohort** in the studio to explore a populated report immediately. To inspect your own data, finish a live, select **Live sessions** and click **Rebuild report**.

## On stage

| Action | Control |
| --- | --- |
| Prepare | Choose a track from the home setlist or enter rooftop prep. Pick a reply, outfit, training, difficulty and partner. |
| Play | Press **D F J K** or touch the four lanes. Hold ribbon notes through their tails and catch golden clovers for extra hope. |
| Cheer | Press **Space** or tap **Partner cheer ready!** once grit reaches 45. |
| Adjust timing | Set the timing offset in rehearsal. A positive value compensates for late input. The setting persists in this browser. |
| Leave | **Esc** or **Leave live** ends the current performance. A finished track opens the score and timing breakdown. |

Three original Web Audio synth tracks run for 38–44 seconds, each with Breeze, Spotlight and Hopeful Encore charts. Music starts after a user gesture. Gameplay uses the audio clock and the canvas adapts to keyboard and touch layouts.

| Rooftop rehearsal | Live stage |
| --- | --- |
| ![Story choices and track loadout](docs/screenshots/rooftop-prep.jpg) | ![An active four-lane performance](docs/screenshots/stage-live.jpg) |

[View the result screen](docs/screenshots/live-results.jpg) · [View the mobile layout](docs/screenshots/stage-mobile.jpg)

## From a keypress to a report

| Layer | What runs here |
| --- | --- |
| Browser | Sequenced events carry stable IDs, monotonic session time and a per-run song clock. A local retry queue buffers delivery. Larger batches use gzip when the browser supports it. |
| Ingestion | FastAPI accepts batches. Pydantic validates the envelope and the event-specific payload. SQLite WAL commits event IDs, operational indexes and pending Bronze writes in one transaction. Invalid records go to a local quarantine table. |
| Processing | A replayable Python job reads legacy and partitioned JSONL, deduplicates IDs, audits gaps, reconstructs ordered funnels and builds Silver tables. DuckDB writes typed, Zstandard-compressed Parquet files, including for empty tables. |
| Analysis | DuckDB SQL groups measured onsets by player, song and difficulty. The report shows robust timing estimates, sample sizes and player-level bootstrap intervals alongside lane accuracy, choices and skill use. |
| Delivery | Seven CSV marts, a JSON dashboard snapshot and a Markdown report are generated locally. A new report is published after a successful build. |

![Analytics Studio showing the seeded synthetic cohort, funnel and timing distribution](docs/screenshots/analytics-studio.jpg)

**A reproducible example.** The default simulation produces 24 players, 38 sessions, 34 completed lives and 6,156 events. On *Clover’s First Step! / Spotlight*, seven qualifying players contributed 510 measured onsets. The median of their individual medians was −13.7 ms. The illustrative 95% player-bootstrap interval was −35.6 to −4.6 ms. These values describe the seeded simulator. Player profiles in the studio use explicit rules.

To regenerate that example, run the following from the repository root.

```bash
uv run --frozen python analytics/simulate_sessions.py --players 24 --out-dir data/sandbox_sim
uv run --frozen python analytics/pipeline.py --out-dir data/sandbox_sim
uv run --frozen python -m pytest
```

For live data, use `uv run --frozen python analytics/pipeline.py`. The live and synthetic datasets have separate raw files, warehouses and reports. Local API documentation is available at [the interactive API reference](http://127.0.0.1:8765/docs).

## Repository map

```text
public/                 Game and studio, local art, original synth and charts
server/                 HTTP API, event contracts and durable ingestion
analytics/              Seeded simulator, ETL and columnar cohort analysis
tests/                  Ingestion, recovery and analytics regression tests
docs/                   Event dictionary, methods, Chinese guide and screenshots
.github/workflows/      Python 3.11 / 3.12 checks
data/                   Created on first use and excluded from Git
```

This release is intended for a local game or a personal demo. The API serves local event exports and has no account or public-service access controls. The batch job reconstructs Silver from the selected raw history in memory. Workload and limits are described in the [analytics notes](docs/ANALYTICS_PIPELINE.md).

## Credits

An unofficial *HATSUNE MIKU: COLORFUL STAGE! / Project SEKAI* fan project. Minori Hanasato, MORE MORE JUMP! and the character identities belong to their respective rights holders. The rooftop image is an AI-generated fan illustration created for this release. The game generates its soundtrack in Web Audio. Screenshots were captured from the running app, with the studio displaying its labeled synthetic cohort.
# fanmade-mmj-minori-clover-stage
