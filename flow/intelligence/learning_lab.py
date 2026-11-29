"""FLOW Learning Lab — autonomous, resumable experiment loop (policy P5).

Cycle per trial (headless, no rendering):
  1. scenario = train-split seeds (disjoint from validation/test)
  2. conventional run P0 (cached per seed)
  3. candidate strategy = cooperative policy with parameters proposed by Bayesian optimisation
     (Optuna TPE, multivariate) — component switches + thresholds
  4. intelligent runs on the same scenarios
  5. paired comparison (objective = mean relative change in total person-hours, lower is better)
  6. SENTINEL constraints (hard, via Optuna constraints_func — NOT reward penalties):
       C1 emergency braking must not rise by more than +5 %
       C2 collisions must not exceed the conventional run
       C3 mean wait to enter must not rise by more than +10 % (no hiding congestion at entries)
       C4 no driver-profile group worse off by more than +5 % system time (equity)
       C5 SENTINEL run audit must not be `rejected`
  7. stored in the checkpoint (optuna SQLite + progress.json); 8. next proposal; repeat.
After the budget: the top-k feasible candidates are re-evaluated on VALIDATION seeds; the
best validated candidate becomes the P5 checkpoint (policy.json). Candidates that fail
validation are recorded as discarded with the reason.
"""
from __future__ import annotations

import json
import time
from pathlib import Path

import numpy as np

from flow.config import ExperimentConfig
from flow.experiments.runner import run_many, trips_of
from flow.experiments.splits import seeds
from flow.metrics.stats import paired_effect
from flow.paths import CHECKPOINTS

SPACE = {
    "use_sh": ("cat", [True, False]), "use_ep": ("cat", [True, False]),
    "use_mc": ("cat", [True, False]), "use_gap": ("cat", [True, False]),
    "sh_trigger_ratio": ("float", 0.45, 0.85), "sh_horizon_km": ("float", 0.8, 3.5),
    "sh_margin_mps": ("float", 1.0, 6.0), "ep_window_km": ("float", 1.0, 4.0),
    "ep_min_km": ("float", 0.2, 0.6), "mc_upstream_km": ("float", 0.3, 1.2),
    "mc_queue_trigger": ("int", 1, 5), "gap_density_trigger": ("float", 18.0, 40.0),
    "gap_tau": ("float", 1.3, 2.2),
}


def _sample(trial):
    p = {}
    for k, spec in SPACE.items():
        if spec[0] == "cat":
            p[k] = trial.suggest_categorical(k, spec[1])
        elif spec[0] == "int":
            p[k] = trial.suggest_int(k, spec[1], spec[2])
        else:
            p[k] = trial.suggest_float(k, spec[1], spec[2])
    return p


def evaluate(base: ExperimentConfig, params: dict, seed_list: list[int], group: str, workers: int,
             policy: str = "P4") -> dict:
    """Paired evaluation of one candidate against P0 on the given seeds."""
    cfg_a = [base.model_copy(update={"seed": s, "policy": "P0", "adoption": 0.0, "policy_params": {}})
             for s in seed_list]
    cfg_b = [base.model_copy(update={"seed": s, "policy": policy, "policy_params": params}) for s in seed_list]
    res = run_many(cfg_a + cfg_b, group, workers=workers, keep_steps=False)
    errs = [r for r in res if "error" in r]
    if errs:
        return {"error": errs[0]["error"]}
    A = {r["seed"]: r for r in res if r["policy"] == "P0"}
    B = {r["seed"]: r for r in res if r["policy"] != "P0"}
    ss = sorted(set(A) & set(B))

    def arr(d, key):
        out = []
        for s in ss:
            v = d[s]
            for k in key.split("."):
                v = v[k]
            out.append(float(v))
        return np.array(out)
    eff = {k: paired_effect(arr(A, k), arr(B, k), k == "trips.arrived")
           for k in ("total_person_hours", "mean_system_time_s", "emergency_brakes", "mean_insertion_wait_s",
                     "trips.arrived", "hard_brakes", "lane_changes")}
    # equity: worst driver-profile group (identical trips)
    worst = -np.inf
    for s in ss:
        ta, tb = trips_of(group, A[s]["run_id"]), trips_of(group, B[s]["run_id"])
        m = ta[["id", "profile", "system_time"]].merge(tb[["id", "system_time"]], on="id", suffixes=("_a", "_b"))
        g = m.groupby("profile")[["system_time_a", "system_time_b"]].mean()
        worst = max(worst, float(((g["system_time_b"] - g["system_time_a"]) / g["system_time_a"]).max()))
    col_a = sum(A[s].get("collisions", 0) for s in ss)
    col_b = sum(B[s].get("collisions", 0) for s in ss)
    rejected = any(B[s].get("sentinel", {}).get("status") == "rejected" for s in ss)
    constraints = [
        eff["emergency_brakes"]["mean_rel_change"] - 0.05,
        float(col_b - col_a),
        eff["mean_insertion_wait_s"]["mean_rel_change"] - 0.10 if np.isfinite(eff["mean_insertion_wait_s"]["mean_rel_change"]) else 0.0,
        worst - 0.05,
        1.0 if rejected else -1.0,
    ]
    names = ["C1 emergency braking", "C2 collisions", "C3 entry wait", "C4 equity (worst profile)", "C5 audit"]
    reasons = [f"{n} violated ({c:+.3f})" for n, c in zip(names, constraints) if c > 0]
    return {"value": eff["total_person_hours"]["mean_rel_change"], "effects": eff, "constraints": constraints,
            "violations": reasons, "seeds": ss, "worst_profile_rel": worst}


