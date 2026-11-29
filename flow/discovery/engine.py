"""FLOW Discovery Engine — turns stored benchmark evidence into documented findings.

A finding is created only from a report in reports/<group>.json. It answers the project's
twelve discovery questions with numbers from that report. Status:
  validated    effect CI excludes zero on held-out TEST seeds at ≥ 2 adoption levels, SENTINEL ok,
               no significant safety regression
  supported    same criteria on VALIDATION seeds (must still be confirmed on the test split)
  preliminary  CI excludes zero at one level only, or training-split evidence
  negative     the strategy significantly worsened the objective (published like any other)
  null         no distinguishable effect at any tested adoption level
  not replicated  was supported/preliminary on validation seeds but failed on the held-out test split
  vetoed       SENTINEL veto: safety indicators significantly worse than conventional traffic
Causal attribution relies on single-component policies (P1, P2, P3) as ablations of P4: all
other inputs (trips, seeds, network) are held identical.
"""
from __future__ import annotations

import json
from collections import defaultdict

from flow.paths import DISCOVERIES, REPORTS

STRATEGY = {
    "P1": {"title": "Cooperative Speed Harmonisation",
           "problem": "Braking waves propagate upstream from bottlenecks and merges.",
           "hypothesis": "Asking connected drivers upstream of a forming slowdown to ease speed gradually "
                         "(≤1 m/s², never below traffic ahead, never above the limit) dampens the wave.",
           "variables": ["recommended speed (within legal limit)", "anticipation of decelerations"],
           "human": "“Slowdown ahead — ease to about N mph.” (soft vibration, amber LED)"},
    "P2": {"title": "Cooperative Exit Preparation",
           "problem": "Late lane changes close to diverges disrupt the flow of the lanes they cross.",
           "hypothesis": "Asking connected drivers to move toward their exit lane 2.5–0.35 km before the "
                         "diverge spreads manoeuvres along the corridor.",
           "variables": ["moment of preparation for an exit", "recommended lane"],
           "human": "“Your exit is in 1.2 mi. When safe, move one lane toward it.” (short vibration, blue LED)"},
    "P3": {"title": "Merge Cooperation",
           "problem": "On-ramp vehicles cannot find gaps; queues form on ramps and merges brake the mainline.",
           "hypothesis": "Connected drivers in the right lane upstream of a busy merge move left (or ease "
                         "speed on single-lane roads) to create gaps.",
           "variables": ["coordination of merges", "voluntary creation of gaps"],
           "human": "“Merging traffic ahead — if the left lane is clear, you may move left.” (soft vibration)"},
    "P4": {"title": "Combined Cooperative Strategy",
           "problem": "Multiple interacting disturbances (merges, diverges, braking waves).",
           "hypothesis": "Combining exit preparation, merge cooperation, speed harmonisation and gap advice "
                         "with a single-instruction priority yields additive benefits.",
           "variables": ["speed", "lane", "exit preparation", "merge cooperation", "following distance"],
           "human": "One instruction at a time, prioritised: exit > merge > speed > gap."},
    "P5": {"title": "Learned Cooperative Strategy",
           "problem": "Hand-tuned thresholds may not be optimal.",
           "hypothesis": "Bayesian optimisation of the cooperative policy parameters on training scenarios "
                         "generalises to unseen validation scenarios.",
           "variables": ["all P4 parameters and component switches"],
           "human": "Same instruction vocabulary as P4, with tuned timing and thresholds."},
}

KEY = "mean_system_time_s"


def _sig_better(e, hib=False):
    return e["ci_excludes_zero"] and ((e["mean_rel_change"] > 0) == hib)


def _sig_worse(e, hib=False):
    return e["ci_excludes_zero"] and ((e["mean_rel_change"] > 0) != hib)


