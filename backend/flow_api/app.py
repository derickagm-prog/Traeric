"""FLOW backend — FastAPI (REST + WebSocket). See docs/API_CONTRACT.md.

Run:  uvicorn backend.flow_api.app:app --port 8000
"""
from __future__ import annotations

import asyncio
import json
import math
import time
from pathlib import Path

import psutil
from fastapi import FastAPI, HTTPException, WebSocket, WebSocketDisconnect
from fastapi.middleware.cors import CORSMiddleware
from fastapi.responses import FileResponse, JSONResponse, PlainTextResponse
from fastapi.staticfiles import StaticFiles
from pydantic import BaseModel

from backend.flow_api.jobs import JobManager
from backend.flow_api.live import LiveSession
from flow.config import POLICIES, TIME_PROFILES, ExperimentConfig
from flow.paths import CONFIGS, DISCOVERIES, NETWORKS, REPORTS, RESULTS, ROOT

def clean(o):
    """NaN/Inf -> null: undefined statistics (e.g. n<3 CIs, empty segments) must stay valid JSON."""
    if isinstance(o, float):
        return o if math.isfinite(o) else None
    if isinstance(o, dict):
        return {k: clean(v) for k, v in o.items()}
    if isinstance(o, (list, tuple)):
        return [clean(v) for v in o]
    return o


class SafeJSONResponse(JSONResponse):
    def render(self, content) -> bytes:
        return json.dumps(clean(content), default=float, allow_nan=False).encode()


app = FastAPI(title="FLOW Traffic Intelligence API", version="0.1.0", default_response_class=SafeJSONResponse)
app.add_middleware(CORSMiddleware, allow_origins=["*"], allow_methods=["*"], allow_headers=["*"])
live = LiveSession()
jobs = JobManager()


# ----------------------------------------------------------------------------- meta
@app.get("/api/health")
def health():
    return {"ok": True, "time": time.time()}


@app.get("/api/system")
def system():
    vm = psutil.virtual_memory()
    gpu = None
    try:
        import torch
        gpu = torch.cuda.get_device_name(0) if torch.cuda.is_available() else None
    except Exception:
        pass
    return {"cpu_percent": psutil.cpu_percent(interval=0.2), "cpus": psutil.cpu_count(),
            "ram_used_gb": round(vm.used / 1e9, 2), "ram_total_gb": round(vm.total / 1e9, 2), "gpu": gpu}


@app.get("/api/options")
def options():
    from flow.human.profiles import load_catalog
    cat = load_catalog()
    return {"policies": {
        "P0": "Conventional driving (no assistance)", "P1": "Speed harmonisation",
        "P2": "Early exit lane positioning", "P3": "Merge cooperation",
        "P4": "Combined P1+P2+P3 (+ following-distance advice)", "P5": "Learned policy (Learning Lab checkpoint)"},
        "time_profiles": TIME_PROFILES, "profiles": list(cat.profiles), "classes": list(cat.classes),
        "default_class_mix": cat.default_class_mix, "default_profile_mix": cat.default_profile_mix,
        "networks": sorted(p.name for p in NETWORKS.iterdir() if (p / "interfaces.json").exists()),
        "adoption_levels": [0, 0.01, 0.05, 0.1, 0.25, 0.5, 0.75, 1.0],
        "defaults": json.loads(ExperimentConfig().model_dump_json())}


# ----------------------------------------------------------------------------- network
@app.get("/api/network/{name}/geojson")
def network_geojson(name: str):
    p = NETWORKS / name / f"{name}.geojson"
    if not p.exists():
        raise HTTPException(404, "network not built")
    return FileResponse(p, media_type="application/geo+json")


@app.get("/api/network/{name}/interfaces")
def network_interfaces(name: str):
    if not (NETWORKS / name / "interfaces.json").exists():
        raise HTTPException(404, "network not built")
    t = json.loads((NETWORKS / name / "interfaces.json").read_text())
    return {k: t[k] for k in ("network", "reference_line_km", "entries", "exits", "provenance")} | {
        "od_pairs": len(t["od_pairs"])}


