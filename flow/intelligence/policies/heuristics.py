"""NEURAL — Rule-based cooperative policies P0–P4.

Hierarchical structure:
  1. strategic layer  — per motorway segment (≈500 m, per direction): detect bottlenecks,
     merge pressure, exit demand;
  2. tactical layer   — per connected vehicle: translate the segment decision into one
     Recommendation (speed / lane / gap / merge_yield);
  3. SENTINEL filter  — applied by the engine before actuation (not here).

Every policy only *recommends* to connected vehicles. Unconnected vehicles are untouched.
Parameters are plain dicts so Optuna / the Learning Lab can tune them (policy P5).
"""
from __future__ import annotations

from dataclasses import dataclass, field

from flow.intelligence.types import Observation, Recommendation, SegmentObs

DEFAULTS = {
    # P1 speed harmonisation (jam-absorption / dynamic speed advice)
    "sh_trigger_ratio": 0.65,     # downstream speed below this fraction of limit -> bottleneck
    "sh_horizon_km": 2.0,         # look-ahead distance
    "sh_margin_mps": 3.0,         # advised speed sits this far above the bottleneck speed at the horizon
    "sh_min_n": 3,                # min vehicles in a segment to trust its speed
    # P2 exit preparation
    "ep_window_km": 2.5,          # start preparing this far before the diverge
    "ep_min_km": 0.35,            # do not ask for manoeuvres in the last 350 m (too late; let SUMO handle)
    # P3 merge cooperation
    "mc_upstream_km": 0.8,        # mainline window upstream of a merge
    "mc_downstream_km": 0.1,
    "mc_queue_trigger": 2,        # ramp vehicles waiting before cooperating
    "mc_speed_drop_mps": 2.0,     # if no free lane to the left, open a gap by easing speed
    # gap (following distance) advice in dense, unstable flow
    "gap_density_trigger": 28.0,  # veh/km/lane
    "gap_std_trigger": 4.0,       # m/s speed std
    "gap_tau": 1.6,
    "valid_s": 20.0,
}


