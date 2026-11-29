"""FLOW command line.

  python -m flow.cli fetch-osm            # GEO: re-extract the corridor from OSM (rate limited)
  python -m flow.cli build-net [heft_l1 heft_l2]
  python -m flow.cli run   --network heft_l1 --policy P4 --adoption 0.25 --seed 1
  python -m flow.cli compare --network heft_l1 --policy P4 --adoption 0.25 --seed 1   # Reality A vs B
  python -m flow.cli benchmark experiments/benchmarks/<file>.json
  python -m flow.cli report <group>
  python -m flow.cli learn experiments/benchmarks/learning_<file>.json
  python -m flow.cli discover <group>
"""
from __future__ import annotations

import argparse
import json
import sys
from pathlib import Path


def _cfg(a):
    from flow.config import DemandConfig, ExperimentConfig
    return ExperimentConfig(
        name=a.name, network=a.network, seed=a.seed, duration_s=a.duration, cooldown_s=a.cooldown,
        demand=DemandConfig(rate_veh_s=a.rate, time_profile=a.profile, start_hour=a.hour),
        adoption=a.adoption, acceptance=a.acceptance, policy=a.policy)


def _common(p):
    p.add_argument("--name", default="cli")
    p.add_argument("--network", default="heft_l1")
    p.add_argument("--seed", type=int, default=1)
    p.add_argument("--duration", type=float, default=1800)
    p.add_argument("--cooldown", type=float, default=900)
    p.add_argument("--rate", type=float, default=2.0)
    p.add_argument("--profile", default="flat")
    p.add_argument("--hour", type=float, default=7.0)
    p.add_argument("--adoption", type=float, default=0.0)
    p.add_argument("--acceptance", type=float, default=1.0)
    p.add_argument("--policy", default="P0")


KEYS = ["trips", "mean_system_time_s", "mean_insertion_wait_s", "max_pending", "congested_km_h", "hard_brakes",
        "emergency_brakes", "lane_changes", "collisions", "teleports", "co2_kg", "wall_time_s", "sentinel"]


def main(argv=None) -> None:
    ap = argparse.ArgumentParser(prog="flow", description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    sub = ap.add_subparsers(dest="cmd", required=True)
    sub.add_parser("fetch-osm")
    b = sub.add_parser("build-net")
    b.add_argument("networks", nargs="*", default=["heft_l2", "heft_l1"])
    r = sub.add_parser("run")
    _common(r)
    c = sub.add_parser("compare")
    _common(c)
    c.add_argument("--workers", type=int, default=2)
    bm = sub.add_parser("benchmark")
    bm.add_argument("payload", type=Path)
    rp = sub.add_parser("report")
    rp.add_argument("group")
    ln = sub.add_parser("learn")
    ln.add_argument("payload", type=Path)
    ds = sub.add_parser("discover")
    ds.add_argument("group")
    a = ap.parse_args(argv)

    if a.cmd == "fetch-osm":
        from flow.geo.fetch_osm import main as fetch
        sys.argv = ["fetch_osm", "--relation", "188063", "--relation", "20814077",
                    "--out", "geography/raw/heft_sr821.osm", "--manifest", "geography/raw/heft_sr821.manifest.json"]
        fetch()
    elif a.cmd == "build-net":
        from flow.geo.build_network import build
        for n in a.networks:
            rep = build(n)
            print(n, rep["edges"], "edges", rep["km"], rep["interfaces"])
    elif a.cmd == "run":
        from flow.experiments.runner import run_one
        s = run_one(_cfg(a).model_dump_json(), "cli")
        print(json.dumps({k: s.get(k) for k in KEYS}, indent=1, default=float) if "error" not in s else s["traceback"])
    elif a.cmd == "compare":
        from flow.experiments.runner import run_many
        cfg_b = _cfg(a)
        cfg_a = cfg_b.model_copy(update={"policy": "P0", "adoption": 0.0})
        assert cfg_a.demand_hash() == cfg_b.demand_hash()
        out = run_many([cfg_a, cfg_b], "cli", workers=a.workers)
        for s in out:
            if "error" in s:
                print(s["traceback"])
                continue
            print(f"--- {s['policy']} adoption={s['adoption']}")
            print(json.dumps({k: s.get(k) for k in KEYS}, indent=1, default=float))
    elif a.cmd == "benchmark":
        from flow.experiments.benchmark import run_benchmark
        print(json.dumps(run_benchmark(json.loads(a.payload.read_text())), indent=1))
    elif a.cmd == "report":
        from flow.experiments.report import build_report
        print(build_report(a.group)["path"])
    elif a.cmd == "learn":
        from flow.intelligence.learning_lab import run_learning_lab
        print(json.dumps(run_learning_lab(json.loads(a.payload.read_text())), indent=1, default=float))
    elif a.cmd == "discover":
        from flow.discovery.engine import discover_from_group
        for d in discover_from_group(a.group):
            print(d["id"], d["title"], d["status"])


if __name__ == "__main__":
    main()