def discover_from_group(group: str) -> list[dict]:
    rep = json.loads((REPORTS / f"{group}.json").read_text())
    payload = rep.get("payload") or {}
    split = payload.get("split", "?")
    base = payload.get("base", {})
    by_pol = defaultdict(list)
    for c in rep["comparisons"]:
        by_pol[c["policy"]].append(c)
    DISCOVERIES.mkdir(parents=True, exist_ok=True)
    existing = {}
    for p in DISCOVERIES.glob("D-*.json"):
        d = json.loads(p.read_text())
        existing[(d.get("group"), d.get("policy"))] = d["id"]
    next_id = max([int(i[2:]) for i in existing.values()], default=0) + 1
    out = []
    has_placebo = "P0-placebo" in by_pol
    noise = by_pol.get("P0-placebo", [{}])[0].get("effects", {}).get(KEY) if has_placebo else None
    for pol, comps in sorted(by_pol.items()):
        if pol == "P0-placebo":
            continue
        comps = sorted(comps, key=lambda c: c["adoption"])
        if has_placebo:   # judge against two conventional realisations (noise-floor aware)
            comps = [{**c, "effects": c.get("effects_robust") or c["effects"]} for c in comps]
        info = STRATEGY.get(pol, {"title": pol, "problem": "", "hypothesis": "", "variables": [], "human": ""})
        good = [c for c in comps if _sig_better(c["effects"][KEY])]
        bad = [c for c in comps if _sig_worse(c["effects"][KEY])]
        safety_worse = [c for c in comps if _sig_worse(c["effects"]["emergency_brakes"]) or c["sentinel"]["rejected"]]
        if safety_worse and good:
            status = "vetoed"
        elif len(good) >= 2 and split == "test":
            status = "validated"            # confirmed on held-out test scenarios
        elif len(good) >= 2 and split == "validation":
            status = "supported"            # consistent on validation scenarios; needs test-split confirmation
        elif good:
            status = "preliminary"
        elif bad:
            status = "negative"
        else:
            status = "null"
        best = min(comps, key=lambda c: c["effects"][KEY]["mean_rel_change"])
        eb = best["effects"]
        fails = [f"{c['adoption']:.0%} adoption (Δ {c['effects'][KEY]['mean_rel_change'] * 100:+.2f}%, CI includes 0)"
                 for c in comps if not c["effects"][KEY]["ci_excludes_zero"]]
        ablation = None
        if pol == "P4":
            parts = {p: {c["adoption"]: c["effects"][KEY]["mean_rel_change"] for c in by_pol.get(p, [])}
                     for p in ("P1", "P2", "P3")}
            ablation = {"note": "single-component policies on identical scenarios (ablation of P4)",
                        "components": parts,
                        "combined": {c["adoption"]: c["effects"][KEY]["mean_rel_change"] for c in comps}}
        did = existing.get((group, pol))
        if did is None:
            did = f"D-{next_id:04d}"
            next_id += 1
        lo, hi = eb[KEY]["ci95_rel"]
        rec = {
            "id": did, "group": group, "policy": pol, "status": status, "title": info["title"],
            "problem": info["problem"],
            "where": f"network {base.get('network')} (HEFT SR 821), all monitored segments",
            "conditions": f"synthetic demand {base.get('demand', {}).get('rate_veh_s', 2.0)} veh/s, "
                          f"{base.get('duration_s')} s + {base.get('cooldown_s')} s cooldown, split {split}",
            "hypothesis": info["hypothesis"], "variables_modified": info["variables"],
            "why": ("Mechanism stated as a hypothesis; supported only to the extent of the effects below. "
                    "Causality is assessed with ablations (P1/P2/P3 isolate components of P4)."),
            "evidence": [{"adoption": c["adoption"], "n_seeds": c["n_seeds"],
                          "system_time": c["effects"][KEY], "person_hours": c["effects"]["total_person_hours"],
                          "completed": c["effects"]["trips.arrived"], "entry_wait": c["effects"]["mean_insertion_wait_s"],
                          "hard_brakes": c["effects"]["hard_brakes"], "emergency_brakes": c["effects"]["emergency_brakes"],
                          "lane_changes": c["effects"]["lane_changes"], "sentinel": c["sentinel"]["statuses"],
                          "worst_group": c["equity"]["worst_od_group"]} for c in comps],
            "experiments": sum(c["n_seeds"] for c in comps) + len(rep.get("baseline_seeds", [])),
            "best_improvement_pct": round(-eb[KEY]["mean_rel_change"] * 100, 3),
            "best_improvement_ci_pct": [round(-hi * 100, 3), round(-lo * 100, 3)],
            "best_at_adoption": best["adoption"],
            "min_adoption": min((c["adoption"] for c in good), default=None),
            "stops_working": fails or ["not observed within tested range"],
            "transferable": "Unknown — only one corridor tested. Requires replication on other networks (Level 3).",
            "human_translation": info["human"], "ablation": ablation,
            "summary": (f"{info['title']} ({pol}): best {(-eb[KEY]['mean_rel_change']) * 100:+.2f}% reduction of mean "
                        f"system time at {best['adoption']:.0%} adoption (95% CI {-hi * 100:+.2f} … {-lo * 100:+.2f}). "
                        f"Status: {status}."),
            "provenance": "computed from stored SUMO runs; demand and behaviour synthetic",
            "noise_floor": noise and {"placebo_rel_change": noise["mean_rel_change"], "ci": noise["ci95_rel"],
                                      "note": "placebo = identical conventional traffic, different SUMO seed"},
            "effect_basis": "vs mean(P0, P0-placebo)" if has_placebo else "vs P0 (single realisation)",
        }
        if split == "test":
            _link_replication(rec, base)
        (DISCOVERIES / f"{did}.json").write_text(json.dumps(rec, indent=1, default=float))
        (DISCOVERIES / f"{did}.md").write_text(_md(rec))
        out.append(rec)
        try:
            from flow.kb.store import KnowledgeBase
            KnowledgeBase().add_discovery(rec)
        except Exception:
            pass
    return out


