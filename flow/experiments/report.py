"""METRICS — Benchmark report generated exclusively from stored run results.

Writes reports/<group>.json and reports/<group>.md. Negative and null results are reported
exactly like positive ones.
"""
from __future__ import annotations

import json
from collections import defaultdict
from datetime import datetime, timezone

import numpy as np
import pandas as pd

from flow.experiments.runner import load_group, trips_of
from flow.metrics.stats import equity, paired_effect
from flow.paths import REPORTS

METRICS = [  # (key, label, higher_is_better)
    ("mean_system_time_s", "Mean system time per requested trip [s]", False),
    ("total_person_hours", "Total person-hours in system", False),
    ("trips.arrived", "Trips completed", True),
    ("mean_insertion_wait_s", "Mean wait to enter [s]", False),
    ("p95_system_time_s", "95th percentile system time [s]", False),
    ("hard_brakes", "Hard braking events (≤ -3 m/s²)", False),
    ("emergency_brakes", "Emergency-level braking (≤ -4.5 m/s²)", False),
    ("lane_changes", "Lane changes", False),
    ("congested_km_h", "Congestion [km·h]", False),
    ("co2_kg", "CO₂ estimate [kg] (HBEFA4 via SUMO)", False),
]


def _get(s: dict, key: str):
    cur = s
    for k in key.split("."):
        cur = cur.get(k) if isinstance(cur, dict) else None
        if cur is None:
            return float("nan")
    return float(cur)


def build_report(group: str, payload: dict | None = None) -> dict:
    runs = [r for r in load_group(group) if "error" not in r]
    base = {r["seed"]: r for r in runs if r["policy"] == "P0"}
    arms = defaultdict(list)
    for r in runs:
        if r["policy"] != "P0":
            arms[(r["policy"], r["adoption"], r["acceptance"])].append(r)
    comparisons = []
    for (pol, ad, acc), rs in sorted(arms.items()):
        rs = [r for r in rs if r["seed"] in base]
        if not rs:
            continue
        seeds_ = [r["seed"] for r in rs]
        effects = {}
        for key, label, hib in METRICS:
            a = np.array([_get(base[s], key) for s in seeds_])
            b = np.array([_get(r, key) for r in rs])
            effects[key] = {"label": label, **paired_effect(a, b, hib)}
        # equity on identical trips, pooled across seeds
        eq_prof, eq_dir, eq_od = [], [], []
        for r in rs:
            ta = trips_of(group, base[r["seed"]]["run_id"])
            tb = trips_of(group, r["run_id"])
            ta = ta[ta["status"] != "not_requested_yet"]
            tb = tb[tb["status"] != "not_requested_yet"]
            ta["od"] = ta["origin"] + "→" + ta["destination"]
            eq_prof.append(equity(ta, tb, "profile"))
            eq_dir.append(equity(ta, tb, "direction"))
            eq_od.append(equity(ta, tb, "od"))

        def pool(lst):
            df = pd.concat(lst)
            g = df.groupby(df.columns[0]).apply(
                lambda x: pd.Series({"n": x["n"].sum(), "delta_s": np.average(x["delta_s"], weights=x["n"]),
                                     "share_worse_60s": np.average(x["share_worse_60s"], weights=x["n"])}),
                include_groups=False)
            return g.reset_index()
        prof, dire, od = pool(eq_prof), pool(eq_dir), pool(eq_od)
        od_big = od[od["n"] >= 20]
        worst = od_big.sort_values("delta_s", ascending=False).head(1).to_dict("records")
        audits = [r.get("sentinel", {}).get("status", "?") for r in rs]
        comparisons.append({
            "policy": pol, "adoption": ad, "acceptance": acc, "n_seeds": len(rs), "seeds": seeds_,
            "effects": effects,
            "equity": {"by_profile": prof.round(3).to_dict("records"), "by_direction": dire.round(3).to_dict("records"),
                       "worst_od_group": worst},
            "sentinel": {"statuses": audits, "rejected": audits.count("rejected"),
                         "filter_rejections": _sum_dicts([r["audit"].get("filter_rejections", {}) for r in rs]),
                         "recs_issued": int(sum(r["audit"]["counters"].get("recs_issued", 0) for r in rs)),
                         "recs_accepted": int(sum(r["audit"]["counters"].get("recs_accepted", 0) for r in rs))},
        })
    rep = {"group": group, "generated_utc": datetime.now(timezone.utc).isoformat(timespec="seconds"),
           "payload": payload, "n_runs": len(runs), "baseline_seeds": sorted(base),
           "baseline": {k: float(np.mean([_get(b, k) for b in base.values()])) for k, _, _ in METRICS} if base else {},
           "comparisons": comparisons,
           "provenance": "geometry real (OSM); demand & behaviour synthetic; all metrics simulated by SUMO"}
    REPORTS.mkdir(parents=True, exist_ok=True)
    jp = REPORTS / f"{group}.json"
    jp.write_text(json.dumps(rep, indent=1, default=float))
    (REPORTS / f"{group}.md").write_text(to_markdown(rep))
    rep["path"] = str(jp)
    return rep


