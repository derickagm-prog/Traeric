"""GEO/METRICS — FDOT Annual Average Daily Traffic (AADT) for HEFT and demand calibration v0.

Source (real, public): FDOT Transportation Data and Analytics, ArcGIS FeatureServer
`Annual_Average_Daily_Traffic_TDA` (layer 0), roadways 8747xxxx (HEFT mainline 87471000 and ramps),
year 2025. Fields: AADT (two-way veh/day), KFCTR (% of AADT in the design/peak hour),
DFCTR (% in the peak direction), TFCTR (% trucks).

Calibration v0 (documented, deliberately simple):
  observed peak-hour directional volume per mainline segment  q_obs = AADT · K/100 · D/100
  modelled flow per unit demand rate                           q_mod = Σ_OD P(OD) · 3600 · [segment ∈ path(OD)]
  → per-direction scale  rate_dir = median(q_obs / q_mod)   (robust to segment outliers)
The fitted rate and per-direction multipliers are written to
`geography/processed/fdot_calibration_<net>.json` with fit diagnostics. Demand built from it is
labelled **calibrated (v0)**: only the aggregate level and directional split are fitted; the OD
structure remains the synthetic gravity model.
"""
from __future__ import annotations

import json
import urllib.parse
import urllib.request
from pathlib import Path

import numpy as np

from flow.paths import GEO_PROCESSED, GEO_RAW, NETWORKS

URL = ("https://services1.arcgis.com/O1JpcwDW8sjYuddV/arcgis/rest/services/"
       "Annual_Average_Daily_Traffic_TDA/FeatureServer/0/query")
RAW = GEO_RAW / "fdot" / "aadt_heft_2025.geojson"


def fetch(out: Path = RAW) -> Path:
    q = {"where": "ROADWAY LIKE '8747%'", "outFields": "*", "returnGeometry": "true", "outSR": "4326",
         "resultRecordCount": "2000", "f": "geojson"}
    req = urllib.request.Request(URL + "?" + urllib.parse.urlencode(q),
                                 headers={"User-Agent": "FLOW-traffic-research-sim/0.1"})
    out.parent.mkdir(parents=True, exist_ok=True)
    out.write_bytes(urllib.request.urlopen(req, timeout=90).read())
    return out


def mainline_segments(raw: Path = RAW) -> list[dict]:
    d = json.loads(raw.read_text())
    out = []
    for f in d["features"]:
        p = f["properties"]
        if p["ROADWAY"] != "87471000":       # HEFT mainline in Miami-Dade
            continue
        coords = f["geometry"]["coordinates"]
        if f["geometry"]["type"] == "MultiLineString":
            coords = [c for part in coords for c in part]
        out.append({"begin_mi": p["BEGIN_POST"], "end_mi": p["END_POST"], "aadt": p["AADT"], "flag": p["AADTFLG"],
                    "k": p["KFCTR"], "d": p["DFCTR"], "t": p["TFCTR"], "site": p["COSITE"], "year": p["YEAR_"],
                    "coords": coords})
    return sorted(out, key=lambda s: s["begin_mi"])


