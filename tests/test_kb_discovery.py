"""Knowledge base and discovery engine honesty tests on a synthetic (fixture) report."""
import json

import pytest


def _eff(rel, lo, hi, n=5):
    return {"label": "x", "n": n, "mean_a": 1, "mean_b": 1 + rel, "mean_rel_change": rel, "ci95_rel": [lo, hi],
            "wilcoxon_p": 0.05, "direction": "improved" if rel < 0 else "worsened",
            "ci_excludes_zero": (lo > 0 or hi < 0)}


KEYS = ["mean_system_time_s", "total_person_hours", "trips.arrived", "mean_insertion_wait_s", "p95_system_time_s",
        "hard_brakes", "emergency_brakes", "lane_changes", "congested_km_h", "co2_kg"]


def _comp(pol, ad, st, eb=(0.0, -0.1, 0.1)):
    eff = {k: _eff(0.0, -0.01, 0.01) for k in KEYS}
    eff["mean_system_time_s"] = _eff(*st)
    eff["emergency_brakes"] = _eff(*eb)
    return {"policy": pol, "adoption": ad, "acceptance": 1.0, "n_seeds": 5, "seeds": [1, 2, 3, 4, 5],
            "effects": eff, "effects_robust": None,
            "equity": {"by_profile": [], "by_direction": [], "worst_od_group": []},
            "sentinel": {"statuses": ["ok"] * 5, "rejected": 0, "veto": [], "filter_rejections": {},
                         "recs_issued": 1, "recs_accepted": 1}}


@pytest.fixture()
def env(tmp_path, monkeypatch):
    import flow.discovery.engine as de
    import flow.kb.store as ks
    rep_dir, disc_dir, kb_dir = tmp_path / "reports", tmp_path / "disc", tmp_path / "kb"
    rep_dir.mkdir()
    rep = {"group": "g1", "payload": {"split": "validation", "base": {"network": "heft_l1", "demand": {"rate_veh_s": 2.0}}},
           "baseline_seeds": [1, 2, 3, 4, 5],
           "comparisons": [_comp("P1", 0.1, (-0.02, -0.03, -0.01)), _comp("P1", 0.25, (-0.03, -0.04, -0.02)),
                           _comp("P2", 0.1, (0.0, -0.01, 0.01)),
                           _comp("P3", 0.1, (-0.02, -0.03, -0.01), eb=(0.5, 0.2, 0.8))]}
    (rep_dir / "g1.json").write_text(json.dumps(rep))
    monkeypatch.setattr(de, "REPORTS", rep_dir)
    monkeypatch.setattr(de, "DISCOVERIES", disc_dir)
    monkeypatch.setattr(ks, "REPORTS", rep_dir)
    monkeypatch.setattr(ks, "DISCOVERIES", disc_dir)
    monkeypatch.setattr(ks, "KB_DIR", kb_dir)
    return de, ks


def test_discovery_statuses(env):
    de, _ = env
    out = {d["policy"]: d for d in de.discover_from_group("g1")}
    assert out["P1"]["status"] == "supported"      # significant at 2 levels on validation seeds (not test)
    assert out["P2"]["status"] == "null"
    assert out["P3"]["status"] == "vetoed"         # faster but emergency braking significantly worse
    again = {d["policy"]: d["id"] for d in de.discover_from_group("g1")}
    assert again == {p: d["id"] for p, d in out.items()}   # stable ids


def test_kb_admits_missing_evidence(env):
    _, ks = env
    kb = ks.KnowledgeBase()
    kb.index_all()
    a = kb.answer("What happens with 5% adoption?")
    assert not a["sufficient"] and a["proposed_experiment"]["adoptions"] == [0.05]
    a = kb.answer("Which policy works best between Homestead and Doral?")
    assert not a["sufficient"]                   # evidence only covers the L1 Kendall slice
    a = kb.answer("Best strategy with 10% adoption?")
    assert a["sufficient"] and a["evidence"] and a["evidence"][0]["id"].startswith("g1:")
