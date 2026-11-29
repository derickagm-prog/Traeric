"""FLUX — Reproducible synthetic demand over the real network interfaces.

PROVENANCE: synthetic. The OD matrix is a gravity model over interfaces that are really
connected in the network (``od_pairs`` in interfaces.json) — never random coordinates.

Reproducibility contract
------------------------
Independent random streams are spawned from the experiment seed:
  0 arrivals · 1 OD choice · 2 vehicle class/profile · 3 connectivity draw · 4 acceptance draws
The trip list (ids, requested departure, origin, destination, class, profile) depends only on
``ExperimentConfig.demand_key()``. Adoption/acceptance/policy do NOT change it. A vehicle is
connected iff its fixed uniform draw ``u_connect < adoption``, so connected sets are nested
across adoption levels (the 10% users are a subset of the 25% users).
"""
from __future__ import annotations

import json
import math
from dataclasses import asdict, dataclass
from pathlib import Path

import numpy as np

from flow.config import ExperimentConfig
from flow.human.profiles import load_catalog
from flow.paths import NETWORKS


@dataclass
class Trip:
    id: str
    depart: float            # requested departure time [s] (never altered by any policy)
    origin: str              # interface id
    destination: str
    from_edge: str
    to_edge: str
    od_km: float
    vclass: str
    profile: str
    vtype: str
    u_connect: float
    u_accept_seed: int
    direction: str


def load_topology(network: str) -> dict:
    return json.loads((NETWORKS / network / "interfaces.json").read_text())


def od_weights(topo: dict, cfg: ExperimentConfig) -> tuple[list[dict], np.ndarray]:
    dm = cfg.demand
    entries = {e["id"]: e for e in topo["entries"]}
    exits = {e["id"]: e for e in topo["exits"]}
    pairs, w = [], []
    for p in topo["od_pairs"]:
        if p["km"] < dm.min_trip_km:
            continue
        o, d = entries[p["from"]], exits[p["to"]]
        wo = dm.origin_weights.get(o["id"], dm.boundary_weight if o["kind"] == "boundary" else 1.0)
        wd = dm.destination_weights.get(d["id"], dm.boundary_weight if d["kind"] == "boundary" else 1.0)
        wdir = dm.direction_multipliers.get(o.get("dir", ""), 1.0)
        weight = wo * wd * wdir * math.exp(-p["km"] / max(dm.distance_decay_km, 0.1))
        if weight > 0:
            pairs.append({**p, "dir": o.get("dir", "")})
            w.append(weight)
    if not pairs:
        raise ValueError("no feasible OD pairs for this configuration")
    w = np.asarray(w, dtype=float)
    return pairs, w / w.sum()


def arrival_times(cfg: ExperimentConfig, rng: np.random.Generator) -> np.ndarray:
    dm = cfg.demand
    T = cfg.duration_s
    lam = lambda t: dm.rate_veh_s * dm.multiplier(dm.start_hour + t / 3600.0)  # noqa: E731
    if dm.arrival == "constant":
        out, t, acc = [], 0.0, 0.0
        step = 0.1
        while t < T:   # integrate the rate; emit one vehicle every unit of accumulated demand
            acc += lam(t) * step
            while acc >= 1.0:
                out.append(t)
                acc -= 1.0
            t += step
        return np.round(np.asarray(out), 2)
    # Non-homogeneous Poisson via thinning (Lewis & Shedler 1979).
    # piecewise-constant hourly rate -> the max over a 60 s grid is the exact supremum
    lam_max = max(lam(t) for t in np.arange(0.0, T + 60.0, 60.0)) + 1e-9
    out, t = [], 0.0
    while True:
        t += rng.exponential(1.0 / lam_max)
        if t >= T:
            break
        if rng.random() <= lam(t) / lam_max:
            out.append(t)
    return np.round(np.asarray(out), 2)


def generate_trips(cfg: ExperimentConfig, topo: dict | None = None) -> list[Trip]:
    topo = topo or load_topology(cfg.network)
    cat = load_catalog()
    ss = np.random.SeedSequence(cfg.seed)
    r_arr, r_od, r_veh, r_conn, r_acc = (np.random.default_rng(s) for s in ss.spawn(5))
    times = arrival_times(cfg, r_arr)
    pairs, probs = od_weights(topo, cfg)
    entries = {e["id"]: e for e in topo["entries"]}
    exits = {e["id"]: e for e in topo["exits"]}
    cmix = cfg.class_mix or cat.default_class_mix
    pmix = cfg.profile_mix or cat.default_profile_mix
    cnames, cp = list(cmix), np.array(list(cmix.values()), float)
    pnames, pp = list(pmix), np.array(list(pmix.values()), float)
    cp, pp = cp / cp.sum(), pp / pp.sum()
    n = len(times)
    od_idx = r_od.choice(len(pairs), size=n, p=probs)
    cls_idx = r_veh.choice(len(cnames), size=n, p=cp)
    prof_idx = r_veh.choice(len(pnames), size=n, p=pp)
    u_conn = r_conn.random(n)
    acc_seeds = r_acc.integers(0, 2**31 - 1, size=n)
    trips = []
    for i in range(n):
        p = pairs[od_idx[i]]
        c = cnames[cls_idx[i]]
        prof = "commercial" if c == "truck" else pnames[prof_idx[i]]
        trips.append(Trip(
            id=f"v{i:06d}", depart=float(times[i]), origin=p["from"], destination=p["to"],
            from_edge=entries[p["from"]]["edge"], to_edge=exits[p["to"]]["edge"], od_km=p["km"],
            vclass=c, profile=prof, vtype=cat.type_id(c, prof), u_connect=float(u_conn[i]),
            u_accept_seed=int(acc_seeds[i]), direction=p["dir"]))
    return trips


def write_routes(trips: list[Trip], path: Path, step_length: float) -> None:
    cat = load_catalog()
    lines = ['<?xml version="1.0" encoding="UTF-8"?>',
             "<!-- FLOW synthetic demand (PROVENANCE: synthetic). Generated by flow.sim.demand -->",
             "<routes>", cat.vtypes_xml(step_length)]
    for t in trips:
        lines.append(f'    <trip id="{t.id}" type="{t.vtype}" depart="{t.depart:.2f}" from="{t.from_edge}" '
                     f'to="{t.to_edge}" departLane="best" departSpeed="max" departPos="base"/>')
    lines.append("</routes>")
    path.parent.mkdir(parents=True, exist_ok=True)
    path.write_text("\n".join(lines))


def trips_table(trips: list[Trip]):
    import pandas as pd

    return pd.DataFrame([asdict(t) for t in trips])