@app.get("/api/network/{name}/validation")
def network_validation(name: str):
    p = ROOT / "geography" / "validation" / f"{name}.json"
    if not p.exists():
        raise HTTPException(404)
    v = json.loads(p.read_text())
    v["defaulted_lane_counts_n"] = len(v.get("defaulted_lane_counts", []))
    v["defaulted_speed_limits_n"] = len(v.get("defaulted_speed_limits", []))
    v.pop("netconvert_warnings", None)
    return v


# ----------------------------------------------------------------------------- live simulation
class StartBody(BaseModel):
    config: ExperimentConfig
    dual: bool = True
    speed: float = 10.0


@app.post("/api/live/start")
def live_start(body: StartBody):
    live.set_speed(body.speed)
    return live.start(body.config, dual=body.dual)


@app.post("/api/live/pause")
def live_pause():
    return live.pause()


@app.post("/api/live/resume")
def live_resume():
    return live.resume()


@app.post("/api/live/reset")
def live_reset():
    return live.reset()


@app.post("/api/live/speed")
def live_speed(speed: float):
    return live.set_speed(speed)


@app.get("/api/live/status")
def live_status():
    return live.status()


@app.get("/api/live/vehicle/{reality}/{vid}")
def live_vehicle(reality: str, vid: str):
    d = live.vehicle(reality, vid)
    if d is None:
        raise HTTPException(404, "vehicle not in network (arrived or not yet inserted)")
    return d


@app.get("/api/live/segments/{reality}")
def live_segments(reality: str):
    return live.segments(reality) or {}


@app.get("/api/live/heatmap/{reality}")
def live_heatmap(reality: str):
    return live.heatmap(reality)


@app.get("/api/live/series/{reality}")
def live_series(reality: str, every: int = 4):
    return live.series(reality, every)


@app.get("/api/live/device/{reality}/{vid}")
def live_device(reality: str, vid: str, gps_error_m: float = 0.0, latency_s: float = 0.0,
                camera_blocked: bool = False, connection_lost: bool = False):
    from flow.bridge.device import FaultConfig, device_view
    d = live.vehicle(reality, vid)
    if d is None:
        raise HTTPException(404, "vehicle not in network")
    return device_view(d, FaultConfig(gps_error_m, latency_s, camera_blocked, connection_lost))


@app.websocket("/ws/live")
async def ws_live(ws: WebSocket):
    await ws.accept()
    try:
        fps = 5.0
        while True:
            try:
                msg = await asyncio.wait_for(ws.receive_text(), timeout=1.0 / fps)
                m = json.loads(msg)
                if m.get("fps"):
                    fps = max(1.0, min(20.0, float(m["fps"])))
            except asyncio.TimeoutError:
                pass
            f = live.frame()
            if f is None:
                await ws.send_text(json.dumps({"type": "status", **live.status()}))
            else:
                await ws.send_text(json.dumps(clean(f), default=float, allow_nan=False))
    except WebSocketDisconnect:
        return


# ----------------------------------------------------------------------------- experiments
@app.post("/api/experiments")
def save_experiment(cfg: ExperimentConfig):
    CONFIGS.mkdir(parents=True, exist_ok=True)
    p = CONFIGS / f"{cfg.name}.json"
    p.write_text(json.dumps({"config": json.loads(cfg.model_dump_json()), "saved_utc": time.time(),
                             "config_hash": cfg.config_hash(), "demand_hash": cfg.demand_hash()}, indent=1))
    return {"saved": p.name, "config_hash": cfg.config_hash()}


@app.get("/api/experiments")
def list_experiments():
    out = []
    for p in sorted(CONFIGS.glob("*.json")):
        d = json.loads(p.read_text())
        out.append({"name": p.stem, **{k: d.get(k) for k in ("saved_utc", "config_hash", "demand_hash")}})
    return out


@app.get("/api/experiments/{name}")
def get_experiment(name: str):
    p = CONFIGS / f"{name}.json"
    if not p.exists():
        raise HTTPException(404)
    return json.loads(p.read_text())


@app.post("/api/experiments/{name}/replay")
def replay_experiment(name: str, dual: bool = True, speed: float = 10.0):
    """Deterministic replay: same config + seed -> identical trips and SUMO randomness."""
    cfg = ExperimentConfig.model_validate(get_experiment(name)["config"])
    live.set_speed(speed)
    return live.start(cfg, dual=dual)