def run_learning_lab(payload: dict, job_dir: Path | None = None) -> dict:
    import optuna

    run = payload.get("run", "lab1")
    ck = CHECKPOINTS / run
    ck.mkdir(parents=True, exist_ok=True)
    base = ExperimentConfig.model_validate(payload.get("base", {"network": "heft_l1"}))
    base = base.model_copy(update={"adoption": payload.get("adoption", base.adoption or 0.25)})
    n_trials = int(payload.get("n_trials", 30))
    train = seeds("train", int(payload.get("train_seeds", 3)))
    val = seeds("validation", int(payload.get("val_seeds", 5)), offset=int(payload.get("val_offset", 10)))
    workers = int(payload.get("workers", 3))
    max_s = float(payload.get("max_minutes", 120)) * 60
    top_k = int(payload.get("top_k", 3))
    group = f"lab_{run}"
    prog_path = ck / "progress.json"
    prog = json.loads(prog_path.read_text()) if prog_path.exists() else {
        "run": run, "kind": "bayesian_optimisation (optuna TPE, constrained)", "trials": [], "discarded": [],
        "train_seeds": train, "validation_seeds": val, "adoption": base.adoption, "base": json.loads(base.model_dump_json()),
        "objective": "mean relative change of total person-hours vs P0 (lower is better)",
        "constraints": ["C1 emergency braking ≤ +5%", "C2 collisions ≤ conventional", "C3 entry wait ≤ +10%",
                        "C4 worst profile ≤ +5%", "C5 audit not rejected"]}
    prog["state"] = "running"
    t0 = time.time()

    def save():
        import psutil
        prog["elapsed_s"] = round(time.time() - t0 + prog.get("elapsed_prev", 0), 1)
        prog["resources"] = {"cpu_percent": psutil.cpu_percent(), "ram_gb": round(psutil.virtual_memory().used / 1e9, 2),
                             "gpu": None}
        prog_path.write_text(json.dumps(prog, indent=1, default=float))
        if job_dir is not None:
            from backend.flow_api.jobs import update_status
            update_status(job_dir, progress=len(prog["trials"]) / max(n_trials, 1), run=run,
                          best_value=prog.get("best_value"))

    def constraints_func(trial):
        return trial.user_attrs.get("constraints", [1.0])

    storage = f"sqlite:///{ck / 'optuna.db'}"
    study = optuna.create_study(study_name=run, storage=storage, load_if_exists=True, direction="minimize",
                                sampler=optuna.samplers.TPESampler(seed=7, multivariate=True,
                                                                   constraints_func=constraints_func,
                                                                   n_startup_trials=min(8, n_trials)))
    if not any(t.state == optuna.trial.TrialState.COMPLETE for t in study.trials):
        # seed the search with the hand-designed P4 defaults (a fair reference point)
        study.enqueue_trial({"use_sh": True, "use_ep": True, "use_mc": True, "use_gap": True,
                             "sh_trigger_ratio": 0.65, "sh_horizon_km": 2.0, "sh_margin_mps": 3.0,
                             "ep_window_km": 2.5, "ep_min_km": 0.35, "mc_upstream_km": 0.8,
                             "mc_queue_trigger": 2, "gap_density_trigger": 28.0, "gap_tau": 1.6})
    done = sum(1 for t in study.trials if t.state == optuna.trial.TrialState.COMPLETE)
    while done < n_trials:
        if (job_dir and (job_dir / "STOP").exists()) or (time.time() - t0) > max_s:
            prog["state"] = "stopped (checkpoint kept; resume by starting the same run name)"
            break
        trial = study.ask()
        params = _sample(trial)
        r = evaluate(base, params, train, group, workers)
        if "error" in r:
            study.tell(trial, state=optuna.trial.TrialState.FAIL)
            prog["discarded"].append({"trial": trial.number, "params": params, "reason": f"simulation error: {r['error']}"})
            save()
            continue
        trial.set_user_attr("constraints", r["constraints"])
        trial.set_user_attr("violations", r["violations"])
        study.tell(trial, r["value"])
        done += 1
        entry = {"trial": trial.number, "params": params, "value": r["value"],
                 "feasible": not r["violations"], "violations": r["violations"],
                 "effects": {k: {"rel": v["mean_rel_change"], "ci": v["ci95_rel"]} for k, v in r["effects"].items()}}
        prog["trials"].append(entry)
        if r["violations"]:
            prog["discarded"].append({"trial": trial.number, "params": params, "reason": "; ".join(r["violations"])})
        feas = [t for t in prog["trials"] if t["feasible"]]
        if feas:
            b = min(feas, key=lambda t: t["value"])
            prog["best_value"], prog["best_params"], prog["best_trial"] = b["value"], b["params"], b["trial"]
        prog["trials_done"] = done
        save()

    # ---- validation on unseen seeds
    feas = sorted([t for t in prog["trials"] if t["feasible"]], key=lambda t: t["value"])[:top_k]
    prog["validation"] = []
    for t in feas:
        r = evaluate(base, t["params"], val, group, workers)
        if "error" in r:
            continue
        v = {"trial": t["trial"], "params": t["params"], "train_value": t["value"], "val_value": r["value"],
             "val_ci": r["effects"]["total_person_hours"]["ci95_rel"], "violations": r["violations"],
             "val_effects": {k: {"rel": e["mean_rel_change"], "ci": e["ci95_rel"]} for k, e in r["effects"].items()}}
        prog["validation"].append(v)
        if r["violations"]:
            prog["discarded"].append({"trial": t["trial"], "params": t["params"],
                                      "reason": "failed on validation seeds: " + "; ".join(r["violations"])})
        save()
    ok = [v for v in prog["validation"] if not v["violations"]]
    if ok:
        sel = min(ok, key=lambda v: v["val_value"])
        ci = sel["val_ci"]
        sig = len(val) >= 3 and ci[1] == ci[1] and ci[1] < 0     # needs ≥3 unseen seeds and CI < 0
        prog["selected"] = {**sel, "generalises": bool(sig),
                            "note": ("validated improvement on unseen seeds" if sig else
                                     "no statistically distinguishable improvement on unseen seeds — "
                                     "kept as best-known candidate, NOT a validated success")}
        (ck / "policy.json").write_text(json.dumps({"kind": "parametric", "base_policy": "P4",
                                                    "params": sel["params"], "run": run, "selected": prog["selected"],
                                                    "adoption_trained": base.adoption, "network": base.network},
                                                   indent=1, default=float))
        try:
            from flow.kb.store import KnowledgeBase
            KnowledgeBase().add_model(f"P5:{run}", "optuna-parametric", str(ck / "policy.json"), prog["selected"])
        except Exception:
            pass
    else:
        prog["selected"] = None
    if prog["state"] == "running":
        prog["state"] = "finished"
    prog["elapsed_prev"] = prog.get("elapsed_s", 0)
    save()
    return {"run": run, "trials": len(prog["trials"]), "best_train": prog.get("best_value"),
            "selected": prog.get("selected")}