def _link_replication(test_rec: dict, base: dict) -> None:
    """A held-out test result settles earlier validation-split findings for the same policy, network and demand."""
    rate = base.get("demand", {}).get("rate_veh_s", 2.0)
    for p in DISCOVERIES.glob("D-*.json"):
        d = json.loads(p.read_text())
        if d["id"] == test_rec["id"] or d.get("policy") != test_rec["policy"]:
            continue
        try:
            rep = json.loads((REPORTS / f"{d['group']}.json").read_text())
        except FileNotFoundError:
            continue
        b = (rep.get("payload") or {}).get("base", {})
        if (rep.get("payload") or {}).get("split") != "validation" or b.get("network") != base.get("network") \
                or b.get("demand", {}).get("rate_veh_s", 2.0) != rate:
            continue
        confirmed = test_rec["status"] == "validated"
        d["replication"] = {"test_discovery": test_rec["id"], "test_group": test_rec["group"],
                            "confirmed": confirmed, "test_status": test_rec["status"]}
        if d["status"] in ("supported", "preliminary"):
            d["status"] = "validated" if confirmed else "not replicated"
            d["summary"] = d["summary"].rsplit("Status:", 1)[0] + f"Status: {d['status']} (held-out test: {test_rec['id']})."

        p.write_text(json.dumps(d, indent=1, default=float))
        p.with_suffix(".md").write_text(_md(d))
        test_rec["replicates"] = d["id"]


def _md(r: dict) -> str:
    L = [f"# Discovery {r['id']} — {r['title']}  ·  status: **{r['status']}**", "",
         f"*Group `{r['group']}` · policy {r['policy']} · {r['provenance']}*", "",
         f"**Problem detected.** {r['problem']}", "", f"**Where.** {r['where']}", "",
         f"**Conditions.** {r['conditions']}", "", f"**Hypothesis.** {r['hypothesis']}", "",
         f"**Variables modified.** {', '.join(r['variables_modified'])}", "", f"**Why it might work.** {r['why']}", "",
         "**Evidence (B − A, relative, 95% bootstrap CI over seeds):**", "",
         "| adoption | n | system time | person-h | completed | entry wait | hard brakes | emergency | lane changes |",
         "|---|---|---|---|---|---|---|---|---|"]
    for e in r["evidence"]:
        f = lambda x: f"{x['mean_rel_change'] * 100:+.2f}% [{x['ci95_rel'][0] * 100:+.1f},{x['ci95_rel'][1] * 100:+.1f}]"  # noqa
        L.append(f"| {e['adoption']:.0%} | {e['n_seeds']} | {f(e['system_time'])} | {f(e['person_hours'])} | "
                 f"{f(e['completed'])} | {f(e['entry_wait'])} | {f(e['hard_brakes'])} | {f(e['emergency_brakes'])} | "
                 f"{f(e['lane_changes'])} |")
    L += ["", f"**Experiments used.** {r['experiments']} simulation runs.",
          f"**Best improvement.** {r['best_improvement_pct']:+.2f}% (CI {r['best_improvement_ci_pct']}) at "
          f"{r['best_at_adoption']:.0%} adoption.",
          f"**Minimum adoption with a significant effect.** {r['min_adoption'] if r['min_adoption'] is not None else 'none'}",
          f"**Stops working at.** {'; '.join(r['stops_working'])}", f"**Transferability.** {r['transferable']}",
          f"**Human translation.** {r['human_translation']}"]
    if r.get("replication"):
        rp = r["replication"]
        L += ["", f"**Held-out test replication:** {'confirmed' if rp['confirmed'] else 'NOT confirmed'} "
                  f"({rp['test_discovery']}, group `{rp['test_group']}`, status {rp['test_status']})."]
    if r.get("ablation"):
        L += ["", "**Ablation (single components vs combined, Δ system time):**", "```",
              json.dumps(r["ablation"], indent=1), "```"]
    return "\n".join(L) + "\n"
