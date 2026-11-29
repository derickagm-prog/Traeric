from flow.intelligence.types import Recommendation, VehicleObs
from flow.safety.filter import SafetyFilter


def veh(**kw):
    base = dict(vid="v1", edge="e1", lane=1, n_lanes=3, pos=100.0, speed=25.0, accel=0.0, limit=26.8,
                main=True, dir="NB", km=5.0, connected=True, exit_km=None, destination="out_x")
    base.update(kw)
    return VehicleObs(**base)


def rec(kind, value, **kw):
    return Recommendation("v1", kind, value, "test", "P1", 0.0, **kw)


def test_rejects_speed_above_legal_limit():
    f = SafetyFilter()
    assert not f.check(rec("speed", 30.0), veh(), 0.0).ok
    assert f.rejections["above_legal_limit"] == 1


def test_rejects_speed_below_floor_and_below_downstream():
    f = SafetyFilter()
    assert not f.check(rec("speed", 5.0), veh(), 0.0).ok                      # < 40 % of limit
    f = SafetyFilter()
    assert not f.check(rec("speed", 10.0), veh(), 0.0, downstream_speed=20.0).ok  # slower than traffic ahead


def test_accepts_reasonable_speed_advice():
    f = SafetyFilter()
    assert f.check(rec("speed", 20.0), veh(), 0.0, downstream_speed=17.0).ok


def test_lane_rules():
    f = SafetyFilter()
    assert not f.check(rec("lane", 3), veh(), 0.0).ok                     # skip two lanes / out of range
    assert not f.check(rec("lane", 0), veh(main=False), 0.0).ok           # on a ramp
    assert not f.check(rec("lane", 0), veh(), 0.0, lane_allowed=lambda i: False).ok   # closed lane
    assert not f.check(rec("lane", 0), veh(pos=980.0), 0.0, lane_length=1000.0).ok   # junction too close
    assert not f.check(rec("lane", 0), veh(), 0.0, gps_error_m=12.0).ok    # insufficient localisation
    f = SafetyFilter()
    assert f.check(rec("lane", 0), veh(), 0.0, lane_length=1000.0).ok
    assert not f.check(rec("lane", 1), veh(lane=0), 10.0).ok              # S-5: < 15 s since last lane advice
    f2 = SafetyFilter()
    assert f2.check(rec("lane", 0), veh(), 0.0).ok
    assert not f2.check(rec("lane", 0), veh(), 9.0).ok                    # rate limited (S-9 / S-5)


def test_headway_bounds_and_stale_info():
    f = SafetyFilter()
    assert not f.check(rec("gap", 0.6), veh(), 0.0).ok
    assert not f.check(rec("gap", 1.6), veh(), 0.0, state_age_s=10).ok
    assert f.check(rec("gap", 1.6), veh(), 0.0).ok