@dataclass
class Policy:
    name: str = "P0"
    params: dict = field(default_factory=dict)
    use_sh: bool = False
    use_ep: bool = False
    use_mc: bool = False
    use_gap: bool = False

    def __post_init__(self):
        self.p = {**DEFAULTS, **(self.params or {})}

    def reset(self) -> None:
        pass

    # ------------------------------------------------------------------ strategic layer
    def segment_targets(self, obs: Observation) -> dict[tuple[str, int], tuple[float, float, str]]:
        """(dir, seg_idx) -> (advised speed, downstream speed, explanation)."""
        p = self.p
        out = {}
        for d, segs in obs.segments.items():
            for i, s in enumerate(segs):
                best = None
                for j in range(i + 1, len(segs)):
                    sj = segs[j]
                    dist = abs((sj.km0 + sj.km1) / 2 - (s.km0 + s.km1) / 2)
                    if dist > p["sh_horizon_km"]:
                        break
                    if sj.n >= p["sh_min_n"] and sj.mean_speed < p["sh_trigger_ratio"] * sj.limit:
                        best = (sj, dist)
                        break
                if best is None:
                    continue
                sj, dist = best
                # linear speed profile from bottleneck speed (+margin) at the horizon up to the limit
                frac = min(1.0, dist / p["sh_horizon_km"])
                v_adv = sj.mean_speed + p["sh_margin_mps"] + frac * (s.limit - sj.mean_speed - p["sh_margin_mps"])
                v_adv = min(v_adv, s.limit)
                if v_adv < s.mean_speed - 0.5:
                    out[(d, i)] = (v_adv, sj.mean_speed,
                                   f"slowdown {sj.mean_speed * 3.6:.0f} km/h at km {sj.km0:.1f} ({dist:.1f} km ahead)")
        return out

    # ------------------------------------------------------------------ tactical layer
    def decide(self, obs: Observation) -> list[Recommendation]:
        if not (self.use_sh or self.use_ep or self.use_mc or self.use_gap):
            return []
        p, t = self.p, obs.t
        recs: dict[str, Recommendation] = {}
        seg_idx = _segment_index(obs.segments)
        targets = self.segment_targets(obs) if self.use_sh else {}
        merge_hot = [m for m in obs.merges if obs.ramp_queues.get(m["entry"], 0) >= p["mc_queue_trigger"]] \
            if self.use_mc else []

        for v in obs.vehicles.values():
            if not v.connected or not v.main:
                continue
            seg = seg_idx(v.dir, v.km)
            # Priority 1: exit preparation (a missed exit is a hard failure for the driver)
            if self.use_ep and v.exit_km is not None:
                dist = (v.exit_km - v.km) if v.dir == "NB" else (v.km - v.exit_km)
                if (p["ep_min_km"] <= dist <= p["ep_window_km"] and v.best_lane is not None
                        and v.best_lane != v.lane):
                    step = -1 if v.best_lane < v.lane else 1
                    recs[v.vid] = Recommendation(
                        v.vid, "lane", v.lane + step, "exit_preparation", self.name, t, p["valid_s"], 0.8,
                        "spreads exit lane changes upstream of the diverge",
                        {"dist_to_exit_km": round(dist, 2), "exit": v.destination, "target_lane": v.lane + step})
                    continue
            # Priority 2: merge cooperation
            if merge_hot:
                done = False
                for m in merge_hot:
                    if m["dir"] != v.dir:
                        continue
                    up = (m["km"] - v.km) if v.dir == "NB" else (v.km - m["km"])
                    if -p["mc_downstream_km"] <= up <= p["mc_upstream_km"] and v.lane == 0:
                        exiting_soon = v.exit_km is not None and abs(v.exit_km - v.km) < p["ep_window_km"]
                        if exiting_soon:
                            break
                        if v.n_lanes > 1:
                            recs[v.vid] = Recommendation(
                                v.vid, "merge_yield", v.lane + 1, "merge_cooperation", self.name, t, 12.0, 0.6,
                                "frees the right lane for merging traffic",
                                {"merge": m["entry"], "queue": obs.ramp_queues.get(m["entry"], 0),
                                 "target_lane": v.lane + 1})
                        else:
                            recs[v.vid] = Recommendation(
                                v.vid, "speed", min(v.limit, max(v.speed - p["mc_speed_drop_mps"], 0.0)), "merge_gap",
                                self.name, t, 10.0, 0.5, "opens a gap for a merging vehicle",
                                {"merge": m["entry"], "downstream_speed": None,
                                 "advised_mps": round(min(v.limit, max(v.speed - p["mc_speed_drop_mps"], 0.0)), 2)})
                        done = True
                        break
                if done:
                    continue
            # Priority 3: speed harmonisation
            if seg is not None and (v.dir, seg) in targets:
                v_adv, v_down, why = targets[(v.dir, seg)]
                if v.speed > v_adv + 1.0:
                    recs[v.vid] = Recommendation(
                        v.vid, "speed", round(v_adv, 2), "downstream_slowdown", self.name, t, p["valid_s"], 0.7,
                        "absorbs the braking wave before it reaches you", {"why": why, "downstream_speed": v_down,
                                                                         "advised_mps": round(v_adv, 2)})
                    continue
            # Priority 4: following-distance advice in dense unstable flow
            if self.use_gap and seg is not None:
                s: SegmentObs = obs.segments[v.dir][seg]
                if s.density > p["gap_density_trigger"] and s.speed_std > p["gap_std_trigger"]:
                    recs[v.vid] = Recommendation(
                        v.vid, "gap", p["gap_tau"], "unstable_dense_flow", self.name, t, p["valid_s"], 0.5,
                        "a steadier gap reduces stop-and-go",
                        {"density": round(s.density, 1), "speed_std": round(s.speed_std, 2)})
        return list(recs.values())


def _segment_index(segments: dict[str, list[SegmentObs]]):
    lookup = {}
    for d, segs in segments.items():
        lookup[d] = [(min(s.km0, s.km1), max(s.km0, s.km1), i) for i, s in enumerate(segs)]

    def f(direction: str, km: float):
        for lo, hi, i in lookup.get(direction, []):
            if lo <= km < hi:
                return i
        return None
    return f


def make_policy(name: str, params: dict | None = None) -> Policy:
    params = params or {}
    flags = {
        "P0": {},
        "P1": {"use_sh": True},
        "P2": {"use_ep": True},
        "P3": {"use_mc": True},
        "P4": {"use_sh": True, "use_ep": True, "use_mc": True, "use_gap": True},
    }
    if name == "P5":
        from flow.intelligence.policies.learned import load_learned_policy
        return load_learned_policy(params)
    # ablation support: explicit use_* flags in params override the preset
    f = {**flags[name], **{k: v for k, v in params.items() if k.startswith("use_")}}
    return Policy(name=name, params={k: v for k, v in params.items() if not k.startswith("use_")}, **f)
