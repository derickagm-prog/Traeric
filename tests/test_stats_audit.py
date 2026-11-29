import numpy as np

from flow.metrics.stats import bootstrap_ci, paired_effect
from flow.safety.audit import audit_run


def test_bootstrap_ci_contains_mean():
    x = np.random.default_rng(0).normal(10, 1, 200)
    lo, hi = bootstrap_ci(x)
    assert lo < x.mean() < hi


def test_paired_effect_detects_improvement():
    a = np.array([100, 110, 120, 130, 140, 150.0])
    b = a * 0.9
    e = paired_effect(a, b)
    assert e["direction"] == "improved" and e["ci_excludes_zero"]
    assert abs(e["mean_rel_change"] + 0.1) < 1e-9


def _summary(**kw):
    s = {"trips": {"requested": 10, "arrived": 6, "en_route": 3, "not_inserted": 1},
         "collisions": 0, "teleports": 0,
         "audit": {"counters": {"recs_proposed": 10, "recs_rejected_safety": 2,
                                "recs_rejected_not_connected": 0, "recs_issued": 8, "recs_accepted": 6,
                                "recs_executed": 5, "recs_cancelled": 1}}}
    s.update(kw)
    return s


def test_audit_ok_and_rejections():
    assert audit_run(_summary())["status"] == "ok"
    bad = _summary(trips={"requested": 10, "arrived": 6, "en_route": 1, "not_inserted": 1})
    assert audit_run(bad)["status"] == "rejected"          # a vehicle vanished
    assert audit_run(_summary(collisions=1))["status"] == "flagged"   # veto happens at comparison level
    assert audit_run(_summary(teleports=3))["status"] == "flagged"


def test_no_false_certainty_with_few_seeds():
    e = paired_effect(np.array([100.0, 100.0]), np.array([90.0, 91.0]))
    assert not e["ci_excludes_zero"]
    assert np.isnan(e["ci95_rel"][0])
