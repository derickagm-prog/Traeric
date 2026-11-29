"""BRIDGE — FLOW Score (experimental, private, per simulated trip).

Evaluates driving *cooperation and stability*, never compliance alone:
  stability     fewer hard-braking events per km
  lane_conduct  fewer lane changes per km (beyond the ones the route needs)
  cooperation   accepted cooperative advice (merge/exit preparation) — ignoring advice is
                NEVER penalised (a driver may have safety reasons the system cannot see)
Scores are private to the driver: no public ranking, no identification, no blame for
congestion. Rewards (insurance, fuel, tolls) are business CONCEPTS only — no agreements exist.
"""
from __future__ import annotations

import numpy as np
import pandas as pd


def flow_score(trips: pd.DataFrame) -> pd.DataFrame:
    km = np.maximum(trips["route_length"].fillna(0) / 1000.0, 0.5)
    hb = trips["hard_brakes"] / km
    lc = trips["lane_changes"] / km
    stability = 100 * np.exp(-hb / 0.5)
    lane = 100 * np.exp(-np.maximum(lc - 0.3, 0) / 0.8)
    coop_bonus = np.minimum(trips.get("recs_accepted", 0) * 2, 10)       # bonus only, no penalty
    score = np.clip(0.5 * stability + 0.5 * lane + coop_bonus, 0, 100)
    return pd.DataFrame({"id": trips["id"], "flow_score": score.round(1), "stability": stability.round(1),
                         "lane_conduct": lane.round(1)})
