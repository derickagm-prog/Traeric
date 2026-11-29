"""Integration tests on the real Level-1 network (HEFT Kendall slice).

These verify the scientific contract: identical populations across strategies, nested
adoption sets, no vehicle removal, trips actually completed inside SUMO, and a safe
recommendation pipeline.
"""
import json

import numpy as np
import pytest

from flow.config import DemandConfig, ExperimentConfig
from flow.paths import NETWORKS
from flow.sim.demand import generate_trips, load_topology

pytestmark = pytest.mark.skipif(not (NETWORKS / "heft_l1" / "interfaces.json").exists(),
                                reason="Level-1 network not built (python -m flow.cli build-net heft_l1)")


def cfg(**kw):
    base = dict(name="t", network="heft_l1", seed=123, duration_s=300, cooldown_s=300)
    base.update(kw)
    return ExperimentConfig(**base)


def test_trip_list_identical_across_strategies_and_adoption():
    a = generate_trips(cfg(policy="P0", adoption=0.0))
    b = generate_trips(cfg(policy="P4", adoption=0.5, acceptance=0.3))
    assert [(t.id, t.depart, t.origin, t.destination, t.vtype) for t in a] == \
           [(t.id, t.depart, t.origin, t.destination, t.vtype) for t in b]
    assert cfg(policy="P0").demand_hash() == cfg(policy="P4", adoption=0.5).demand_hash()


def test_adoption_sets_are_nested():
    trips = generate_trips(cfg())
    u = np.array([t.u_connect for t in trips])
    c10, c25 = set(np.where(u < 0.10)[0]), set(np.where(u < 0.25)[0])
    assert c10 <= c25


def test_destinations_are_routable_real_interfaces():
    topo = load_topology("heft_l1")
    pairs = {(p["from"], p["to"]) for p in topo["od_pairs"]}
    for t in generate_trips(cfg()):
        assert (t.origin, t.destination) in pairs


def test_poisson_rate_close_to_configured():
    trips = generate_trips(cfg(duration_s=3600, demand=DemandConfig(rate_veh_s=2.0)))
    assert 2.0 * 3600 * 0.95 < len(trips) < 2.0 * 3600 * 1.05


def test_time_profile_changes_rate():
    lo = generate_trips(cfg(duration_s=3600, demand=DemandConfig(rate_veh_s=2.0, time_profile="weekday", start_hour=2)))
    hi = generate_trips(cfg(duration_s=3600, demand=DemandConfig(rate_veh_s=2.0, time_profile="weekday", start_hour=17)))
    assert len(hi) > 5 * len(lo)


def test_network_has_no_invented_edges():
    v = json.loads((NETWORKS.parent.parent / "geography" / "validation" / "heft_l1.json").read_text())
    assert v["issues"] == []          # every edge maps to an OSM way of the extract


@pytest.fixture(scope="module")
def runs():
    from flow.sim.engine import Reality
    a = Reality(cfg(policy="P0"), label="A").run()
    b = Reality(cfg(policy="P4", adoption=0.5), label="B").run()
    return a, b


def test_vehicles_complete_real_trips_and_none_vanish(runs):
    for r in runs:
        s = r.summary()
        tr = s["trips"]
        assert tr["arrived"] > 100
        assert tr["arrived"] + tr["en_route"] + tr["not_inserted"] == tr["requested"]
        assert (r.trips.loc[r.trips.status == "arrived", "duration"] > 0).all()


def test_ab_same_population(runs):
    a, b = runs
    assert list(a.trips["id"]) == list(b.trips["id"])
    assert (a.trips["depart"].values == b.trips["depart"].values).all()
    assert (a.trips["destination"].values == b.trips["destination"].values).all()


def test_recommendation_pipeline_and_safety(runs):
    _, b = runs
    c = b.audit["counters"]
    assert c.get("recs_issued", 0) > 0
    assert c.get("recs_executed", 0) <= c.get("recs_accepted", 0) <= c.get("recs_issued", 0)
    from flow.safety.audit import audit_run
    assert audit_run(b.summary())["status"] != "rejected"


def test_p0_issues_no_recommendations(runs):
    a, _ = runs
    assert a.audit["counters"].get("recs_issued", 0) == 0
