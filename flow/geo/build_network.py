"""GEO — Build SUMO networks from the raw OSM extract and validate them.

Networks:
  heft_l2  Level 2 — the whole Homestead Extension of Florida's Turnpike (SR 821) + ramps.
  heft_l1  Level 1 — a reduced, verifiable slice of the same extract (geo bounding box).

Nothing is invented: netconvert only keeps highway=motorway / motorway_link from OSM.
Where OSM lacks `lanes` or `maxspeed`, netconvert falls back to its type-map defaults; every
such case is written to geography/validation/<net>.json and labelled `estimated`.
"""
from __future__ import annotations

import argparse
import json
import subprocess
import xml.etree.ElementTree as ET
from pathlib import Path

from flow.paths import GEO_RAW, GEO_VALIDATION, NETWORKS

RAW_OSM = GEO_RAW / "heft_sr821.osm"

NETWORK_SPECS: dict[str, dict] = {
    "heft_l2": {"description": "Level 2: full HEFT (SR 821) Florida City -> Turnpike mainline, all ramps",
                "bbox": None},
    # Kendall slice: SW 152 St (Don Shula Expwy interchange) .. SW 40 St (Bird Rd), both directions.
    "heft_l1": {"description": "Level 1: HEFT slice SW 152 St .. SW 40 St (Kendall), incl. SR 874 interchange",
                "bbox": (-80.41, 25.615, -80.355, 25.745)},
}


def netconvert(osm: Path, out: Path, bbox: tuple | None) -> list[str]:
    cmd = [
        "netconvert", "--osm-files", str(osm), "--output-file", str(out),
        "--keep-edges.by-type", "highway.motorway,highway.motorway_link",
        "--remove-edges.isolated", "true",
        "--geometry.remove", "true", "--junctions.join", "true",
        "--ramps.guess", "false",            # never invent ramps / acceleration lanes
        "--osm.lane-access", "true", "--osm.turn-lanes", "false",
        "--output.original-names", "true", "--output.street-names", "true",
        "--proj.utm", "true", "--offset.disable-normalization", "false",
        "--tls.discard-loaded", "true", "--no-turnarounds", "true",
        "--keep-edges.components", "1" if bbox is None else "0",
        "--verbose", "false",
    ]
    if bbox:
        cmd += ["--keep-edges.in-geo-boundary", ",".join(map(str, bbox))]
    out.parent.mkdir(parents=True, exist_ok=True)
    proc = subprocess.run(cmd, capture_output=True, text=True)
    if proc.returncode != 0:
        raise RuntimeError(f"netconvert failed:\n{proc.stderr[-4000:]}")
    return [ln for ln in proc.stderr.splitlines() if ln.strip()]


def osm_way_tags(osm: Path) -> dict[str, dict]:
    out = {}
    for _, el in ET.iterparse(osm, events=("end",)):
        if el.tag == "way":
            out[el.get("id")] = {t.get("k"): t.get("v") for t in el.findall("tag")}
            el.clear()
        elif el.tag == "node":
            el.clear()
    return out


def validate(net_path: Path, osm: Path, warnings: list[str]) -> dict:
    import sumolib

    net = sumolib.net.readNet(str(net_path), withInternal=False)
    tags = osm_way_tags(osm)
    defaulted_lanes, defaulted_speed, issues = [], [], []
    lane_hist: dict[int, int] = {}
    total_km = {"motorway": 0.0, "motorway_link": 0.0}
    for e in net.getEdges():
        etype = e.getType().replace("highway.", "")
        total_km[etype] = total_km.get(etype, 0.0) + e.getLength() / 1000
        orig = sorted({w for ln in e.getLanes() for w in (ln.getParam("origId") or "").split()})
        lane_hist[e.getLaneNumber()] = lane_hist.get(e.getLaneNumber(), 0) + 1
        for wid in orig:
            t = tags.get(wid)
            if t is None:
                issues.append({"edge": e.getID(), "issue": f"origId {wid} not in extract"})
                continue
            if "lanes" not in t and "lanes:forward" not in t:
                defaulted_lanes.append({"edge": e.getID(), "osm_way": wid, "type": etype, "lanes_used": e.getLaneNumber()})
            if "maxspeed" not in t:
                defaulted_speed.append({"edge": e.getID(), "osm_way": wid, "type": etype,
                                        "speed_used_mps": round(e.getSpeed(), 2)})
    sources = [e.getID() for e in net.getEdges() if not e.getIncoming()]
    sinks = [e.getID() for e in net.getEdges() if not e.getOutgoing()]
    return {
        "network": net_path.parent.name,
        "edges": len(net.getEdges()), "nodes": len(net.getNodes()),
        "km": {k: round(v, 2) for k, v in total_km.items()},
        "lane_count_histogram": dict(sorted(lane_hist.items())),
        "sources": len(sources), "sinks": len(sinks),
        "defaulted_lane_counts": defaulted_lanes,
        "defaulted_speed_limits": defaulted_speed,
        "issues": issues,
        "netconvert_warnings": warnings[:200],
        "provenance": {
            "geometry": "real (OpenStreetMap)",
            "lanes": "real where tagged, otherwise estimated (netconvert type-map default)",
            "speed_limits": "real where tagged (maxspeed), otherwise estimated (type-map default)",
        },
    }


