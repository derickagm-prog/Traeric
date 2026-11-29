"""PPO training (Stable-Baselines3, CPU by default, GPU if available) on train-split seeds,
followed by paired evaluation on unseen validation seeds. Resumable from ppo.zip."""
from __future__ import annotations

import json
import time
from pathlib import Path

from flow.config import ExperimentConfig
from flow.experiments.splits import seeds
from flow.paths import CHECKPOINTS


def train_ppo(payload: dict, job_dir: Path | None = None) -> dict:
    import torch
    from stable_baselines3 import PPO
    from stable_baselines3.common.callbacks import BaseCallback

    from flow.intelligence.env import FlowEnv, write_meta
    from flow.intelligence.learning_lab import evaluate

    run = payload.get("run", "ppo1")
    ck = CHECKPOINTS / run
    ck.mkdir(parents=True, exist_ok=True)
    base = ExperimentConfig.model_validate(payload.get("base", {"network": "heft_l1"}))
    base = base.model_copy(update={"adoption": payload.get("adoption", base.adoption or 0.25)})
    episodes = int(payload.get("episodes", 20))
    decision_s, zone_km = float(payload.get("decision_s", 30)), float(payload.get("zone_km", 4.0))
    train = seeds("train", int(payload.get("train_seeds", 5)), offset=int(payload.get("train_offset", 100)))
    env = FlowEnv(base, train, decision_s, zone_km)
    steps_per_ep = int((base.duration_s + base.cooldown_s) / decision_s) + 1
    device = "cuda" if torch.cuda.is_available() else "cpu"
    prog = {"run": run, "kind": "ppo (stable-baselines3)", "device": device, "episodes": [], "state": "running",
            "train_seeds": train, "adoption": base.adoption, "reward": "-(veh-s in system incl. backlog)/1000 - 0.05*emergency"}
    t0 = time.time()

    class CB(BaseCallback):
        def _on_step(self) -> bool:
            for info, done in zip(self.locals["infos"], self.locals["dones"]):
                if done and "summary" in info:
                    s = info["summary"]
                    prog["episodes"].append({"n": len(prog["episodes"]) + 1, "seed": s["seed"],
                                             "person_hours": s["total_person_hours"],
                                             "mean_system_time_s": s["mean_system_time_s"],
                                             "emergency_brakes": s.get("emergency_brakes"),
                                             "elapsed_s": round(time.time() - t0, 1)})
                    (ck / "progress.json").write_text(json.dumps(prog, indent=1, default=float))
                    self.model.save(str(ck / "ppo.zip"))
            return not (job_dir is not None and (job_dir / "STOP").exists())

    if (ck / "ppo.zip").exists():
        model = PPO.load(str(ck / "ppo.zip"), env=env, device=device)
    else:
        model = PPO("MlpPolicy", env, n_steps=steps_per_ep, batch_size=steps_per_ep, n_epochs=8,
                    learning_rate=3e-4, gamma=0.98, seed=3, device=device, verbose=0)
    model.learn(total_timesteps=episodes * steps_per_ep, callback=CB())
    model.save(str(ck / "ppo.zip"))
    env.close()
    write_meta(ck, base, decision_s, zone_km, {"run": run})
    val = seeds("validation", int(payload.get("val_seeds", 5)), offset=int(payload.get("val_offset", 20)))
    r = evaluate(base, {"checkpoint": run}, val, f"lab_{run}", int(payload.get("workers", 3)), policy="P5")
    prog["validation"] = {k: v for k, v in r.items() if k != "effects"} | {
        "effects": {k: {"rel": e["mean_rel_change"], "ci": e["ci95_rel"]} for k, e in r.get("effects", {}).items()}}
    prog["state"] = "finished"
    (ck / "progress.json").write_text(json.dumps(prog, indent=1, default=float))
    write_meta(ck, base, decision_s, zone_km, {"run": run, "validation": prog["validation"]})
    return {"run": run, "episodes": len(prog["episodes"]), "validation_value": r.get("value"),
            "violations": r.get("violations")}
