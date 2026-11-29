"""METRICS — Run summaries. Every requested trip is counted (arrived, en route, or still
waiting to enter); nothing is dropped. Units: seconds, metres, grams."""
from __future__ import annotations

import numpy as np
import pandas as pd

from flow.human.profiles import load_catalog


def summarize(res) -> dict:
    tr: pd.DataFrame = res.trips
    st: pd.DataFrame = res.steps
    cfg = res.cfg
    req = tr[tr["status"] != "not_requested_yet"]
    arrived = req[req["status"] == "arrived"]
    cat = load_catalog()
    persons = req["vclass"].map(lambda c: cat.classes[c].persons)
    out = {
        "experiment": cfg.name, "label": res.label, "policy": cfg.policy, "seed": cfg.seed, "sumo_seed": cfg.sumo_seed,
        "network": cfg.network, "adoption": cfg.adoption, "acceptance": cfg.acceptance,
        "engine_version": __import__("flow.sim.engine", fromlist=["x"]).ENGINE_VERSION,
        "demand_hash": cfg.demand_hash(), "config_hash": cfg.config_hash(), "end_t": res.end_t,
        "provenance": {"geometry": "real (OSM)", "demand": "synthetic", "behaviour": "synthetic",
                       "metrics": "simulated (SUMO)"},
        "trips": {
            "requested": int(len(req)), "arrived": int(len(arrived)),
            "en_route": int((req["status"] == "en_route").sum()),
            "not_inserted": int((req["status"] == "not_inserted").sum()),
            "completion_rate": float(len(arrived) / max(len(req), 1)),
        },
        # headline objective: total person-hours in the system from *requested* departure
        "total_system_time_h": float(req["system_time"].sum() / 3600),
        "total_person_hours": float((req["system_time"] * persons).sum() / 3600),
        "mean_system_time_s": float(req["system_time"].mean()) if len(req) else float("nan"),
        "mean_travel_time_arrived_s": float(arrived["duration"].mean()) if len(arrived) else float("nan"),
        "p95_system_time_s": float(req["system_time"].quantile(0.95)) if len(req) else float("nan"),
        "mean_insertion_wait_s": float(req["insertion_wait"].mean()) if len(req) else float("nan"),
        "mean_time_loss_arrived_s": float(arrived["time_loss"].mean()) if len(arrived) else float("nan"),
        "co2_kg": float(req["co2_g"].fillna(0).sum() / 1000),
        "fuel_kg": float(req["fuel_g"].fillna(0).sum() / 1000),
        "lane_changes": int(req["lane_changes"].sum()),
        "hard_brakes": int(req["hard_brakes"].sum()),
    }
    if not st.empty:
        out.update({
            "emergency_brakes": int(st["emergency_brakes"].sum()),
            "collisions": int(st["collisions"].sum()), "teleports": int(st["teleports"].sum()),
            "max_pending": int(st["pending"].max()), "mean_pending": float(st["pending"].mean()),
            "max_active": int(st["active"].max()),
            "congested_km_h": float((st["congested_km"] * cfg.step_length).sum() / 3600),
            "mean_speed_mps": float(np.nanmean(st["mean_speed"])),
            "speed_std_mean": float(np.nanmean(st["speed_std"])),
        })
    out["by_profile"] = req.groupby("profile")["system_time"].mean().round(2).to_dict()
    out["by_direction"] = req.groupby("direction")["system_time"].mean().round(2).to_dict()
    conn = req["u_connect"] < cfg.adoption
    out["connected_mean_system_time_s"] = float(req.loc[conn, "system_time"].mean()) if conn.any() else None
    out["unconnected_mean_system_time_s"] = float(req.loc[~conn, "system_time"].mean()) if (~conn).any() else None
    out["audit"] = res.audit
    return out
