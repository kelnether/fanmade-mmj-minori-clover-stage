"""Local game, telemetry ingestion and report API."""

from __future__ import annotations

import argparse
import gzip
import io
import json
import os
import sys
import threading
import zlib
from pathlib import Path
from typing import Literal

import uvicorn
from fastapi import FastAPI, HTTPException, Request, Response
from fastapi.responses import StreamingResponse
from fastapi.staticfiles import StaticFiles
from starlette.concurrency import run_in_threadpool

PROJECT_ROOT = Path(__file__).resolve().parents[1]
if str(PROJECT_ROOT) not in sys.path:
    sys.path.insert(0, str(PROJECT_ROOT))

from analytics.pipeline import run_analytics_pipeline
from analytics.simulate_sessions import simulate_cohort
from server.ingest import TelemetryStore

MAX_BODY = 2 * 1024 * 1024


def parse_batch(body: bytes, encoding: str) -> list:
    if encoding not in ("identity", "gzip"):
        raise HTTPException(415, "Use JSON or gzip-compressed JSON.")
    try:
        if encoding == "gzip":
            with gzip.GzipFile(fileobj=io.BytesIO(body)) as fp:
                body = fp.read(MAX_BODY + 1)
        if len(body) > MAX_BODY:
            raise HTTPException(413, "Batch exceeds 2 MiB.")
        batch = json.loads(body, parse_constant=reject_nonfinite)
    except (ValueError, OSError, EOFError, zlib.error, RecursionError) as exc:
        raise HTTPException(400, "Invalid JSON or compressed body.") from exc
    events = batch.get("events") if isinstance(batch, dict) else None
    if not isinstance(events, list) or len(events) > 2000:
        raise HTTPException(422, "Provide an events array with at most 2,000 entries.")
    return events


def reject_nonfinite(token):
    raise ValueError(token)


def create_app(data_dir: Path) -> FastAPI:
    app = FastAPI(title="Tomorrow's Clover", version="2.0", telemetry={"logs": False})
    store = TelemetryStore(data_dir, data_dir / "raw", data_dir / "telemetry.db")
    locks = {source: threading.Lock() for source in ("live", "sandbox")}

    @app.get("/api/health")
    def health():
        return {"ok": True, "service": "mmj-minori-clover-stage"}

    @app.post("/api/telemetry/batch")
    async def collect(request: Request):
        body = bytearray()
        async for chunk in request.stream():
            body.extend(chunk)
            if len(body) > MAX_BODY:
                raise HTTPException(413, "Batch exceeds 2 MiB.")
        events = parse_batch(bytes(body), request.headers.get("content-encoding", "identity"))
        return await run_in_threadpool(store.ingest_batch, events)

    @app.get("/api/telemetry/status")
    def status(session_id: str | None = None):
        return store.get_status(session_id)

    @app.get("/api/telemetry/export")
    def export(session_id: str | None = None, run_id: str | None = None):
        return StreamingResponse(
            store.export_jsonl(session_id, run_id),
            media_type="application/x-ndjson",
            headers={"Content-Disposition": 'attachment; filename="clover-events.jsonl"'},
        )

    def get_report(source, rebuild):
        base = data_dir / "sandbox_sim" if source == "sandbox" else data_dir
        raw = base / "raw"
        with locks[source]:
            if source == "sandbox" and not (raw / "events_simulated_cohort.jsonl").exists():
                simulate_cohort(num_players=24, out_dir=base)
            path = base / "marts" / "analytics_report.json"
            cached = None
            if not rebuild and path.exists():
                try:
                    cached = json.loads(path.read_text(encoding="utf-8"))
                except (ValueError, OSError):
                    pass
            if isinstance(cached, dict) and cached.get("report_version") == 2:
                report = cached
            else:
                report = run_analytics_pipeline(raw, base)
            return {"ok": True, "source": source, "report": report}

    @app.get("/api/analytics/report")
    def report(source: Literal["live", "sandbox"] = "live"):
        return get_report(source, False)

    @app.post("/api/analytics/run")
    def rebuild(source: Literal["live", "sandbox"] = "live"):
        return get_report(source, True)

    @app.get("/favicon.ico", include_in_schema=False)
    def favicon():
        return Response(status_code=204)

    app.mount("/", StaticFiles(directory=PROJECT_ROOT / "public", html=True), name="game")
    return app


if __name__ == "__main__":
    parser = argparse.ArgumentParser(description="Serve Tomorrow's Clover locally")
    parser.add_argument("--host", default="127.0.0.1")
    parser.add_argument("--port", type=int, default=8765)
    parser.add_argument(
        "--data-dir", type=Path, default=Path(os.getenv("MMJ_DATA_DIR", PROJECT_ROOT / "data"))
    )
    args = parser.parse_args()
    uvicorn.run(create_app(args.data_dir), host=args.host, port=args.port)