def calibrate(network: str, raw: Path = RAW) -> dict:
    import sumolib

    from flow.config import ExperimentConfig
    from flow.geo.topology import _polyline_project
    from flow.sim.demand import load_topology, od_weights

    topo = load_topology(network)
    net = sumolib.net.readNet(str(NETWORKS / network / f"{network}.net.xml"), withInternal=False)
    nb = [net.getEdge(e) for e in topo["nb_path"]]
    poly = np.array([pt for e in nb for pt in e.getShape()])
    cum = np.concatenate([[0.0], np.cumsum(np.sqrt(((poly[1:] - poly[:-1]) ** 2).sum(1)))])
    ref_km = cum[-1] / 1000

    segs = []
    for s in mainline_segments(raw):
        xy = np.array([net.convertLonLat2XY(lon, lat) for lon, lat in s["coords"]])
        km = _polyline_project(poly, cum, xy) / 1000
        # keep only segments whose geometry lies on this network's reference line
        dist = np.min(np.sqrt(((xy[:, None, :] - poly[None, :, :]) ** 2).sum(-1)), axis=1)
        if np.median(dist) > 150:
            continue
        lo, hi = float(np.percentile(km, 5)), float(np.percentile(km, 95))
        if hi - lo < 0.3 or lo < 0.2 or hi > ref_km - 0.2:
            continue
        q_peak_dir = s["aadt"] * s["k"] / 100 * s["d"] / 100
        segs.append({**{k: v for k, v in s.items() if k != "coords"}, "km0": round(lo, 3), "km1": round(hi, 3),
                     "q_peak_dir_vph": round(q_peak_dir), "q_peak_twoway_vph": round(s["aadt"] * s["k"] / 100)})

    # modelled mainline flow per unit aggregate rate (1 veh/s) with the synthetic OD structure
    cfg = ExperimentConfig(network=network)
    pairs, probs = od_weights(topo, cfg)
    edges = topo["edges"]
    entries = {e["id"]: e for e in topo["entries"]}
    exits = {e["id"]: e for e in topo["exits"]}
    mod = {d: np.zeros(len(segs)) for d in ("NB", "SB")}
    mids = [(s["km0"] + s["km1"]) / 2 for s in segs]
    for p, pr in zip(pairs, probs):
        path, _ = net.getShortestPath(net.getEdge(entries[p["from"]]["edge"]), net.getEdge(exits[p["to"]]["edge"]))
        hit = set()
        for e in path or []:
            info = edges[e.getID()]
            if not info["main"]:
                continue
            lo, hi = sorted((info["km_start"], info["km_end"]))
            for i, m in enumerate(mids):
                if lo <= m <= hi:
                    hit.add((info["dir"], i))          # each vehicle counted once per segment
        for d, i in hit:
            mod[d][i] += pr * 3600
    fit = {}
    for d in ("NB", "SB"):
        obs = np.array([s["q_peak_dir_vph"] for s in segs], float)
        m = mod[d]
        ok = m > 1e-6
        ratio = obs[ok] / m[ok]
        fit[d] = {"rate_veh_s": float(np.median(ratio)) if ok.any() else None, "n_segments": int(ok.sum()),
                  "ratio_iqr": [float(np.percentile(ratio, 25)), float(np.percentile(ratio, 75))] if ok.any() else None}
        for i, s in enumerate(segs):
            s[f"model_{d}_per_unit_rate_vph"] = round(float(m[i]), 1)
    rates = [fit[d]["rate_veh_s"] for d in ("NB", "SB") if fit[d]["rate_veh_s"]]
    rate = float(np.mean(rates)) if rates else None
    out = {"network": network, "source": "FDOT TDA Annual_Average_Daily_Traffic_TDA (2025), roadway 87471000",
           "provenance": "real (FDOT AADT, K, D factors); calibration v0 = aggregate level + direction split only",
           "segments": segs, "fit": fit,
           "calibrated_peak_hour": {"rate_veh_s": rate,
                                    "direction_multipliers": {d: fit[d]["rate_veh_s"] / rate for d in fit if fit[d]["rate_veh_s"]}
                                    if rate else {}},
           "note": ("Peak direction volumes AADT·K·D are applied to both directions (FDOT D is the peak-direction "
                    "share; the counter-peak is lower). This over-estimates counter-peak demand — documented limitation.")}
    GEO_PROCESSED.mkdir(parents=True, exist_ok=True)
    (GEO_PROCESSED / f"fdot_calibration_{network}.json").write_text(json.dumps(out, indent=1))
    return out


if __name__ == "__main__":
    import sys
    if "--fetch" in sys.argv:
        print(fetch())
    for n in [a for a in sys.argv[1:] if not a.startswith("--")] or ["heft_l1", "heft_l2"]:
        r = calibrate(n)
        print(n, len(r["segments"]), "segments", json.dumps(r["fit"]), r["calibrated_peak_hour"])
