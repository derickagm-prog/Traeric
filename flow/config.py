"""Experiment configuration — the single contract shared by the CLI, the backend, the
Learning Lab and the frontend Experiment Laboratory.

Every run persists its full config (and its hash) next to its results.
"""
from __future__ import annotations

import hashlib
import json
from typing import Literal

from pydantic import BaseModel, Field, field_validator

# Synthetic hourly demand multipliers relative to the base rate (PROVENANCE: synthetic).
# Shape = a generic two-peak commuter weekday; NOT fitted to FDOT counts yet (L-002).
TIME_PROFILES: dict[str, list[float]] = {
    "flat": [1.0] * 24,
    "weekday": [0.15, 0.10, 0.08, 0.10, 0.25, 0.60, 1.00, 1.25, 1.15, 0.85, 0.75, 0.75,
                0.80, 0.80, 0.85, 0.95, 1.15, 1.30, 1.20, 0.85, 0.60, 0.45, 0.35, 0.22],
    "weekend": [0.25, 0.18, 0.12, 0.10, 0.12, 0.20, 0.30, 0.45, 0.60, 0.75, 0.85, 0.90,
                0.90, 0.90, 0.88, 0.85, 0.85, 0.85, 0.80, 0.70, 0.60, 0.50, 0.40, 0.30],
    "special_event": [0.25, 0.15, 0.10, 0.10, 0.25, 0.55, 0.95, 1.20, 1.10, 0.85, 0.80, 0.85,
                      0.90, 0.95, 1.00, 1.10, 1.30, 1.45, 1.50, 1.40, 1.10, 0.80, 0.50, 0.30],
}

POLICIES = ("P0", "P1", "P2", "P3", "P4", "P5")


class DemandConfig(BaseModel):
    rate_veh_s: float = Field(2.0, ge=0.0, le=20.0, description="aggregate network inflow (all entries)")
    arrival: Literal["poisson", "constant"] = "poisson"
    time_profile: str = "flat"
    custom_profile: list[float] | None = Field(None, description="24 hourly multipliers, overrides time_profile")
    start_hour: float = Field(7.0, ge=0, lt=24)
    origin_weights: dict[str, float] = Field(default_factory=dict, description="interface id -> weight override")
    destination_weights: dict[str, float] = Field(default_factory=dict)
    direction_multipliers: dict[str, float] = Field(default_factory=dict, description="'NB'/'SB' -> multiplier")
    boundary_weight: float = Field(4.0, description="relative weight of mainline boundary flows vs ramps")
    distance_decay_km: float = Field(25.0, description="gravity model decay length")
    min_trip_km: float = 2.0

    def multiplier(self, hour: float) -> float:
        prof = self.custom_profile or TIME_PROFILES.get(self.time_profile, TIME_PROFILES["flat"])
        h = int(hour) % 24
        return float(prof[h])

    @field_validator("custom_profile")
    @classmethod
    def _len24(cls, v):
        if v is not None and len(v) != 24:
            raise ValueError("custom_profile needs 24 values")
        return v


class Incident(BaseModel):
    edge: str | None = Field(None, description="SUMO edge id; or use `km` along the mainline")
    km: float | None = None
    direction: Literal["NB", "SB"] | None = None
    lanes_closed: int = Field(1, ge=1)
    start_s: float = 600
    end_s: float = 1800
    kind: Literal["lane_closure", "incident"] = "lane_closure"


class CommsConfig(BaseModel):
    latency_s: float = Field(0.0, ge=0, description="delay between decision and delivery")
    loss_prob: float = Field(0.0, ge=0, le=1, description="probability a recommendation is lost")
    gps_error_m: float = Field(0.0, ge=0)


class ExperimentConfig(BaseModel):
    name: str = "unnamed"
    network: str = "heft_l1"
    seed: int = 1
    step_length: float = 0.5
    duration_s: float = 1800.0
    cooldown_s: float = 900.0
    demand: DemandConfig = Field(default_factory=DemandConfig)
    class_mix: dict[str, float] | None = None
    profile_mix: dict[str, float] | None = None
    adoption: float = Field(0.0, ge=0, le=1)
    acceptance: float = Field(1.0, ge=0, le=1, description="global multiplier on per-profile acceptance")
    policy: str = "P0"
    policy_params: dict = Field(default_factory=dict)
    control_interval_s: float = 2.0
    incidents: list[Incident] = Field(default_factory=list)
    comms: CommsConfig = Field(default_factory=CommsConfig)
    sumo_seed: int | None = Field(None, description="SUMO RNG seed (driver imperfection, lane-change randomness). "
                                  "Default = seed. Changing ONLY this gives a placebo run: same trips, "
                                  "different chaotic realisation — used to measure run-to-run noise.")

    @field_validator("policy")
    @classmethod
    def _policy(cls, v):
        if v not in POLICIES:
            raise ValueError(f"policy must be one of {POLICIES}")
        return v

    def demand_key(self) -> dict:
        """Fields that determine the trip list. Two configs with equal demand_key produce
        identical trips (same vehicles, origins, destinations, requested departures)."""
        return {"network": self.network, "seed": self.seed, "duration_s": self.duration_s,
                "demand": self.demand.model_dump(), "class_mix": self.class_mix, "profile_mix": self.profile_mix}

    def demand_hash(self) -> str:
        return hashlib.sha256(json.dumps(self.demand_key(), sort_keys=True).encode()).hexdigest()[:12]

    def config_hash(self) -> str:
        excl = {"sumo_seed"} if self.sumo_seed is None else set()   # keeps hashes of older configs stable
        return hashlib.sha256(self.model_dump_json(exclude=excl).encode()).hexdigest()[:12]
