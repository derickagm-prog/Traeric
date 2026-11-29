"""Background jobs (benchmarks, Learning Lab) executed in separate OS processes so the API
and the live session stay responsive. Progress is persisted as JSON so it survives restarts."""
from __future__ import annotations

import json
import subprocess
import sys
import time
import uuid
from pathlib import Path

from flow.paths import ROOT

JOBS_DIR = ROOT / "experiments" / "jobs"


class JobManager:
    def __init__(self):
        JOBS_DIR.mkdir(parents=True, exist_ok=True)
        self.procs: dict[str, subprocess.Popen] = {}

    def submit(self, kind: str, payload: dict) -> dict:
        jid = f"{kind}-{time.strftime('%Y%m%d-%H%M%S')}-{uuid.uuid4().hex[:6]}"
        d = JOBS_DIR / jid
        d.mkdir(parents=True)
        (d / "payload.json").write_text(json.dumps(payload, indent=1))
        (d / "status.json").write_text(json.dumps({"id": jid, "kind": kind, "state": "queued",
                                                   "created": time.time()}))
        log = open(d / "log.txt", "w")
        self.procs[jid] = subprocess.Popen([sys.executable, "-m", "flow.jobs_cli", kind, str(d)],
                                           cwd=ROOT, stdout=log, stderr=subprocess.STDOUT)
        return self.status(jid)

    def status(self, jid: str) -> dict:
        d = JOBS_DIR / jid
        if not d.exists():
            return {"id": jid, "state": "unknown"}
        st = json.loads((d / "status.json").read_text())
        p = self.procs.get(jid)
        if p is not None and p.poll() is not None and st.get("state") in ("queued", "running"):
            st["state"] = "failed" if p.returncode else "finished"
            log = (d / "log.txt").read_text()[-3000:]
            st["log_tail"] = log
        return st

    def stop(self, jid: str) -> dict:
        (JOBS_DIR / jid / "STOP").touch()           # cooperative stop (checkpoint is kept)
        p = self.procs.get(jid)
        if p is not None and p.poll() is None:
            try:
                p.wait(timeout=20)
            except subprocess.TimeoutExpired:
                p.terminate()
        return self.status(jid)

    def list(self) -> list[dict]:
        out = []
        for d in sorted(JOBS_DIR.glob("*"), reverse=True)[:50]:
            if (d / "status.json").exists():
                out.append(self.status(d.name))
        return out


def update_status(job_dir: Path, **kw) -> None:
    p = job_dir / "status.json"
    st = json.loads(p.read_text())
    st.update(kw, updated=time.time())
    p.write_text(json.dumps(st, indent=1, default=float))


def stop_requested(job_dir: Path) -> bool:
    return (job_dir / "STOP").exists()
