"""Benchmarks: every policy × adoption level against P0 on the *same* scenarios (seeds).

payload = {
  "group": "bench_l1_v1", "base": {<ExperimentConfig fields>},
  "policies": ["P1","P2","P3","P4"], "adoptions": [0.1, 0.25, 0.5],
  "acceptances": [1.0], "split": "validation", "n_seeds": 5, "seed_offset": 0, "workers": 3
}
"""
from __future__ import annotations

import json
import os
from pathlib import Path

from flow.config import ExperimentConfig
from flow.experiments.runner import run_many
from flow.experiments.splits import seeds


def build_configs(payload: dict) -> list[ExperimentConfig]:
    base = ExperimentConfig.model_validate(payload.get("base", {}))
    ss = payload.get("seeds") or seeds(payload.get("split", "validation"), payload.get("n_seeds", 5),
                                       payload.get("seed_offset", 0))
    cfgs = []
    for s in ss:
        cfgs.append(base.model_copy(update={"seed": s, "policy": "P0", "adoption": 0.0, "acceptance": 1.0,
                                            "policy_params": {}, "name": f"{payload['group']}_P0"}))
        if payload.get("placebo", False):
            # same trips, no policy, different SUMO RNG seed -> null distribution of differences
            cfgs.append(base.model_copy(update={"seed": s, "policy": "P0", "adoption": 0.0, "acceptance": 1.0,
                                                "policy_params": {}, "sumo_seed": s + 50000,
                                                "name": f"{payload['group']}_P0placebo"}))
        for pol in payload.get("policies", ["P4"]):
            for a in payload.get("adoptions", [0.25]):
                for acc in payload.get("acceptances", [1.0]):
                    cfgs.append(base.model_copy(update={
                        "seed": s, "policy": pol, "adoption": a, "acceptance": acc,
                        "policy_params": payload.get("policy_params", {}).get(pol, base.policy_params),
                        "name": f"{payload['group']}_{pol}"}))
    return cfgs


def run_benchmark(payload: dict, job_dir: Path | None = None) -> dict:
    from flow.experiments.report import build_report

    group = payload["group"]
    cfgs = build_configs(payload)
    progress = None
    if job_dir is not None:
        from backend.flow_api.jobs import update_status

        def progress(done, total, last):
            update_status(job_dir, progress=done / total, done=done, total=total,
                          last=last.get("run_id"), last_error=last.get("error"))
    workers = payload.get("workers") or int(os.environ.get("FLOW_WORKERS") or 0) or None
    results = run_many(cfgs, group, workers=workers, keep_steps=payload.get("keep_steps", True), progress=progress)
    errors = [r for r in results if "error" in r]
    rep = build_report(group, payload)
    try:
        from flow.kb.store import KnowledgeBase
        KnowledgeBase().index_group(group, payload, rep)
    except Exception as exc:  # KB indexing must not hide benchmark results
        rep["kb_error"] = repr(exc)
    return {"group": group, "runs": len(results), "errors": len(errors), "report": rep.get("path")}


if __name__ == "__main__":
    import sys
    print(json.dumps(run_benchmark(json.loads(Path(sys.argv[1]).read_text())), indent=1))
