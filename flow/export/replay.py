"""Record a real SUMO run as a compact binary replay for static viewing (e.g. a shared web page).

Nothing is synthesised for display: every vehicle position, speed and flag in the file is the
state SUMO reported at that simulation time. Frames are sampled every `every_s` seconds.

Binary layout (little endian), one file per reality:
  header: magic "FLRP", uint16 version=1, uint32 n_frames, float64 lon0, lat0, lon1, lat1
  per frame: float32 t, uint32 n, then n records of
             uint16 vehicle index, uint16 x, uint16 y (quantised over the bbox), uint8 speed*4 (m/s),
             uint8 flags (bit0 connected, bit1 acting on accepted advice)
A JSON sidecar holds per-frame metrics and the vehicle table (origin, destination, profile, class).
"""
from __future__ import annotations

import json
import struct
import sys
from pathlib import Path

import numpy as np

from flow.config import ExperimentConfig


def record(cfg: ExperimentConfig, out: Path, every_s: float, t_max: float, bbox: tuple) -> dict:
    from flow.sim.engine import Reality

    lon0, lat0, lon1, lat1 = bbox
    r = Reality(cfg, label=cfg.policy, backend="libsumo", record_steps=True)
    r.start()
    frames, metrics = [], []
    vid_index: dict[str, int] = {}
    next_t = 0.0
    try:
        while r.step() and r.t <= t_max:
            if r.t + 1e-9 < next_t:
                continue
            next_t = r.t + every_s
            f = r.frame()
            pos = np.asarray(f["pos"], float).reshape(-1, 2)
            idx = np.array([vid_index.setdefault(v, len(vid_index)) for v in f["ids"]], np.uint16)
            x = np.clip((pos[:, 0] - lon0) / (lon1 - lon0) * 65535, 0, 65535).astype(np.uint16) if len(pos) else np.zeros(0, np.uint16)
            y = np.clip((pos[:, 1] - lat0) / (lat1 - lat0) * 65535, 0, 65535).astype(np.uint16) if len(pos) else np.zeros(0, np.uint16)
            sp = np.clip(np.asarray(f["speed"]) * 4, 0, 255).astype(np.uint8)
            fl = np.asarray(f["flags"], np.uint8)
            rec = np.zeros(len(idx), dtype=[("i", "<u2"), ("x", "<u2"), ("y", "<u2"), ("s", "u1"), ("f", "u1")])
            rec["i"], rec["x"], rec["y"], rec["s"], rec["f"] = idx, x, y, sp, fl
            frames.append((r.t, rec.tobytes(), len(idx)))
            m = r.steps[-1]
            metrics.append({k: ((round(m[k], 3) if m[k] == m[k] else None) if isinstance(m[k], float) else m[k]) for k in
                            ("t", "active", "pending", "arrived_total", "departed_total", "mean_speed",
                             "congested_km", "recs_issued", "recs_accepted", "connected_active")}
                           | {"hard_brakes_cum": int(sum(s["hard_brakes"] for s in r.steps)),
                              "emergency_cum": int(sum(s["emergency_brakes"] for s in r.steps)),
                              "lane_changes_cum": int(sum(s["lane_changes"] for s in r.steps))})
    finally:
        r.close()
    with open(out.with_suffix(".bin"), "wb") as fh:
        fh.write(b"FLRP" + struct.pack("<HI4d", 1, len(frames), lon0, lat0, lon1, lat1))
        for t, b, n in frames:
            fh.write(struct.pack("<fI", t, n))
            fh.write(b)
    trips = r.trip_rec
    ent, ex = r.ni.entries, r.ni.exits
    vehicles = [None] * len(vid_index)
    for v, i in vid_index.items():
        tr = trips[v]
        vehicles[i] = [v, ent[tr.origin]["name"], ex[tr.destination]["name"], tr.profile, tr.vclass,
                       round(float(tr.depart), 1)]
    side = {"policy": cfg.policy, "adoption": cfg.adoption, "seed": cfg.seed, "every_s": every_s,
            "config": json.loads(cfg.model_dump_json()), "metrics": metrics, "vehicles": vehicles}
    out.with_suffix(".json").write_text(json.dumps(side, separators=(",", ":")))
    return {"frames": len(frames), "vehicles": len(vid_index)}


if __name__ == "__main__":
    cfg = ExperimentConfig.model_validate_json(Path(sys.argv[1]).read_text())
    bbox = tuple(map(float, sys.argv[4].split(",")))
    print(record(cfg, Path(sys.argv[2]), float(sys.argv[3]), float(sys.argv[5]), bbox))
