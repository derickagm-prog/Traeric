"""BRIDGE — FLOW Drive virtual device emulator (simulation only).

Conceptual hardware: front camera (lane detection), GPS, IMU, Bluetooth link to the phone,
haptic motor, LED, compact display, voice. The emulator shows ONLY what the selected
simulated vehicle would receive, and degrades honestly under faults:

* GPS error > 5 m           → lane-level advice withheld (cannot know the lane from GPS alone)
* camera blocked            → lane-level advice withheld (no lane detection)
* latency                   → advice older than its validity is dropped; age shown
* connection lost           → no new advice; device shows "offline"
"""
from __future__ import annotations

from dataclasses import asdict, dataclass

MPH = 2.23694


@dataclass
class FaultConfig:
    gps_error_m: float = 0.0
    latency_s: float = 0.0
    camera_blocked: bool = False
    connection_lost: bool = False


LANE_KINDS = ("exit_preparation", "merge_cooperation")


def device_view(v: dict, f: FaultConfig) -> dict:
    rec = v.get("recommendation")
    abstained, reason = False, ""
    lane_ok = not f.camera_blocked and f.gps_error_m <= 5.0
    if f.connection_lost:
        rec, abstained, reason = None, True, "connection lost — no new recommendations; drive normally"
    elif rec is not None and rec.get("reason") in LANE_KINDS and not lane_ok:
        rec, abstained, reason = None, True, ("lane-level localisation unavailable "
                                              f"({'camera blocked' if f.camera_blocked else f'GPS error {f.gps_error_m:.0f} m'})")
    elif rec is not None and f.latency_s > rec.get("valid_s", 0):
        rec, abstained, reason = None, True, f"advice expired in transit (latency {f.latency_s:.0f} s)"
    if rec is not None and rec.get("status") in ("expired", "lost"):
        rec = None
    n_lanes = v.get("n_lanes") or 1
    lane = v.get("lane")
    rec_lane, sugg_speed = None, None
    if rec is not None:
        ctx = rec.get("context", {})
        if rec.get("reason") in LANE_KINDS:
            rec_lane = ctx.get("target_lane")
        if rec.get("reason") in ("downstream_slowdown", "merge_gap"):
            sugg_speed = ctx.get("advised_mps")
    dist = v.get("distance_to_exit_m")
    return {
        "vehicle": v["id"],
        "display": {
            # lanes shown from the driver's perspective: 0 = rightmost
            "n_lanes": n_lanes, "current_lane": lane if lane_ok else None,
            "recommended_lane": rec_lane,
            "speed_mph": round(v["speed_mps"] * MPH, 1),
            "limit_mph": round((v.get("limit_mps") or 0) * MPH),
            "suggested_speed_mph": round(sugg_speed * MPH) if sugg_speed else None,
            "distance_to_exit_mi": round(dist / 1609.34, 2) if dist is not None and dist >= 0 else None,
            "destination": v.get("destination"),
            "connection": "offline" if f.connection_lost else ("degraded" if f.latency_s > 2 else "online"),
            "connected_user": v.get("connected"),
            "confidence": rec.get("confidence") if rec else None,
        },
        "alert": {"haptic": rec.get("haptic", "none") if rec else "none", "led": rec.get("led", "off") if rec else "off",
                  "voice": rec.get("voice") if rec else None, "text": rec.get("text") if rec else ""},
        "instruction": rec,
        "faults": asdict(f),
        "abstained": abstained or (not v.get("connected")),
        "abstain_reason": reason or ("" if v.get("connected") else "this simulated driver does not use FLOW"),
        "note": "Simulation only. FLOW never controls steering, throttle or brakes.",
    }
