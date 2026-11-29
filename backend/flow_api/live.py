"""Live dual-reality session: Reality A (conventional, P0) and Reality B (FLOW policy) run
in lockstep in one thread over two TraCI connections. Both share the identical trip file.

Simulation speed and rendering are decoupled: the sim thread steps as fast as the requested
speed factor allows; WebSocket clients receive the latest frame at a fixed rate.
"""
from __future__ import annotations

import threading
import time
from collections import deque

import numpy as np

from flow.config import ExperimentConfig
from flow.sim.engine import Reality


class LiveSession:
    def __init__(self):
        self.lock = threading.RLock()
        self.thread: threading.Thread | None = None
        self.realities: dict[str, Reality] = {}
        self.cfgs: dict[str, ExperimentConfig] = {}
        self.state = "idle"           # idle | running | paused | finished | error
        self.speed = 10.0             # simulated seconds per wall second (0 = as fast as possible)
        self.error: str | None = None
        self.heat: dict[str, deque] = {}
        self.frame_cache: dict | None = None
        self._stop = threading.Event()
        self.wall_start = 0.0

    # ----------------------------------------------------------------- control
    def start(self, cfg: ExperimentConfig, dual: bool = True, conventional_policy: str = "P0") -> dict:
        self.reset()
        with self.lock:
            cfg_b = cfg
            self.cfgs = {"B": cfg_b}
            if dual:
                cfg_a = cfg.model_copy(update={"policy": conventional_policy, "adoption": 0.0, "name": cfg.name + "_A"})
                assert cfg_a.demand_hash() == cfg_b.demand_hash()   # identical population
                self.cfgs = {"A": cfg_a, "B": cfg_b}
            self.realities = {k: Reality(c, label=k, backend="traci", record_steps=True) for k, c in self.cfgs.items()}
            for r in self.realities.values():
                r.start()
            self.heat = {k: deque(maxlen=720) for k in self.realities}
            self.state = "running"
            self.error = None
            self._stop.clear()
            self.wall_start = time.time()
            self.thread = threading.Thread(target=self._loop, daemon=True)
            self.thread.start()
        return self.status()

    def pause(self):
        with self.lock:
            if self.state == "running":
                self.state = "paused"
        return self.status()

    def resume(self):
        with self.lock:
            if self.state == "paused":
                self.state = "running"
        return self.status()

    def set_speed(self, speed: float):
        self.speed = max(0.0, float(speed))
        return self.status()

    def reset(self):
        self._stop.set()
        if self.thread and self.thread.is_alive():
            self.thread.join(timeout=10)
        with self.lock:
            for r in self.realities.values():
                r.close()
            self.realities, self.cfgs = {}, {}
            self.state, self.frame_cache = "idle", None
        return self.status()

    # ----------------------------------------------------------------- loop
    def _loop(self):
        last_heat = -1e9
        try:
            while not self._stop.is_set():
                if self.state != "running":
                    time.sleep(0.05)
                    continue
                t0 = time.time()
                with self.lock:
                    alive = [r.step() for r in self.realities.values()]
                    t = max(r.t for r in self.realities.values())
                    if t - last_heat >= 10:
                        last_heat = t
                        for k, r in self.realities.items():
                            if r.last_obs:
                                self.heat[k].append(self._heat_row(r))
                    self.frame_cache = None
                    if not any(alive):
                        self.state = "finished"
                if self.speed > 0:
                    step = next(iter(self.realities.values())).cfg.step_length
                    wait = step / self.speed - (time.time() - t0)
                    if wait > 0:
                        time.sleep(wait)
        except Exception as exc:  # surfaced in /status, never swallowed
            import traceback
            self.error = f"{exc!r}\n{traceback.format_exc()[-2000:]}"
            self.state = "error"

    @staticmethod
    def _heat_row(r: Reality) -> dict:
        row = {"t": r.t}
        for d, segs in r.last_obs.segments.items():
            row[d] = [[round(s.km0, 2), round(s.mean_speed, 2), s.n, round(s.limit, 2)] for s in segs]
        return row

    # ----------------------------------------------------------------- views
    def status(self) -> dict:
        with self.lock:
            return {"state": self.state, "speed": self.speed, "error": self.error,
                    "realities": {k: {"t": r.t, "policy": r.cfg.policy, "adoption": r.cfg.adoption,
                                      "acceptance": r.cfg.acceptance, "network": r.cfg.network,
                                      "seed": r.cfg.seed, "demand_hash": r.cfg.demand_hash()}
                                  for k, r in self.realities.items()},
                    "wall_elapsed_s": round(time.time() - self.wall_start, 1) if self.realities else 0}

    def frame(self) -> dict | None:
        with self.lock:
            if not self.realities:
                return None
            if self.frame_cache is None:
                out = {"type": "frame", "state": self.state, "realities": {}}
                for k, r in self.realities.items():
                    if not hasattr(r, "vdata"):
                        continue
                    f = r.frame()
                    f["metrics"] = r.steps[-1] if r.steps else {}
                    f["cumulative"] = self._cumulative(r)
                    out["realities"][k] = f
                self.frame_cache = out
            return self.frame_cache

    @staticmethod
    def _cumulative(r: Reality) -> dict:
        if not r.steps:
            return {}
        st = r.steps
        n_req = int(np.searchsorted(r.trips["depart"].values, r.t, side="right"))
        return {"requested": n_req, "departed": r.departed_total, "arrived": r.arrived_total,
                "lane_changes": sum(s["lane_changes"] for s in st),
                "hard_brakes": sum(s["hard_brakes"] for s in st),
                "emergency_brakes": sum(s["emergency_brakes"] for s in st),
                "co2_kg": sum(s["co2_g_s"] for s in st) * r.cfg.step_length / 1000,
                "teleports": sum(s["teleports"] for s in st), "collisions": sum(s["collisions"] for s in st),
                "recs_issued": r.counters["recs_issued"], "recs_accepted": r.counters["recs_accepted"],
                "recs_ignored": r.counters["recs_ignored"], "recs_rejected_safety": r.counters["recs_rejected_safety"],
                "recs_lost": r.counters["recs_lost"],
                "filter_rejections": dict(r.filter.rejections)}

    def vehicle(self, key: str, vid: str) -> dict | None:
        with self.lock:
            r = self.realities.get(key)
            return r.vehicle_detail(vid) if r else None

    def segments(self, key: str) -> dict | None:
        with self.lock:
            r = self.realities.get(key)
            if not r or not r.last_obs:
                return None
            return self._heat_row(r)

    def heatmap(self, key: str) -> list:
        with self.lock:
            return list(self.heat.get(key, []))

    def series(self, key: str, every: int = 4) -> list:
        with self.lock:
            r = self.realities.get(key)
            return r.steps[::every] if r else []
