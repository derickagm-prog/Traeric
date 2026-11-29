"""SENTINEL — Post-run audit. A run that fails any hard check is marked ``rejected``.

Checks for reward hacking / result manipulation:
  H-1 every requested trip accounted for (arrived + en_route + not_inserted == requested)
  H-2 collisions are reported (absolute collisions are a SUMO artefact at 0.5 s steps; the
      comparison-level veto in report.py rejects a strategy whose collisions exceed baseline)
  H-3 teleports not used to "clear" congestion (teleports above threshold -> flag)
  H-4 recommendations that broke a hard rule were never executed (filter is upstream,
      so executed <= issued and issued == proposed - rejected - not_connected)
  H-5 insertion backlog is reported (pending accounted in system time)
"""
from __future__ import annotations


def audit_run(summary: dict, max_teleports: int = 0) -> dict:
    issues = []
    tr = summary["trips"]
    if tr["arrived"] + tr["en_route"] + tr["not_inserted"] != tr["requested"]:
        issues.append("H-1 trip accounting mismatch")
    if summary.get("collisions", 0) > 0:
        issues.append(f"H-2(info) collisions={summary['collisions']}")
    if summary.get("teleports", 0) > max_teleports:
        issues.append(f"H-3 teleports={summary['teleports']}")
    c = summary.get("audit", {}).get("counters", {})
    if c.get("recs_executed", 0) + c.get("recs_cancelled", 0) > c.get("recs_accepted", 0):
        issues.append("H-4 executed more recommendations than issued")
    expected = c.get("recs_proposed", 0) - c.get("recs_rejected_safety", 0) - c.get("recs_rejected_not_connected", 0)
    if c.get("recs_issued", 0) != expected:
        issues.append("H-4 recommendation accounting mismatch")
    status = "rejected" if any(i.startswith(("H-1 ", "H-4")) for i in issues) else \
        ("flagged" if issues else "ok")
    return {"status": status, "issues": issues}