# ----------------------------------------------------------------------------- jobs: benchmark / training
@app.post("/api/benchmark")
def benchmark(payload: dict):
    payload.setdefault("group", f"bench_{time.strftime('%Y%m%d_%H%M%S')}")
    return jobs.submit("benchmark", payload)


@app.post("/api/training/start")
def training_start(payload: dict):
    kind = payload.pop("kind", "learning")
    if kind not in ("learning", "ppo"):
        raise HTTPException(400, "kind must be learning|ppo")
    return jobs.submit(kind, payload)


@app.get("/api/jobs")
def list_jobs():
    return jobs.list()


@app.get("/api/jobs/{jid}")
def job_status(jid: str):
    return jobs.status(jid)


@app.post("/api/jobs/{jid}/stop")
def job_stop(jid: str):
    return jobs.stop(jid)


# ----------------------------------------------------------------------------- results & reports
@app.get("/api/results")
def result_groups():
    out = []
    for d in sorted(RESULTS.glob("*")):
        if d.is_dir():
            out.append({"group": d.name, "runs": len(list(d.glob("*/summary.json"))),
                        "report": (REPORTS / f"{d.name}.json").exists()})
    return out


@app.get("/api/results/{group}")
def result_group(group: str):
    from flow.experiments.runner import load_group
    keep = ("run_id", "policy", "adoption", "acceptance", "seed", "trips", "mean_system_time_s",
            "total_person_hours", "mean_insertion_wait_s", "hard_brakes", "emergency_brakes", "lane_changes",
            "collisions", "teleports", "co2_kg", "congested_km_h", "sentinel", "wall_time_s")
    return [{k: r.get(k) for k in keep} for r in load_group(group) if "error" not in r]


@app.get("/api/results/{group}/series/{run_id}")
def result_series(group: str, run_id: str, every: int = 10):
    import pandas as pd
    p = RESULTS / group / run_id / "steps.parquet"
    if not p.exists():
        raise HTTPException(404)
    df = pd.read_parquet(p).iloc[::every]
    return json.loads(df.to_json(orient="records"))


@app.get("/api/reports/{group}")
def report(group: str, rebuild: bool = False):
    p = REPORTS / f"{group}.json"
    if rebuild or not p.exists():
        from flow.experiments.report import build_report
        build_report(group)
    return json.loads(p.read_text())


@app.get("/api/reports/{group}/markdown", response_class=PlainTextResponse)
def report_md(group: str):
    p = REPORTS / f"{group}.md"
    if not p.exists():
        raise HTTPException(404)
    return p.read_text()


# ----------------------------------------------------------------------------- discoveries & knowledge base
@app.get("/api/discoveries")
def discoveries():
    out = []
    for p in sorted(DISCOVERIES.glob("*.json")):
        out.append(json.loads(p.read_text()))
    return out


@app.post("/api/discoveries/generate/{group}")
def generate_discoveries(group: str):
    from flow.discovery.engine import discover_from_group
    return discover_from_group(group)


@app.get("/api/kb/search")
def kb_search(q: str, k: int = 8):
    from flow.kb.store import KnowledgeBase
    return KnowledgeBase().answer(q, k=k)


@app.get("/api/learning/{run}")
def learning_progress(run: str):
    from flow.paths import CHECKPOINTS
    p = CHECKPOINTS / run / "progress.json"
    if not p.exists():
        raise HTTPException(404)
    return json.loads(p.read_text())


@app.get("/api/learning")
def learning_runs():
    from flow.paths import CHECKPOINTS
    out = []
    for p in sorted(CHECKPOINTS.glob("*/progress.json")):
        d = json.loads(p.read_text())
        out.append({"run": p.parent.name, **{k: d.get(k) for k in ("kind", "state", "trials_done", "best_value",
                                                                    "best_params", "selected")}})
    return out


# ----------------------------------------------------------------------------- static frontend (production build)
_dist = ROOT / "frontend" / "dist"
if _dist.exists():
    app.mount("/", StaticFiles(directory=_dist, html=True), name="frontend")