def inherit_missing_mainline_speeds(net_path: Path, osm: Path) -> list[dict]:
    """Mainline edges whose OSM ways lack ``maxspeed`` would get netconvert's motorway default
    (39.44 m/s ≈ 88 mph — above any Florida limit). Instead they inherit the speed of the nearest
    tagged mainline neighbour (upstream first, then downstream). Labelled `estimated (inherited)`."""
    import sumolib

    net = sumolib.net.readNet(str(net_path), withInternal=False)
    tags = osm_way_tags(osm)

    def tagged(e):
        ids = {w for ln in e.getLanes() for w in (ln.getParam("origId") or "").split()}
        return bool(ids) and all("maxspeed" in tags.get(w, {}) for w in ids)

    patches = []
    for e in net.getEdges():
        if e.getType() != "highway.motorway" or tagged(e):
            continue
        found = None
        for direction in ("in", "out"):
            frontier, seen = [e], {e.getID()}
            for _ in range(20):
                nxt = []
                for x in frontier:
                    for y in (x.getIncoming() if direction == "in" else x.getOutgoing()):
                        if y.getID() in seen or y.getType() != "highway.motorway":
                            continue
                        seen.add(y.getID())
                        if tagged(y):
                            found = (y.getID(), y.getSpeed())
                            break
                        nxt.append(y)
                    if found:
                        break
                if found or not nxt:
                    break
                frontier = nxt
            if found:
                break
        if found:
            patches.append({"edge": e.getID(), "from_edge": found[0], "speed": found[1], "was": e.getSpeed()})
    if patches:
        patch = net_path.with_suffix(".speedpatch.edg.xml")
        patch.write_text("<edges>\n" + "\n".join(f'    <edge id="{p["edge"]}" speed="{p["speed"]:.4f}"/>'
                                                for p in patches) + "\n</edges>\n")
        tmp = net_path.with_suffix(".tmp.xml")
        proc = subprocess.run(["netconvert", "-s", str(net_path), "-e", str(patch), "-o", str(tmp),
                               "--offset.disable-normalization", "true"], capture_output=True, text=True)
        if proc.returncode != 0:
            raise RuntimeError(proc.stderr[-3000:])
        tmp.replace(net_path)
        patch.unlink()
    return patches


def build(name: str, osm: Path = RAW_OSM) -> dict:
    spec = NETWORK_SPECS[name]
    out_dir = NETWORKS / name
    net_path = out_dir / f"{name}.net.xml"
    warnings = netconvert(osm, net_path, spec["bbox"])
    inherited = inherit_missing_mainline_speeds(net_path, osm)
    report = validate(net_path, osm, warnings)
    report["mainline_speed_inherited"] = inherited
    report["provenance"]["speed_limits"] += "; mainline edges without maxspeed inherit the nearest tagged mainline value"
    report["description"] = spec["description"]
    report["bbox"] = spec["bbox"]
    GEO_VALIDATION.mkdir(parents=True, exist_ok=True)
    (GEO_VALIDATION / f"{name}.json").write_text(json.dumps(report, indent=2))
    from flow.geo.topology import build_topology

    topo = build_topology(name)
    report["interfaces"] = {"entries": len(topo["entries"]), "exits": len(topo["exits"])}
    return report


def main() -> None:
    ap = argparse.ArgumentParser()
    ap.add_argument("networks", nargs="*", default=list(NETWORK_SPECS))
    a = ap.parse_args()
    for n in a.networks:
        r = build(n)
        print(json.dumps({k: r[k] for k in ("network", "edges", "km", "lane_count_histogram", "sources",
                                            "sinks", "interfaces")}, indent=1))
        print(f"  defaulted lane counts: {len(r['defaulted_lane_counts'])}  "
              f"defaulted speeds: {len(r['defaulted_speed_limits'])}  issues: {len(r['issues'])}")


if __name__ == "__main__":
    main()
