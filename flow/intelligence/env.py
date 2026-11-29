"""NEURAL — Gymnasium environment over the real SUMO engine (strategic, zone-level control).

Hierarchy: the RL agent acts per motorway ZONE (≈ 4 km, per direction) every `decision_s`;
the tactical layer turns the zone action into individual speed advice for connected
vehicles; SENTINEL filters every recommendation. The agent never moves vehicles itself.

observation (per zone): mean speed / limit, density / 40, speed std / 10, share connected;
             global: vehicles waiting to enter / 100, ramp queue total / 50
action (per zone):      0 no advice · 1 advise 90 % · 2 advise 80 % · 3 advise 70 % of the limit
                        (only to connected vehicles faster than the advice; never below the speed
                        of traffic ahead — enforced by SENTINEL)
reward per decision:    −(vehicle-seconds in system incl. entry backlog during the interval)/1000
                        −0.05 × emergency-braking events   (safety itself is a hard constraint)
"""
from __future__ import annotations

import json
from pathlib import Path

import gymnasium as gym
import numpy as np

from flow.config import ExperimentConfig
from flow.intelligence.policies.heuristics import Policy
from flow.intelligence.types import Observation, Recommendation

RATIOS = [None, 0.9, 0.8, 0.7]


class ZoneSpeedPolicy(Policy):
    """Tactical layer for a zone-level action vector."""

    def __init__(self, zone_km: float, ref_km: float, name: str = "P5", use_ep: bool = False, use_mc: bool = False):
        super().__init__(name=name, use_ep=use_ep, use_mc=use_mc)
        self.zone_km = zone_km
        self.n_zones = max(1, int(np.ceil(ref_km / zone_km)))
        self.action = np.zeros(2 * self.n_zones, dtype=int)

    def zone(self, direction: str, km: float) -> int:
        z = min(self.n_zones - 1, max(0, int(km // self.zone_km)))
        return z + (self.n_zones if direction == "SB" else 0)

    def decide(self, obs: Observation) -> list[Recommendation]:
        recs = super().decide(obs) if (self.use_ep or self.use_mc) else []
        taken = {r.vid for r in recs}
        down = _downstream_speed(obs)
        for v in obs.vehicles.values():
            if not v.connected or not v.main or v.vid in taken:
                continue
            ratio = RATIOS[int(self.action[self.zone(v.dir, v.km)])]
            if ratio is None:
                continue
            adv = ratio * v.limit
            vd = down.get((v.dir, int(v.km // 0.5)))
            if vd is not None:
                adv = max(adv, vd)
            if v.speed > adv + 1.0:
                recs.append(Recommendation(v.vid, "speed", round(min(adv, v.limit), 2), "downstream_slowdown",
                                           self.name, obs.t, 30.0, 0.5, "zone speed harmonisation (learned)",
                                           {"downstream_speed": vd, "advised_mps": round(adv, 2),
                                            "zone": int(self.zone(v.dir, v.km))}))
        return recs


def _downstream_speed(obs: Observation, horizon_km: float = 2.0) -> dict:
    out = {}
    for d, segs in obs.segments.items():
        for i, s in enumerate(segs):
            ahead = [x.mean_speed for x in segs[i + 1:i + 1 + int(horizon_km / 0.5)] if x.n >= 3]
            out[(d, s.idx)] = min(ahead) if ahead else None
    return out


def zone_features(obs: Observation, pol: ZoneSpeedPolicy, pending: int) -> np.ndarray:
    Z = 2 * pol.n_zones
    acc = np.zeros((Z, 4))
    cnt = np.zeros(Z)
    for d, segs in obs.segments.items():
        for s in segs:
            z = pol.zone(d, (s.km0 + s.km1) / 2)
            acc[z, 0] += s.mean_speed / max(s.limit, 1)
            acc[z, 1] += s.density / 40
            acc[z, 2] += s.speed_std / 10
            cnt[z] += 1
    conn = np.zeros(Z)
    tot = np.zeros(Z)
    for v in obs.vehicles.values():
        if v.main:
            z = pol.zone(v.dir, v.km)
            tot[z] += 1
            conn[z] += v.connected
    acc[:, :3] /= np.maximum(cnt, 1)[:, None]
    acc[:, 3] = conn / np.maximum(tot, 1)
    g = np.array([pending / 100, sum(obs.ramp_queues.values()) / 50])
    return np.concatenate([acc.ravel(), g]).astype(np.float32)


class FlowEnv(gym.Env):
    metadata = {"render_modes": []}

    def __init__(self, base: ExperimentConfig, seeds: list[int], decision_s: float = 30.0, zone_km: float = 4.0):
        from flow.sim.engine import net_info

        self.base, self.seeds, self.decision_s, self.zone_km = base, list(seeds), decision_s, zone_km
        ref = net_info(base.network).topo["reference_line_km"]
        self.pol = ZoneSpeedPolicy(zone_km, ref)
        Z = 2 * self.pol.n_zones
        self.observation_space = gym.spaces.Box(-1, 10, shape=(Z * 4 + 2,), dtype=np.float32)
        self.action_space = gym.spaces.MultiDiscrete([len(RATIOS)] * Z)
        self.k = 0
        self.real = None

    def reset(self, *, seed=None, options=None):
        from flow.sim.engine import Reality

        super().reset(seed=seed)
        if self.real is not None:
            self.real.close()
        s = self.seeds[self.k % len(self.seeds)]
        self.k += 1
        cfg = self.base.model_copy(update={"seed": s, "policy": "P5"})
        self.pol = ZoneSpeedPolicy(self.zone_km, self.real_ref(), use_ep=False, use_mc=False)
        self.real = Reality(cfg, label="env", backend="libsumo", record_steps=True, policy_override=self.pol)
        self.real.start()
        for _ in range(4):
            self.real.step()
        return self._obs(), {"seed": s}

    def real_ref(self):
        from flow.sim.engine import net_info
        return net_info(self.base.network).topo["reference_line_km"]

    def _obs(self):
        o = self.real.last_obs or self.real.observe()
        pend = self.real.steps[-1]["pending"] if self.real.steps else 0
        return zone_features(o, self.pol, pend)

    def step(self, action):
        self.pol.action = np.asarray(action, dtype=int)
        n = int(self.decision_s / self.base.step_length)
        veh_s, emerg = 0.0, 0
        alive = True
        for _ in range(n):
            alive = self.real.step()
            m = self.real.steps[-1]
            veh_s += (m["active"] + m["pending"]) * self.base.step_length
            emerg += m["emergency_brakes"]
            if not alive:
                break
        reward = -veh_s / 1000.0 - 0.05 * emerg
        terminated = not alive
        info = {}
        if terminated:
            self.real.close()                     # flush SUMO tripinfo before parsing
            info["summary"] = self.real.result().summary()
            self.real = None
            return np.zeros(self.observation_space.shape, np.float32), reward, True, False, info
        return self._obs(), reward, False, False, info

    def close(self):
        if self.real is not None:
            self.real.close()


class PPOPolicy(ZoneSpeedPolicy):
    """P5 from a PPO checkpoint, usable by the normal engine."""

    def __init__(self, path: Path, meta: dict):
        from stable_baselines3 import PPO
        from flow.sim.engine import net_info

        ref = net_info(meta["network"]).topo["reference_line_km"]
        super().__init__(meta.get("zone_km", 4.0), ref)
        self.model = PPO.load(str(path), device="cpu")
        self.decision_s = meta.get("decision_s", 30.0)
        self.next_t = 0.0
        self.pending_hint = 0

    def decide(self, obs: Observation):
        if obs.t >= self.next_t:
            self.next_t = obs.t + self.decision_s
            x = zone_features(obs, self, self.pending_hint)
            self.action, _ = self.model.predict(x, deterministic=True)
        return super().decide(obs)


def write_meta(ck: Path, base: ExperimentConfig, decision_s: float, zone_km: float, extra: dict) -> None:
    (ck / "policy.json").write_text(json.dumps({"kind": "ppo", "network": base.network, "decision_s": decision_s,
                                                "zone_km": zone_km, "adoption_trained": base.adoption, **extra},
                                               indent=1, default=float))