def _sum_dicts(ds):
    out = defaultdict(int)
    for d in ds:
        for k, v in d.items():
            out[k] += v
    return dict(out)


def _fmt(e):
    lo, hi = e["ci95_rel"]
    star = " ✱" if e["ci_excludes_zero"] else ""
    return f"{e['mean_rel_change'] * 100:+.2f}% [{lo * 100:+.2f}, {hi * 100:+.2f}]{star}"


def to_markdown(rep: dict) -> str:
    L = [f"# Benchmark report — `{rep['group']}`", "",
         f"Generated {rep['generated_utc']} from {rep['n_runs']} stored SUMO runs.", "",
         "> **Provenance:** road geometry is real (OpenStreetMap). Demand and driver behaviour are "
         "**synthetic**. All numbers below are **simulation outputs**, not measurements of real traffic.", "",
         "Effects are paired by scenario seed (B − A) / A; brackets are bootstrap 95% CIs over seeds; "
         "✱ = CI excludes zero. With few seeds, treat results as preliminary.", ""]
    if rep.get("payload"):
        b = rep["payload"].get("base", {})
        L += [f"Network `{b.get('network', '?')}`, demand {b.get('demand', {}).get('rate_veh_s', 2.0)} veh/s, "
              f"duration {b.get('duration_s', '?')} s + cooldown {b.get('cooldown_s', '?')} s, "
              f"split `{rep['payload'].get('split', '?')}`, seeds {rep['baseline_seeds']}.", ""]
    if rep["baseline"]:
        L += ["## Baseline (P0, conventional) means", "", "| metric | value |", "|---|---|"]
        for k, label, _ in METRICS:
            L.append(f"| {label} | {rep['baseline'].get(k, float('nan')):.2f} |")
        L.append("")
    L += ["## Strategy vs conventional", "",
          "| policy | adoption | accept | n | system time | person-h | completed | entry wait | hard brakes | lane changes | CO₂ | SENTINEL |",
          "|---|---|---|---|---|---|---|---|---|---|---|---|"]
    for c in rep["comparisons"]:
        e = c["effects"]
        L.append(f"| {c['policy']} | {c['adoption']:.0%} | {c['acceptance']:.0%} | {c['n_seeds']} | "
                 f"{_fmt(e['mean_system_time_s'])} | {_fmt(e['total_person_hours'])} | {_fmt(e['trips.arrived'])} | "
                 f"{_fmt(e['mean_insertion_wait_s'])} | {_fmt(e['hard_brakes'])} | {_fmt(e['lane_changes'])} | "
                 f"{_fmt(e['co2_kg'])} | {c['sentinel']['rejected']} rejected |")
    L += ["", "## Equity (identical trips, pooled over seeds)", ""]
    for c in rep["comparisons"]:
        w = c["equity"]["worst_od_group"]
        ws = f"worst OD group `{w[0]['od']}` Δ {w[0]['delta_s']:+.1f} s (n={int(w[0]['n'])})" if w else "n/a"
        profs = ", ".join(f"{p['profile']} {p['delta_s']:+.1f}s" for p in c["equity"]["by_profile"])
        L.append(f"- **{c['policy']} @ {c['adoption']:.0%}**: by profile: {profs}; {ws}")
    L += ["", "## Safety filter activity", ""]
    for c in rep["comparisons"]:
        s = c["sentinel"]
        L.append(f"- {c['policy']} @ {c['adoption']:.0%}: issued {s['recs_issued']}, accepted {s['recs_accepted']}, "
                 f"rejected by filter: {s['filter_rejections'] or 'none'}")
    return "\n".join(L) + "\n"
