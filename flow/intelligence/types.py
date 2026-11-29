"""Shared types between policies (NEURAL), safety filter (SENTINEL), engine (FLUX) and
driver translation (BRIDGE)."""
from __future__ import annotations

from dataclasses import dataclass, field
from typing import Literal

RecKind = Literal["speed", "lane", "gap", "merge_yield", "keep_lane"]


@dataclass
class Recommendation:
    vid: str
    kind: RecKind
    value: float                     # speed [m/s] | target lane index | tau [s]
    reason: str                      # machine reason code, e.g. "downstream_slowdown"
    policy: str
    issued_t: float
    valid_s: float = 20.0
    confidence: float = 0.5
    est_benefit: str = ""            # qualitative, e.g. "dampens shockwave at km 12.4"
    context: dict = field(default_factory=dict)
    id: str = ""


@dataclass
class VehicleObs:
    vid: str
    edge: str
    lane: int
    n_lanes: int
    pos: float                       # lane position [m]
    speed: float
    accel: float
    limit: float                     # legal limit of the current lane [m/s]
    main: bool
    dir: str
    km: float                        # chainage along NB reference [km]
    connected: bool
    exit_km: float | None            # chainage of this vehicle's exit diverge (None = through)
    destination: str
    best_lane: int | None = None     # nearest lane that continues on the route (SUMO bestLanes)


@dataclass
class SegmentObs:
    dir: str
    idx: int
    km0: float
    km1: float
    n: int
    lanes: float
    mean_speed: float
    speed_std: float
    density: float                   # veh / km / lane
    limit: float


@dataclass
class Observation:
    t: float
    vehicles: dict[str, VehicleObs]
    segments: dict[str, list[SegmentObs]]  # by direction, ordered in travel direction
    ramp_queues: dict[str, int]            # entry id -> vehicles on the ramp + pending insertion
    merges: list[dict]                     # [{entry, dir, km, edge}]
    adoption: float
    pending: int = 0                       # vehicles waiting to enter the network (insertion backlog)
