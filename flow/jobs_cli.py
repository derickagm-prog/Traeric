"""Entry point used by backend job processes: python -m flow.jobs_cli <kind> <job_dir>"""
from __future__ import annotations

import json
import sys
from pathlib import Path


def main() -> None:
    kind, job_dir = sys.argv[1], Path(sys.argv[2])
    payload = json.loads((job_dir / "payload.json").read_text())
    from backend.flow_api.jobs import update_status

    update_status(job_dir, state="running")
    try:
        if kind == "benchmark":
            from flow.experiments.benchmark import run_benchmark
            out = run_benchmark(payload, job_dir=job_dir)
        elif kind == "learning":
            from flow.intelligence.learning_lab import run_learning_lab
            out = run_learning_lab(payload, job_dir=job_dir)
        elif kind == "ppo":
            from flow.intelligence.train_ppo import train_ppo
            out = train_ppo(payload, job_dir=job_dir)
        else:
            raise ValueError(kind)
        update_status(job_dir, state="finished", result=out)
    except Exception as exc:
        import traceback
        update_status(job_dir, state="failed", error=repr(exc), traceback=traceback.format_exc()[-3000:])
        raise


if __name__ == "__main__":
    main()
