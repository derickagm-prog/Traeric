"""HUMAN — driver profiles and vehicle classes → SUMO vType definitions.

All values are synthetic modelling assumptions (see profiles.yaml header).
"""
from __future__ import annotations

from dataclasses import dataclass
from functools import lru_cache
from pathlib import Path
from xml.sax.saxutils import quoteattr

import yaml

from flow.paths import ROOT

PROFILES_YAML = ROOT / "simulation" / "vehicle_models" / "profiles.yaml"


@dataclass(frozen=True)
class DriverProfile:
    name: str
    tau: float
    sigma: float
    speed_factor: float
    speed_dev: float
    action_step: float
    lc_assertive: float
    lc_speed_gain: float
    lc_cooperative: float
    lc_keep_right: float
    impatience: float
    accept_prob: float
    instruction_reaction: float


@dataclass(frozen=True)
class VehicleClass:
    name: str
    vclass: str
    length: float
    min_gap: float
    accel: float
    decel: float
    emergency_decel: float
    max_speed: float
    emission: str
    persons: float


@dataclass(frozen=True)
class BehaviourCatalog:
    profiles: dict[str, DriverProfile]
    classes: dict[str, VehicleClass]
    default_class_mix: dict[str, float]
    default_profile_mix: dict[str, float]

    def type_id(self, cls: str, profile: str) -> str:
        return f"{cls}__{profile}"

    def combos(self) -> list[tuple[str, str]]:
        out = []
        for c in self.classes:
            profs = ["commercial"] if c == "truck" else [p for p in self.profiles if p != "commercial"]
            out.extend((c, p) for p in profs)
        return out

    def vtypes_xml(self, step_length: float) -> str:
        lines = []
        for c, p in self.combos():
            vc, pr = self.classes[c], self.profiles[p]
            action = max(step_length, round(pr.action_step / step_length) * step_length)
            attrs = {
                "id": self.type_id(c, p), "vClass": vc.vclass, "length": vc.length, "minGap": vc.min_gap,
                "accel": vc.accel, "decel": vc.decel, "emergencyDecel": vc.emergency_decel,
                "apparentDecel": vc.decel, "maxSpeed": vc.max_speed, "emissionClass": vc.emission,
                "carFollowModel": "Krauss", "tau": pr.tau, "sigma": pr.sigma,
                "speedFactor": f"normc({pr.speed_factor},{pr.speed_dev},0.6,1.5)",
                "actionStepLength": action, "laneChangeModel": "LC2013",
                "lcAssertive": pr.lc_assertive, "lcSpeedGain": pr.lc_speed_gain,
                "lcCooperative": pr.lc_cooperative, "lcKeepRight": pr.lc_keep_right,
                "impatience": pr.impatience, "personNumber": max(1, round(vc.persons)),
            }
            if c == "truck":
                attrs["guiShape"] = "truck"
            body = " ".join(f"{k}={quoteattr(str(v))}" for k, v in attrs.items())
            lines.append(f"    <vType {body}/>")
        return "\n".join(lines)


@lru_cache(maxsize=4)
def load_catalog(path: Path = PROFILES_YAML) -> BehaviourCatalog:
    raw = yaml.safe_load(Path(path).read_text())
    profiles = {k: DriverProfile(name=k, **v) for k, v in raw["profiles"].items()}
    for p in profiles.values():
        # SUMO's Krauss model is only collision-free when the reaction interval <= headway tau
        if p.action_step > p.tau:
            raise ValueError(f"profile {p.name}: action_step {p.action_step} > tau {p.tau}")
        if not 0 <= p.accept_prob <= 1 or not 0 <= p.sigma <= 1:
            raise ValueError(f"profile {p.name}: probability out of range")
    classes = {k: VehicleClass(name=k, **v) for k, v in raw["classes"].items()}
    return BehaviourCatalog(profiles, classes, raw["default_class_mix"], raw["default_profile_mix"])
