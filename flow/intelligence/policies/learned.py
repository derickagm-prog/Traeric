"""P5 — learned policy loader.

Supported checkpoints (intelligence/checkpoints/<run>/):
  policy.json  kind=parametric  → cooperative policy with parameters selected by the Learning Lab
  ppo.zip      kind=ppo         → Stable-Baselines3 PPO segment-level controller (flow.intelligence.env)
policy_params: {"checkpoint": "<run>"}  (default: most recent checkpoint with a policy.json)
"""
from __future__ import annotations

import json

from flow.paths import CHECKPOINTS


def latest_checkpoint() -> str | None:
    cands = sorted(CHECKPOINTS.glob("*/policy.json"), key=lambda p: p.stat().st_mtime)
    return cands[-1].parent.name if cands else None


def load_learned_policy(params: dict):
    from flow.intelligence.policies.heuristics import Policy

    run = params.get("checkpoint") or latest_checkpoint()
    if run is None:
        raise FileNotFoundError("P5 needs a trained checkpoint: run the Learning Lab first "
                                "(python -m flow.cli learn …) — no checkpoint found")
    meta = json.loads((CHECKPOINTS / run / "policy.json").read_text())
    if meta["kind"] == "ppo":
        from flow.intelligence.env import PPOPolicy
        return PPOPolicy(CHECKPOINTS / run / "ppo.zip", meta)
    p = dict(meta["params"])
    flags = {k: p.pop(k) for k in list(p) if k.startswith("use_")}
    pol = Policy(name="P5", params=p, **flags)
    pol.checkpoint = run
    return pol
