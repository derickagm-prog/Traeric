"""Headless experiment execution (no rendering), parallel across CPU cores.

Each simulation runs in its own worker process with libsumo (one SUMO per process).
Results are written to experiments/results/<group>/<run_id>/ and indexed in the
knowledge base.
"""
from __future__ import annotations

import json
import multiprocessing as mp
import os
import time
import traceback
from pathlib import Path

from flow.config import ExperimentConfig
from flow.paths import RESULTS


def run_id(cfg: ExperimentConfig) -> str:
    ss = f"_ss{cfg.sumo_seed}" if cfg.sumo_seed is not None else ""
    return (f"{cfg.policy}_a{int(round(cfg.adoption * 100)):03d}_c{int(round(cfg.acceptance * 100)):03d}"
            f"_s{cfg.seed}{ss}_{cfg.config_hash()}")


def run_one(cfg_json: str, group: str, keep_steps: bool = True) -> dict:
    from flow.sim.engine import Reality

    cfg = ExperimentConfig.model_validate_json(cfg_json)
    out = RESULTS / group / run_id(cfg)
    if (out / "summary.json").exists():
        return json.loads((out / "summary.json").read_text())
    t0 = time.time()
    try:
        res = Reality(cfg, label=cfg.policy, backend="libsumo", out_dir=None, record_steps=True).run()
        s = res.summary()
        s["wall_time_s"] = round(time.time() - t0, 2)
        s["run_id"] = run_id(cfg)
        s["group"] = group
        from flow.safety.audit import audit_run
        s["sentinel"] = audit_run(s)
        out.mkdir(parents=True, exist_ok=True)
        (out / "config.json").write_text(cfg.model_dump_json(indent=1))
        res.trips.to_parquet(out / "trips.parquet")
        if keep_steps:
            res.steps.to_parquet(out / "steps.parquet")
        (out / "summary.json").write_text(json.dumps(s, indent=1, default=float))
        return s
    except Exception as exc:  # never hide failures: they are recorded as results too
        out.mkdir(parents=True, exist_ok=True)
        err = {"run_id": run_id(cfg), "group": group, "error": repr(exc), "traceback": traceback.format_exc()}
        (out / "error.json").write_text(json.dumps(err, indent=1))
        return err


def _worker(args):
    return run_one(*args)


def run_many(cfgs: list[ExperimentConfig], group: str, workers: int | None = None,
             keep_steps: bool = True, progress=None) -> list[dict]:
    workers = workers or max(1, (os.cpu_count() or 2) - 1)
    jobs = [(c.model_dump_json(), group, keep_steps) for c in cfgs]
    out = []
    if workers == 1:
        for j in jobs:
            out.append(_worker(j))
            if progress:
                progress(len(out), len(jobs), out[-1])
        return out
    ctx = mp.get_context("spawn")
    with ctx.Pool(workers, maxtasksperchild=4) as pool:
        for r in pool.imap_unordered(_worker, jobs):
            out.append(r)
            if progress:
                progress(len(out), len(jobs), r)
    return out


def load_group(group: str) -> list[dict]:
    d = RESULTS / group
    out = []
    for p in sorted(d.glob("*/summary.json")):
        out.append(json.loads(p.read_text()))
    return out


def trips_of(group: str, rid: str):
    import pandas as pd
    return pd.read_parquet(RESULTS / group / rid / "trips.parquet")


def results_dir(group: str) -> Path:
    return RESULTS / group
