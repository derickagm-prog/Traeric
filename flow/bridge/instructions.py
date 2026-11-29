"""BRIDGE — Translate machine recommendations into short, non-distracting driver instructions.

Rules (see SAFETY_REQUIREMENTS.md, S-10..S-12):
* one active instruction at a time; max one new instruction per 8 s (enforced by SENTINEL);
* wording is advisory ("when safe"), never imperative about manoeuvres;
* abstain when localisation/sensing is insufficient (``abstain`` reason).
"""
from __future__ import annotations

from dataclasses import dataclass, field

from flow.intelligence.types import Recommendation

MPH = 2.23694


@dataclass
class DriverInstruction:
    id: str
    text: str
    voice: str | None
    haptic: str            # none | soft | short
    led: str               # off | blue | amber | green
    reason: str
    explanation: str
    context: dict
    confidence: float
    valid_s: float
    est_benefit: str
    safety_constraints: list[str] = field(default_factory=list)
    cancel_if: list[str] = field(default_factory=list)


def to_instruction(rec: Recommendation) -> DriverInstruction:
    k = rec.kind
    if k == "speed":
        mph = int(round(rec.value * MPH / 5.0) * 5)
        text = f"Ease to about {mph} mph — slowdown ahead" if rec.reason == "downstream_slowdown" \
            else f"Hold about {mph} mph to open a merge gap"
        return DriverInstruction(rec.id, text, None, "soft", "amber", rec.reason,
                                 rec.est_benefit, rec.context, rec.confidence, rec.valid_s, rec.est_benefit,
                                 ["never above posted limit", "gradual (≤1 m/s²)", "not slower than traffic ahead"],
                                 ["traffic ahead clears", "driver brakes or overrides", "validity expires"])
    if k == "lane":
        dist = rec.context.get("dist_to_exit_km")
        miles = f"{dist * 0.621:.1f} mi" if dist is not None else "ahead"
        text = f"Your exit is in {miles}. When safe, move one lane toward it"
        return DriverInstruction(rec.id, text, f"Exit in {miles}. Move over when safe.", "short", "blue",
                                 rec.reason, rec.est_benefit, rec.context, rec.confidence,
                                 rec.valid_s, rec.est_benefit,
                                 ["only when the gap is safe", "one lane at a time", "not within 60 m of a junction"],
                                 ["no safe gap", "exit passed", "validity expires"])
    if k == "merge_yield":
        return DriverInstruction(rec.id, "Merging traffic ahead — if the left lane is clear, you may move left",
                                 None, "soft", "green", rec.reason, rec.est_benefit, rec.context, rec.confidence,
                                 rec.valid_s, rec.est_benefit,
                                 ["optional courtesy", "only with a safe gap"], ["merge clears", "no safe gap"])
    if k == "gap":
        return DriverInstruction(rec.id, "Stop-and-go ahead — keep a slightly longer gap",
                                 None, "soft", "amber", rec.reason, rec.est_benefit, rec.context, rec.confidence,
                                 rec.valid_s, rec.est_benefit, ["headway between 1.0 and 2.5 s"],
                                 ["flow stabilises", "validity expires"])
    return DriverInstruction(rec.id, "Keep your lane — no change needed yet", None, "none", "off", rec.reason,
                             rec.est_benefit, rec.context, rec.confidence, rec.valid_s, rec.est_benefit)


def abstain(reason: str) -> DriverInstruction:
    return DriverInstruction("", "", None, "none", "off", "abstain", reason, {}, 0.0, 0.0, "",
                             ["insufficient information → no specific instruction"], [])
