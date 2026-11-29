"""FLUX — SUMO stepping engine for one "reality".

One ``Reality`` = one SUMO process driven through libsumo (fastest, one per OS process) or
TraCI (several per process, used by the live dual-reality server). The engine:

* loads the scenario (real network + synthetic trips),
* steps SUMO, reads every vehicle through subscriptions,
* aggregates per-segment observations for the policies,
* runs the recommendation pipeline
      policy → comms (loss, latency) → SENTINEL filter → driver acceptance → reaction delay → actuation
  where actuation uses SUMO's own safe mechanisms (speed cap ramped at ≤ a_comf,
  changeLane which SUMO executes only when the gap is safe, headway tau),
* records metrics that come only from SUMO state, and per-trip outcomes from SUMO's tripinfo
  (including vehicles still en route and vehicles that never managed to enter).

Nothing in here removes vehicles or alters departures/destinations.
"""
from __future__ import annotations

import json
import math
import random
import shutil
import tempfile
import xml.etree.ElementTree as ET
from collections import defaultdict
from dataclasses import dataclass, field
from pathlib import Path

import numpy as np
import pandas as pd

from flow.config import ExperimentConfig
from flow.human.profiles import load_catalog
from flow.intelligence.policies.heuristics import make_policy
from flow.intelligence.types import Observation, Recommendation, SegmentObs, VehicleObs
from flow.paths import NETWORKS, SCENARIOS
from flow.safety.filter import SafetyFilter
from flow.sim.demand import generate_trips, load_topology, trips_table, write_routes

ENGINE_VERSION = 2   # 2: re-validation/cancellation of advice at actuation time (fixes libsumo crash)
SEG_KM = 0.5
A_COMF = 1.0          # m/s² comfortable deceleration used to ramp advised speed caps
HARD_BRAKE = -3.0     # m/s² (comfort boundary)


# --------------------------------------------------------------------------- network cache
@dataclass
class NetInfo:
    name: str
    net_file: Path
    topo: dict
    edges: dict
    proj: object
    offset: tuple
    bins: dict           # dir -> (lanes[], limit[])
    n_bins: int
    exits: dict
    entries: dict
    merges: list

    def lonlat(self, xy: np.ndarray) -> np.ndarray:
        if len(xy) == 0:
            return xy
        lon, lat = self.proj(xy[:, 0] - self.offset[0], xy[:, 1] - self.offset[1], inverse=True)
        return np.column_stack([lon, lat])


_NETS: dict[str, NetInfo] = {}


