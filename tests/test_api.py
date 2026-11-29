"""Backend API smoke tests (no live SUMO session)."""
import math

from fastapi.testclient import TestClient

from backend.flow_api.app import app, clean

c = TestClient(app)


def test_clean_removes_nan():
    assert clean({"a": [float("nan"), 1.0, float("inf")]}) == {"a": [None, 1.0, None]}


def test_meta_and_network_endpoints():
    assert c.get("/api/health").json()["ok"]
    o = c.get("/api/options").json()
    assert "P4" in o["policies"] and "heft_l1" in o["networks"]
    assert c.get("/api/network/heft_l1/geojson").status_code == 200
    assert c.get("/api/network/nope/interfaces").status_code == 404
    assert c.get("/api/live/status").json()["state"] in ("idle", "running", "paused", "finished", "error")


def test_kb_endpoint_is_valid_json():
    r = c.get("/api/kb/search", params={"q": "best strategy at 10% adoption"})
    assert r.status_code == 200 and "answer" in r.json()
