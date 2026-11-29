"""SENTINEL — Hard safety constraints applied to every recommendation before actuation.

These are constraints, not reward terms: a rejected recommendation is never executed,
whatever its expected benefit. Each rejection carries a reason code and is counted in the
run audit. Limits are documented in SAFETY_REQUIREMENTS.md (S-1 … S-9).
"""
from __future__ import annotations

from dataclasses import dataclass, field

from flow.intelligence.types import Recommendation, VehicleObs


@dataclass
class SafetyLimits:
    min_speed_ratio: float = 0.40       # S-2 never advise below 40% of the limit …
    max_tau: float = 2.5                # S-4 advised headway ceiling [s]
    min_tau: float = 1.0                # S-4 never advise a *shorter* headway than 1.0 s
    min_lane_change_interval_s: float = 15.0   # S-5
    min_dist_to_edge_end_m: float = 60.0      # S-6 no lane advice right before a junction
    max_gps_error_for_lane_m: float = 5.0     # S-7 lane advice needs lane-level localisation
    max_state_age_s: float = 3.0              # S-8 stale information -> abstain
    min_issue_interval_s: float = 8.0         # S-9 anti-distraction rate limit


@dataclass
class FilterResult:
    ok: bool
    reason: str = ""


@dataclass
class SafetyFilter:
    limits: SafetyLimits = field(default_factory=SafetyLimits)
    last_lane_rec: dict[str, float] = field(default_factory=dict)
    last_issue: dict[str, float] = field(default_factory=dict)
    rejections: dict[str, int] = field(default_factory=dict)
    accepted: int = 0

    def check(self, rec: Recommendation, v: VehicleObs | None, t: float, *, lane_allowed=None,
              lane_length: float | None = None, state_age_s: float = 0.0, gps_error_m: float = 0.0,
              downstream_speed: float | None = None) -> FilterResult:
        L = self.limits
        if v is None:
            return self._rej("vehicle_not_in_network")
        if state_age_s > L.max_state_age_s:
            return self._rej("stale_information")                       # S-8
        if t - self.last_issue.get(rec.vid, -1e9) < L.min_issue_interval_s and rec.kind != "keep_lane":
            return self._rej("rate_limited")                            # S-9
        if rec.kind == "speed":
            if rec.value > v.limit + 1e-6:
                return self._rej("above_legal_limit")                    # S-1
            floor = L.min_speed_ratio * v.limit
            if downstream_speed is not None:
                floor = max(min(floor, downstream_speed), 0.0)
                if rec.value + 0.5 < downstream_speed * 0.9:
                    return self._rej("slower_than_downstream_traffic")   # S-3
            if rec.value < floor - 1e-6:
                return self._rej("below_minimum_speed")                  # S-2
        elif rec.kind in ("lane", "merge_yield"):
            target = int(rec.value)
            if gps_error_m > L.max_gps_error_for_lane_m:
                return self._rej("insufficient_localisation")            # S-7
            if not v.main:
                return self._rej("lane_advice_on_ramp")
            if target < 0 or target >= v.n_lanes or abs(target - v.lane) != 1:
                return self._rej("invalid_target_lane")
            if lane_allowed is not None and not lane_allowed(target):
                return self._rej("target_lane_closed_or_restricted")
            if lane_length is not None and lane_length - v.pos < L.min_dist_to_edge_end_m:
                return self._rej("too_close_to_junction")                # S-6
            if t - self.last_lane_rec.get(rec.vid, -1e9) < L.min_lane_change_interval_s:
                return self._rej("lane_change_too_frequent")             # S-5
            self.last_lane_rec[rec.vid] = t
        elif rec.kind == "gap":
            if not (L.min_tau <= rec.value <= L.max_tau):
                return self._rej("headway_out_of_bounds")                # S-4
        self.last_issue[rec.vid] = t
        self.accepted += 1
        return FilterResult(True)

    def _rej(self, reason: str) -> FilterResult:
        self.rejections[reason] = self.rejections.get(reason, 0) + 1
        return FilterResult(False, reason)