def net_info(name: str) -> NetInfo:
    if name in _NETS:
        return _NETS[name]
    import pyproj

    net_file = NETWORKS / name / f"{name}.net.xml"
    topo = load_topology(name)
    loc = None
    for _, el in ET.iterparse(net_file, events=("start",)):
        if el.tag == "location":
            loc = el.attrib
            break
    off = tuple(float(v) for v in loc["netOffset"].split(","))
    proj = pyproj.Proj(loc["projParameter"])
    edges = topo["edges"]
    n_bins = int(math.ceil(topo["reference_line_km"] / SEG_KM)) + 1
    bins = {}
    for d in ("NB", "SB"):
        lanes = np.zeros(n_bins)
        limit_num = np.zeros(n_bins)
        for e in edges.values():
            if not e["main"] or e["dir"] != d:
                continue
            a, b = sorted((e["km_start"], e["km_end"]))
            for k in range(int(a // SEG_KM), int(b // SEG_KM) + 1):
                if k >= n_bins:
                    continue
                ov = max(0.0, min(b, (k + 1) * SEG_KM) - max(a, k * SEG_KM))
                lanes[k] += ov * e["lanes"] / SEG_KM
                limit_num[k] += ov * e["lanes"] * e["speed"]
        limit = np.where(lanes > 0, limit_num / np.maximum(lanes * SEG_KM, 1e-9), 0.0)
        bins[d] = (lanes, limit)
    exits = {x["id"]: x for x in topo["exits"]}
    entries = {x["id"]: x for x in topo["entries"]}
    merges = [{"entry": e["id"], "dir": e["dir"], "km": e["merge_km"], "edge": e["merge_edge"]}
              for e in topo["entries"] if e.get("merge_km") is not None]
    ni = NetInfo(name, net_file, topo, edges, proj, off, bins, n_bins, exits, entries, merges)
    _NETS[name] = ni
    return ni


def prepare_scenario(cfg: ExperimentConfig) -> tuple[Path, pd.DataFrame]:
    """Routes + trip table, cached by demand hash so A and B share the exact same file."""
    d = SCENARIOS / cfg.network / cfg.demand_hash()
    rou, tab = d / "routes.rou.xml", d / "trips.parquet"
    if not (rou.exists() and tab.exists()):
        trips = generate_trips(cfg)
        write_routes(trips, rou, cfg.step_length)
        trips_table(trips).to_parquet(tab)
        (d / "demand_key.json").write_text(json.dumps(cfg.demand_key(), indent=1))
    return rou, pd.read_parquet(tab)


# --------------------------------------------------------------------------- reality
@dataclass
class RecState:
    rec: Recommendation
    status: str            # issued | delivered | accepted | ignored | lost | acting | expired
    deliver_t: float
    act_t: float | None = None
    text: str = ""


@dataclass
class Reality:
    cfg: ExperimentConfig
    label: str = "A"
    backend: str = "libsumo"
    out_dir: Path | None = None
    record_steps: bool = True
    policy_override: object = None

    t: float = 0.0
    finished: bool = False
    steps: list = field(default_factory=list)

    # ------------------------------------------------------------------ lifecycle
    def start(self) -> None:
        import traci.constants as tc

        self.tc = tc
        self.ni = net_info(self.cfg.network)
        self.routes, self.trips = prepare_scenario(self.cfg)
        self.trip_rec = {r.id: r for r in self.trips.itertuples(index=False)}
        self.catalog = load_catalog()
        self.policy = self.policy_override or make_policy(self.cfg.policy, self.cfg.policy_params)
        self.policy.reset()
        self.filter = SafetyFilter()
        self.rng = random.Random(self.cfg.seed * 7919 + 17)
        self.tmp = Path(tempfile.mkdtemp(prefix=f"flow_{self.label}_"))
        self.tripinfo = self.tmp / "tripinfo.xml"
        cmd = ["sumo", "-n", str(self.ni.net_file), "-r", str(self.routes),
               "--step-length", str(self.cfg.step_length),
               "--seed", str(self.cfg.sumo_seed if self.cfg.sumo_seed is not None else self.cfg.seed),
               "--tripinfo-output", str(self.tripinfo), "--tripinfo-output.write-unfinished", "true",
               "--tripinfo-output.write-undeparted", "true", "--device.emissions.probability", "1",
               "--collision.action", "warn", "--time-to-teleport", "300",
               "--no-step-log", "true", "--no-warnings", "true", "--duration-log.disable", "true",
               "--end", str(self.cfg.duration_s + self.cfg.cooldown_s)]
        if self.backend == "libsumo":
            import libsumo as conn
            conn.start(cmd)
        else:
            import traci
            traci.start(cmd, label=f"flow_{self.label}_{id(self)}")
            conn = traci.getConnection(f"flow_{self.label}_{id(self)}")
        self.conn = conn
        self.sub_vars = [tc.VAR_ROAD_ID, tc.VAR_LANE_INDEX, tc.VAR_LANEPOSITION, tc.VAR_SPEED,
                         tc.VAR_ACCELERATION, tc.VAR_POSITION, tc.VAR_ANGLE, tc.VAR_CO2EMISSION,
                         tc.VAR_FUELCONSUMPTION]
        self.vdata: dict[str, dict] = {}
        self.prev_lane: dict[str, tuple] = {}
        self.braking: set[str] = set()
        self.emerg_thr: dict[str, float] = {}
        self.seen_collisions: set = set()
        self.trip_stats = defaultdict(lambda: {"lane_changes": 0, "hard_brakes": 0, "emergency_brakes": 0, "recs": 0,
                                               "recs_accepted": 0, "recs_ignored": 0})
        self.pending_recs: list[RecState] = []
        self.active: dict[str, RecState] = {}
        self.speed_caps: dict[str, list] = {}   # vid -> [target, cap, expire_t, applied?]
        self.tau_mod: dict[str, float] = {}     # vid -> expire_t
        self.counters = defaultdict(int)
        self.closed_lanes: dict[str, list] = {}
        self.incidents_active: set[int] = set()
        self.last_obs: Observation | None = None
        self.arrived_total = 0
        self.departed_total = 0
        self.lane_len: dict[str, float] = {}
        self.next_control = 0.0

    def close(self) -> None:
        try:
            self.conn.close()
        except Exception:
            pass

    # ------------------------------------------------------------------ main loop
    def step(self) -> bool:
        if self.finished:
            return False
        conn, tc, dt = self.conn, self.tc, self.cfg.step_length
        conn.simulationStep()
        self.t = conn.simulation.getTime()
        departed = conn.simulation.getDepartedIDList()
        arrived = conn.simulation.getArrivedIDList()
        for vid in departed:
            conn.vehicle.subscribe(vid, self.sub_vars)
        self.departed_total += len(departed)
        self.arrived_total += len(arrived)
        for vid in arrived:
            self._forget(vid)
        self.vdata = conn.vehicle.getAllSubscriptionResults()
        self._incidents()
        self._track_events()
        self._apply_speed_caps(dt)
        if self.t + 1e-9 >= self.next_control:
            self.next_control = self.t + self.cfg.control_interval_s
            obs = self.observe()
            self.last_obs = obs
            self._control(obs)
        self._process_pending()
        if self.record_steps:
            self.steps.append(self._step_metrics(len(departed), len(arrived)))
        end = self.cfg.duration_s + self.cfg.cooldown_s
        if self.t >= end or (self.t > self.cfg.duration_s and conn.simulation.getMinExpectedNumber() == 0):
            self.finished = True
        return not self.finished

    def run(self) -> "RunResult":
        self.start()
        try:
            while self.step():
                pass
        finally:
            self.close()
        return self.result()

    # ------------------------------------------------------------------ observation
    def _veh_km(self, edge: str, pos: float) -> tuple[bool, str, float]:
        e = self.ni.edges.get(edge)
        if e is None:
            return False, "", float("nan")
        frac = min(max(pos / max(e["length"], 1e-6), 0.0), 1.0)
        return e["main"], e["dir"], e["km_start"] + frac * (e["km_end"] - e["km_start"])

    def observe(self) -> Observation:
        tc, ni = self.tc, self.ni
        vehicles: dict[str, VehicleObs] = {}
        acc = {d: [[] for _ in range(ni.n_bins)] for d in ("NB", "SB")}
        for vid, d in self.vdata.items():
            edge = d[tc.VAR_ROAD_ID]
            if edge.startswith(":"):
                continue
            main, direction, km = self._veh_km(edge, d[tc.VAR_LANEPOSITION])
            if not direction:
                continue
            tr = self.trip_rec[vid]
            connected = bool(tr.u_connect < self.cfg.adoption)
            ex = ni.exits.get(tr.destination, {})
            einfo = ni.edges[edge]
            vehicles[vid] = VehicleObs(
                vid=vid, edge=edge, lane=d[tc.VAR_LANE_INDEX], n_lanes=einfo["lanes"],
                pos=d[tc.VAR_LANEPOSITION], speed=d[tc.VAR_SPEED], accel=d[tc.VAR_ACCELERATION],
                limit=einfo["speed"], main=main, dir=direction, km=km, connected=connected,
                exit_km=ex.get("diverge_km"), destination=tr.destination)
            if main:
                k = int(km // SEG_KM)
                if 0 <= k < ni.n_bins:
                    acc[direction][k].append(d[tc.VAR_SPEED])
        segments: dict[str, list[SegmentObs]] = {}
        for direction in ("NB", "SB"):
            lanes, limit = ni.bins[direction]
            segs = []
            for k in range(ni.n_bins):
                if lanes[k] <= 0:
                    continue
                sp = acc[direction][k]
                n = len(sp)
                segs.append(SegmentObs(direction, k, k * SEG_KM, (k + 1) * SEG_KM, n, float(lanes[k]),
                                       float(np.mean(sp)) if n else float(limit[k]),
                                       float(np.std(sp)) if n > 1 else 0.0,
                                       n / (SEG_KM * lanes[k]), float(limit[k])))
            if direction == "SB":
                segs.reverse()      # order in travel direction
            segments[direction] = segs
        # ramp queues: vehicles on the entry edge + vehicles pending insertion there
        queues = defaultdict(int)
        edge_to_entry = {e["edge"]: e["id"] for e in ni.topo["entries"]}
        for vid, d in self.vdata.items():
            ent = edge_to_entry.get(d[tc.VAR_ROAD_ID])
            if ent:
                queues[ent] += 1
        pending_ids = self.conn.simulation.getPendingVehicles()
        for vid in pending_ids:
            try:
                queues[self.trip_rec[vid].origin] += 1
            except KeyError:
                pass
        # best lanes only where exit preparation can matter (connected & within window)
        window = getattr(self.policy, "p", {}).get("ep_window_km", 0) if hasattr(self.policy, "p") else 0
        for v in vehicles.values():
            if v.connected and v.main and v.exit_km is not None and window:
                dist = (v.exit_km - v.km) if v.dir == "NB" else (v.km - v.exit_km)
                if 0 <= dist <= window:
                    v.best_lane = self._best_lane(v)
        return Observation(self.t, vehicles, segments, dict(queues), ni.merges, self.cfg.adoption,
                           pending=len(pending_ids))

    def _best_lane(self, v: VehicleObs) -> int | None:
        try:
            bl = self.conn.vehicle.getBestLanes(v.vid)
        except Exception:
            return None
        if not bl:
            return None
        mx = max(b[1] for b in bl)
        cands = [int(b[0].rsplit("_", 1)[1]) for b in bl if b[1] >= mx - 1.0 and b[0].rsplit("_", 1)[0] == v.edge]
        if not cands:
            return None
        return min(cands, key=lambda i: abs(i - v.lane))

    # ------------------------------------------------------------------ recommendation pipeline
    def _control(self, obs: Observation) -> None:
        if self.cfg.adoption <= 0:
            return
        recs = self.policy.decide(obs)
        cm = self.cfg.comms
        for rec in recs:
            cur = self.active.get(rec.vid)
            # ignored/lost advice is not repeated either (no nagging; the system cannot know it was lost)
            if cur is not None and cur.status in ("issued", "accepted", "acting", "ignored", "lost") \
                    and cur.rec.kind == rec.kind:
                self.counters["recs_maintained"] += 1      # same advice still in force: not re-sent
                continue
            self.counters["recs_proposed"] += 1
            v = obs.vehicles.get(rec.vid)
            if v is None or not v.connected:
                self.counters["recs_rejected_not_connected"] += 1
                continue
            lane_len = self._lane_length(v.edge, v.lane)
            res = self.filter.check(
                rec, v, self.t, lane_allowed=lambda i, e=v.edge: f"{e}_{i}" not in self.closed_lanes,
                lane_length=lane_len, gps_error_m=cm.gps_error_m,
                downstream_speed=rec.context.get("downstream_speed"))
            if not res.ok:
                self.counters["recs_rejected_safety"] += 1
                continue
            self.counters["recs_issued"] += 1
            self.trip_stats[rec.vid]["recs"] += 1
            rec.context.setdefault("issued_edge", v.edge)
            rec.context.setdefault("issued_lane", v.lane)
            rec.id = f"{self.label}-{self.counters['recs_issued']:07d}"
            if self.rng.random() < cm.loss_prob:
                self.counters["recs_lost"] += 1
                self.active[rec.vid] = RecState(rec, "lost", self.t)
                continue
            st = RecState(rec, "issued", self.t + cm.latency_s)
            self.active[rec.vid] = st
            self.pending_recs.append(st)

    def _process_pending(self) -> None:
        keep = []
        for st in self.pending_recs:
            vid = st.rec.vid
            if vid not in self.vdata:
                continue
            if st.status == "issued" and self.t >= st.deliver_t:
                tr = self.trip_rec[vid]
                prof = self.catalog.profiles[tr.profile]
                # deterministic per (vehicle, recommendation) acceptance draw
                u = random.Random(int(tr.u_accept_seed) + self.trip_stats[vid]["recs"]).random()
                if u < prof.accept_prob * self.cfg.acceptance:
                    st.status, st.act_t = "accepted", self.t + prof.instruction_reaction
                    self.trip_stats[vid]["recs_accepted"] += 1
                    self.counters["recs_accepted"] += 1
                else:
                    st.status = "ignored"
                    self.trip_stats[vid]["recs_ignored"] += 1
                    self.counters["recs_ignored"] += 1
                    continue
            if st.status == "accepted" and self.t >= st.act_t:
                self._actuate(st)
                continue
            keep.append(st)
        self.pending_recs = keep
        # expire
        for vid, st in list(self.active.items()):
            if self.t > st.rec.issued_t + st.rec.valid_s + self.cfg.comms.latency_s + 10:
                st.status = "expired"
                del self.active[vid]

    def _still_valid(self, st: RecState) -> str | None:
        """Cancellation conditions checked when the driver is about to act (after latency + reaction).
        Lane advice is only meaningful on the edge/lane where it was issued."""
        rec = st.rec
        d = self.vdata.get(rec.vid)
        if d is None:
            return "vehicle_left"
        if rec.kind in ("lane", "merge_yield"):
            edge, lane = d[self.tc.VAR_ROAD_ID], d[self.tc.VAR_LANE_INDEX]
            if edge != rec.context.get("issued_edge") or lane != rec.context.get("issued_lane"):
                return "context_changed"
            if self._lane_length(edge, lane) - d[self.tc.VAR_LANEPOSITION] < self.filter.limits.min_dist_to_edge_end_m:
                return "too_close_to_junction"
            if f"{edge}_{int(rec.value)}" in self.closed_lanes:
                return "target_lane_closed"
        if rec.kind == "speed" and rec.value > self.ni.edges.get(d[self.tc.VAR_ROAD_ID], {}).get("speed", 1e9) + 1e-6:
            return "above_limit_of_current_edge"
        return None

    def _actuate(self, st: RecState) -> None:
        rec, conn, vid = st.rec, self.conn, st.rec.vid
        why = self._still_valid(st)
        if why is not None:
            st.status = "cancelled"
            self.counters["recs_cancelled"] += 1
            self.counters[f"recs_cancelled_{why}"] += 1
            return
        st.status = "acting"
        self.counters["recs_executed"] += 1
        try:
            if rec.kind == "speed":
                cur = self.vdata[vid][self.tc.VAR_SPEED]
                self.speed_caps[vid] = [rec.value, max(cur, rec.value), self.t + rec.valid_s]
            elif rec.kind in ("lane", "merge_yield"):
                conn.vehicle.changeLane(vid, int(rec.value), rec.valid_s)
            elif rec.kind == "gap":
                conn.vehicle.setTau(vid, rec.value)
                self.tau_mod[vid] = self.t + rec.valid_s
        except Exception:
            self.counters["actuation_errors"] += 1

    def _apply_speed_caps(self, dt: float) -> None:
        conn = self.conn
        for vid, cap in list(self.speed_caps.items()):
            if vid not in self.vdata:
                self.speed_caps.pop(vid, None)
                continue
            target, cur, exp = cap[0], cap[1], cap[2]
            if self.t >= exp:
                tr = self.trip_rec[vid]
                conn.vehicle.setMaxSpeed(vid, self.catalog.classes[tr.vclass].max_speed)
                del self.speed_caps[vid]
                continue
            new = max(target, cur - A_COMF * dt)   # ramp the cap: deceleration <= A_COMF
            if new != cur or len(cap) == 3:
                conn.vehicle.setMaxSpeed(vid, new)
                cap[1] = new
                if len(cap) == 3:
                    cap.append(True)
        for vid, exp in list(self.tau_mod.items()):
            if vid not in self.vdata:
                self.tau_mod.pop(vid, None)
            elif self.t >= exp:
                tr = self.trip_rec[vid]
                conn.vehicle.setTau(vid, self.catalog.profiles[tr.profile].tau)
                del self.tau_mod[vid]

    # ------------------------------------------------------------------ incidents
    def _incidents(self) -> None:
        for i, inc in enumerate(self.cfg.incidents):
            active = inc.start_s <= self.t < inc.end_s
            if active and i not in self.incidents_active:
                self.incidents_active.add(i)
                for lane_id in self._incident_lanes(inc):
                    self.closed_lanes[lane_id] = list(self.conn.lane.getAllowed(lane_id))
                    self.conn.lane.setAllowed(lane_id, ["authority"])
                self.counters["incidents_started"] += 1
            elif not active and i in self.incidents_active:
                self.incidents_active.discard(i)
                for lane_id in self._incident_lanes(inc):
                    allowed = self.closed_lanes.pop(lane_id, [])
                    self.conn.lane.setAllowed(lane_id, allowed)

    def _incident_lanes(self, inc) -> list[str]:
        edge = inc.edge
        if edge is None and inc.km is not None:
            for eid, e in self.ni.edges.items():
                lo, hi = sorted((e["km_start"], e["km_end"]))
                if e["main"] and e["dir"] == (inc.direction or "NB") and lo <= inc.km <= hi:
                    edge = eid
                    break
        if edge is None or edge not in self.ni.edges:
            return []
        n = self.ni.edges[edge]["lanes"]
        k = min(inc.lanes_closed, n - 1)    # always keep one lane open
        return [f"{edge}_{i}" for i in range(k)]

    def _lane_length(self, edge: str, lane: int) -> float:
        key = f"{edge}_{lane}"
        if key not in self.lane_len:
            try:
                self.lane_len[key] = self.conn.lane.getLength(key)
            except Exception:
                self.lane_len[key] = self.ni.edges[edge]["length"]
        return self.lane_len[key]

    # ------------------------------------------------------------------ metrics
    def _track_events(self) -> None:
        tc = self.tc
        self.step_lc = 0
        self.step_hard = 0
        self.step_emerg = 0
        for vid, d in self.vdata.items():
            key = (d[tc.VAR_ROAD_ID], d[tc.VAR_LANE_INDEX])
            prev = self.prev_lane.get(vid)
            if prev is not None and prev[0] == key[0] and prev[1] != key[1]:
                self.step_lc += 1
                self.trip_stats[vid]["lane_changes"] += 1
            self.prev_lane[vid] = key
            a = d[tc.VAR_ACCELERATION]
            if a <= HARD_BRAKE:
                if vid not in self.braking:
                    self.braking.add(vid)
                    self.step_hard += 1
                    self.trip_stats[vid]["hard_brakes"] += 1
                # emergency = harder than the vehicle's normal maximum deceleration (SUMO `decel`)
                if a < -(self.emerg_thr.get(vid) or self._emerg(vid)):
                    self.step_emerg += 1
                    self.trip_stats[vid]["emergency_brakes"] += 1
            elif vid in self.braking and a > HARD_BRAKE / 2:
                self.braking.discard(vid)

    def _new_collisions(self) -> int:
        """Unique collision events (a persisting overlap is counted once, not every step)."""
        n = 0
        for c in self.conn.simulation.getCollisions():
            key = (c.collider, c.victim)
            if key not in self.seen_collisions:
                self.seen_collisions.add(key)
                n += 1
        return n

    def _emerg(self, vid: str) -> float:
        thr = self.catalog.classes[self.trip_rec[vid].vclass].decel + 0.05
        self.emerg_thr[vid] = thr
        return thr

    def _forget(self, vid: str) -> None:
        self.emerg_thr.pop(vid, None)
        self.prev_lane.pop(vid, None)
        self.braking.discard(vid)
        self.speed_caps.pop(vid, None)
        self.tau_mod.pop(vid, None)
        self.active.pop(vid, None)

    def _step_metrics(self, n_dep: int, n_arr: int) -> dict:
        tc = self.tc
        sp = np.fromiter((d[tc.VAR_SPEED] for d in self.vdata.values()), float, len(self.vdata))
        co2 = sum(d[tc.VAR_CO2EMISSION] for d in self.vdata.values())       # mg/s
        fuel = sum(d[tc.VAR_FUELCONSUMPTION] for d in self.vdata.values())  # mg/s (SUMO ≥1.14)
        obs = self.last_obs
        cong_km, by_dir = 0.0, {}
        if obs is not None:
            for d, segs in obs.segments.items():
                main_sp = [s.mean_speed for s in segs if s.n > 0]
                by_dir[d] = float(np.mean(main_sp)) if main_sp else float("nan")
                cong_km += sum(SEG_KM for s in segs if s.n >= 3 and s.mean_speed < 0.5 * s.limit)
        pending = len(self.conn.simulation.getPendingVehicles())
        return {
            "t": self.t, "active": len(self.vdata), "pending": pending,
            "departed": n_dep, "arrived": n_arr,
            "departed_total": self.departed_total, "arrived_total": self.arrived_total,
            "mean_speed": float(sp.mean()) if len(sp) else float("nan"),
            "speed_std": float(sp.std()) if len(sp) else float("nan"),
            "mean_speed_nb": by_dir.get("NB", float("nan")), "mean_speed_sb": by_dir.get("SB", float("nan")),
            "congested_km": cong_km, "lane_changes": self.step_lc, "hard_brakes": self.step_hard,
            "emergency_brakes": self.step_emerg,
            "collisions": self._new_collisions(),
            "teleports": self.conn.simulation.getStartingTeleportNumber(),
            "co2_g_s": co2 / 1000.0, "fuel_g_s": fuel / 1000.0,
            "connected_active": sum(1 for v in (obs.vehicles.values() if obs else []) if v.connected),
            "recs_issued": self.counters["recs_issued"], "recs_accepted": self.counters["recs_accepted"],
            "recs_rejected_safety": self.counters["recs_rejected_safety"],
        }

    # ------------------------------------------------------------------ live snapshot (for the UI)
    def frame(self, max_vehicles: int = 20000) -> dict:
        tc = self.tc
        ids = list(self.vdata.keys())[:max_vehicles]
        if not ids:
            return {"t": self.t, "ids": [], "pos": [], "speed": [], "flags": []}
        xy = np.array([self.vdata[v][tc.VAR_POSITION] for v in ids])
        ll = self.ni.lonlat(xy)
        speed = [round(self.vdata[v][tc.VAR_SPEED], 2) for v in ids]
        flags = []
        conn_thr = self.cfg.adoption
        for v in ids:
            tr = self.trip_rec[v]
            f = 1 if tr.u_connect < conn_thr else 0
            st = self.active.get(v)
            if st is not None and st.status in ("accepted", "acting"):
                f |= 2
            flags.append(f)
        return {"t": self.t, "ids": ids, "pos": np.round(ll, 6).ravel().tolist(), "speed": speed,
                "angle": [round(self.vdata[v][tc.VAR_ANGLE], 1) for v in ids], "flags": flags}

    def vehicle_detail(self, vid: str) -> dict | None:
        tc = self.tc
        d = self.vdata.get(vid)
        if d is None:
            return None
        tr = self.trip_rec[vid]
        edge = d[tc.VAR_ROAD_ID]
        main, direction, km = self._veh_km(edge, d[tc.VAR_LANEPOSITION])
        exit_rec = self.ni.exits.get(tr.destination, {})
        dist_exit = None
        try:
            dist_exit = self.conn.vehicle.getDrivingDistance(vid, tr.to_edge, self.ni.edges[tr.to_edge]["length"])
        except Exception:
            pass
        st = self.active.get(vid)
        rec = None
        if st is not None:
            from flow.bridge.instructions import to_instruction
            rec = {**to_instruction(st.rec).__dict__, "status": st.status}
        prof = self.catalog.profiles[tr.profile]
        elapsed = self.t - tr.depart
        remaining = (dist_exit / max(d[tc.VAR_SPEED], 1.0)) if dist_exit is not None and dist_exit >= 0 else None
        lon, lat = self.ni.lonlat(np.array([d[tc.VAR_POSITION]]))[0]
        return {
            "id": vid, "origin": self.ni.entries[tr.origin]["name"], "origin_id": tr.origin,
            "destination": exit_rec.get("name", tr.destination), "destination_id": tr.destination,
            "edge": edge, "lane": d[tc.VAR_LANE_INDEX],
            "n_lanes": self.ni.edges.get(edge, {}).get("lanes"), "speed_mps": d[tc.VAR_SPEED],
            "limit_mps": self.ni.edges.get(edge, {}).get("speed"), "accel": d[tc.VAR_ACCELERATION],
            "lon": lon, "lat": lat, "dir": direction, "km": km,
            "requested_depart": tr.depart, "elapsed_s": elapsed, "distance_to_exit_m": dist_exit,
            "est_remaining_s": remaining, "vclass": tr.vclass, "profile": tr.profile,
            "connected": bool(tr.u_connect < self.cfg.adoption), "accept_prob": prof.accept_prob,
            "stats": dict(self.trip_stats[vid]), "recommendation": rec,
        }

    # ------------------------------------------------------------------ results
    def result(self) -> "RunResult":
        trips = parse_tripinfo(self.tripinfo, self.trips, self.t)
        st = pd.DataFrame(self.trip_stats).T if self.trip_stats else pd.DataFrame()
        if not st.empty:
            trips = trips.join(st, on="id")
        for c in ("lane_changes", "hard_brakes", "emergency_brakes", "recs", "recs_accepted", "recs_ignored"):
            if c not in trips:
                trips[c] = 0
            trips[c] = trips[c].fillna(0).astype(int)
        steps = pd.DataFrame(self.steps)
        audit = {"filter_rejections": dict(self.filter.rejections), "counters": dict(self.counters)}
        res = RunResult(self.cfg, self.label, steps, trips, audit, end_t=self.t)
        if self.out_dir:
            res.save(self.out_dir)
        shutil.rmtree(self.tmp, ignore_errors=True)
        return res


def parse_tripinfo(path: Path, trips: pd.DataFrame, end_t: float) -> pd.DataFrame:
    rows = {}
    for _, el in ET.iterparse(path, events=("end",)):
        if el.tag == "tripinfo":
            a = el.attrib
            em = el.find("emissions")
            rows[a["id"]] = {
                "actual_depart": float(a.get("depart", -1)), "depart_delay": float(a.get("departDelay", 0)),
                "arrival": float(a.get("arrival", -1)), "duration": float(a.get("duration", -1)),
                "route_length": float(a.get("routeLength", 0)), "waiting_time": float(a.get("waitingTime", 0)),
                "time_loss": float(a.get("timeLoss", 0)), "vaporized": a.get("vaporized", ""),
                "co2_g": float(em.get("CO2_abs", 0)) / 1000 if em is not None else 0.0,
                "fuel_g": float(em.get("fuel_abs", 0)) / 1000 if em is not None else 0.0,
            }
            el.clear()
    df = trips[["id", "depart", "origin", "destination", "od_km", "vclass", "profile", "u_connect", "direction"]].copy()
    info = pd.DataFrame.from_dict(rows, orient="index")
    df = df.join(info, on="id")
    df["status"] = np.where(df["arrival"] >= 0, "arrived",
                            np.where(df["actual_depart"] >= 0, "en_route", "not_inserted"))
    # Requested-departure-based system time; unfinished trips are censored at end_t (not dropped).
    df["system_time"] = np.where(df["status"] == "arrived", df["arrival"] - df["depart"], end_t - df["depart"])
    df["insertion_wait"] = np.where(df["actual_depart"] >= 0, df["actual_depart"] - df["depart"], end_t - df["depart"])
    df.loc[df["depart"] > end_t, "status"] = "not_requested_yet"
    return df


@dataclass
class RunResult:
    cfg: ExperimentConfig
    label: str
    steps: pd.DataFrame
    trips: pd.DataFrame
    audit: dict
    end_t: float

    def summary(self) -> dict:
        from flow.metrics.summary import summarize
        return summarize(self)

    def save(self, out: Path) -> None:
        out.mkdir(parents=True, exist_ok=True)
        (out / "config.json").write_text(self.cfg.model_dump_json(indent=1))
        self.steps.to_parquet(out / "steps.parquet")
        self.trips.to_parquet(out / "trips.parquet")
        (out / "summary.json").write_text(json.dumps(self.summary(), indent=1, default=float))
