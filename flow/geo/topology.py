"""GEO — Derive the corridor topology from a built SUMO network.

Produces simulation/networks/<net>/interfaces.json and <net>.geojson:

* entries: edges without predecessors (where vehicles are generated)
    - ``boundary``: mainline end of the modelled corridor (external through traffic)
    - ``ramp``: on-ramp whose upstream end touches a local street or another motorway
* exits:   edges without successors (where vehicles leave)
* direction (NB/SB) and chainage (km along the northbound reference line) for every
  mainline edge, plus diverge/merge chainage for every ramp interface.

Names come from the OSM ways the ramp terminal touches (crawl manifest); a ramp with no
named neighbour keeps the OSM node id. Nothing is renamed by hand.
"""
from __future__ import annotations

import html
import json
from collections import deque
from pathlib import Path

import numpy as np

from flow.paths import GEO_RAW, NETWORKS

MANIFEST = GEO_RAW / "heft_sr821.manifest.json"


def _polyline_project(poly: np.ndarray, cum: np.ndarray, pts: np.ndarray) -> np.ndarray:
    """Chainage (m) of each point projected onto a polyline."""
    a, b = poly[:-1], poly[1:]
    ab = b - a
    L2 = np.maximum((ab ** 2).sum(1), 1e-9)
    out = np.empty(len(pts))
    for i, p in enumerate(pts):
        t = np.clip(((p - a) * ab).sum(1) / L2, 0, 1)
        proj = a + ab * t[:, None]
        d = ((proj - p) ** 2).sum(1)
        k = int(np.argmin(d))
        out[i] = cum[k] + t[k] * np.sqrt(L2[k])
    return out


def _path(net, src, dst):
    path, _ = net.getShortestPath(src, dst)
    return path


def build_topology(name: str) -> dict:
    import sumolib

    d = NETWORKS / name
    net = sumolib.net.readNet(str(d / f"{name}.net.xml"), withInternal=False)
    manifest = json.loads(MANIFEST.read_text()) if MANIFEST.exists() else {"ramp_terminals": {}}
    terminals = manifest.get("ramp_terminals", {})
    edges = net.getEdges()
    is_main = {e.getID(): e.getType() == "highway.motorway" for e in edges}

    sources = [e for e in edges if not e.getIncoming()]
    sinks = [e for e in edges if not e.getOutgoing()]
    # Mainline ends: mainline edges without a mainline predecessor / successor. (HEFT's south end
    # at Florida City has no loose mainline edge: it terminates on ramps to US-1.)
    main_src = [e for e in edges if is_main[e.getID()] and not any(is_main[i.getID()] for i in e.getIncoming())]
    main_snk = [e for e in edges if is_main[e.getID()] and not any(is_main[o.getID()] for o in e.getOutgoing())]

    def lat(e, end=False):
        x, y = (e.getShape()[-1] if end else e.getShape()[0])
        return net.convertXY2LonLat(x, y)[1]

    # Northbound reference: mainline source furthest south -> reachable mainline sink with longest path.
    nb_src = min(main_src, key=lat)
    best = None
    for s in main_snk:
        p = _path(net, nb_src, s)
        if p:
            length = sum(e.getLength() for e in p)
            if best is None or length > best[0]:
                best = (length, p)
    if best is None:
        raise RuntimeError("no northbound mainline path found")
    nb_path = best[1]
    poly = np.array([pt for e in nb_path for pt in e.getShape()])
    seg = np.sqrt(((poly[1:] - poly[:-1]) ** 2).sum(1))
    cum = np.concatenate([[0.0], np.cumsum(seg)])

    sb_candidates = [s for s in main_src if s is not nb_src]
    sb_path = []
    if sb_candidates:
        sb_src = max(sb_candidates, key=lambda e: _polyline_project(poly, cum, np.array([e.getShape()[0]]))[0])
        best = None
        for s in main_snk:
            p = _path(net, sb_src, s)
            if p:
                length = sum(e.getLength() for e in p)
                if best is None or length > best[0]:
                    best = (length, p)
        sb_path = best[1] if best else []

    # Direction of every edge: by its heading relative to the NB reference line.
    edge_info = {}
    for e in edges:
        shp = np.array(e.getShape())
        ch = _polyline_project(poly, cum, shp[[0, -1]])
        direction = "NB" if ch[1] >= ch[0] else "SB"
        if e in nb_path:
            direction = "NB"
        elif e in sb_path:
            direction = "SB"
        edge_info[e.getID()] = {
            "dir": direction, "km_start": round(ch[0] / 1000, 4), "km_end": round(ch[1] / 1000, 4),
            "main": is_main[e.getID()], "lanes": e.getLaneNumber(), "speed": round(e.getSpeed(), 3),
            "length": round(e.getLength(), 2), "name": html.unescape(e.getName() or ""),
        }

    def terminal_name(node_id: str) -> tuple[str, str]:
        t = terminals.get(node_id)
        if not t:
            return "", "local"
        conn = "motorway" if any(h in ("motorway", "trunk") for h in t["highway"]) else "local"
        return html.unescape(", ".join(t["names"]))[:80], conn

    def first_main(edge, forward=True):
        """BFS along the ramp to the first mainline edge (forward for entries, backward for exits)."""
        q, seen = deque([edge]), {edge.getID()}
        while q:
            cur = q.popleft()
            nxt = cur.getOutgoing() if forward else cur.getIncoming()
            for n in nxt:
                if is_main[n.getID()]:
                    return n, cur
                if n.getID() not in seen:
                    seen.add(n.getID())
                    q.append(n)
        return None, None

    entries, exits = [], []
    for e in sources:
        lon, la = net.convertXY2LonLat(*e.getShape()[0])
        info = edge_info[e.getID()]
        rec = {"id": f"in_{e.getID()}", "edge": e.getID(), "lon": round(lon, 6), "lat": round(la, 6)}
        if is_main[e.getID()]:
            rec.update(kind="boundary", connection="external", dir=info["dir"], km=info["km_start"],
                       name=f"Mainline boundary ({info['dir']})")
        else:
            nm, conn = terminal_name(e.getFromNode().getID())
            m, last_ramp = first_main(e, forward=True)
            if m is None:
                rec.update(kind="ramp", connection=conn, dir=info["dir"], km=info["km_start"],
                           name=nm or f"ramp node {e.getFromNode().getID()}", merge_km=None, merge_edge=None)
            else:
                mx, my = last_ramp.getShape()[-1]
                mk = float(_polyline_project(poly, cum, np.array([[mx, my]]))[0] / 1000)
                rec.update(kind="ramp", connection=conn, dir=edge_info[m.getID()]["dir"], km=round(mk, 3),
                           name=nm or f"ramp node {e.getFromNode().getID()}", merge_km=round(mk, 3),
                           merge_edge=m.getID())
        entries.append(rec)
    for e in sinks:
        lon, la = net.convertXY2LonLat(*e.getShape()[-1])
        info = edge_info[e.getID()]
        rec = {"id": f"out_{e.getID()}", "edge": e.getID(), "lon": round(lon, 6), "lat": round(la, 6)}
        if is_main[e.getID()]:
            rec.update(kind="boundary", connection="external", dir=info["dir"], km=info["km_end"],
                       name=f"Mainline boundary ({info['dir']})")
        else:
            nm, conn = terminal_name(e.getToNode().getID())
            m, first_ramp = first_main(e, forward=False)
            if m is None:
                rec.update(kind="ramp", connection=conn, dir=info["dir"], km=info["km_end"],
                           name=nm or f"ramp node {e.getToNode().getID()}", diverge_km=None, diverge_edge=None)
            else:
                dx, dy = first_ramp.getShape()[0]
                dk = float(_polyline_project(poly, cum, np.array([[dx, dy]]))[0] / 1000)
                rec.update(kind="ramp", connection=conn, dir=edge_info[m.getID()]["dir"], km=round(dk, 3),
                           name=nm or f"ramp node {e.getToNode().getID()}", diverge_km=round(dk, 3),
                           diverge_edge=m.getID(), first_ramp_edge=first_ramp.getID())
        exits.append(rec)

    # Routability between entries and exits (identifies OD pairs the network really supports).
    od = []
    for a in entries:
        ea = net.getEdge(a["edge"])
        for b in exits:
            p = _path(net, ea, net.getEdge(b["edge"]))
            if p:
                od.append({"from": a["id"], "to": b["id"],
                           "km": round(sum(x.getLength() for x in p) / 1000, 3), "edges": len(p)})

    topo = {
        "network": name,
        "reference_line_km": round(cum[-1] / 1000, 3),
        "nb_path": [e.getID() for e in nb_path], "sb_path": [e.getID() for e in sb_path],
        "entries": sorted(entries, key=lambda r: (r["dir"], r["km"])),
        "exits": sorted(exits, key=lambda r: (r["dir"], r["km"])),
        "od_pairs": od,
        "edges": edge_info,
        "provenance": "derived from OpenStreetMap geometry via netconvert; names from OSM tags",
    }
    (d / "interfaces.json").write_text(json.dumps(topo, indent=1))
    write_geojson(net, edge_info, topo, d / f"{name}.geojson")
    return topo


def write_geojson(net, edge_info: dict, topo: dict, out: Path) -> None:
    feats = []
    for e in net.getEdges():
        coords = [list(map(lambda v: round(v, 6), net.convertXY2LonLat(x, y))) for x, y in e.getShape()]
        info = edge_info[e.getID()]
        feats.append({"type": "Feature", "geometry": {"type": "LineString", "coordinates": coords},
                      "properties": {"id": e.getID(), "kind": "mainline" if info["main"] else "ramp",
                                     "dir": info["dir"], "lanes": info["lanes"], "speed": info["speed"],
                                     "name": info["name"], "km_start": info["km_start"],
                                     "km_end": info["km_end"], "osm": " ".join(sorted({w for ln in e.getLanes() for w in (ln.getParam("origId") or "").split()}))}})
    for kind in ("entries", "exits"):
        for r in topo[kind]:
            feats.append({"type": "Feature", "geometry": {"type": "Point", "coordinates": [r["lon"], r["lat"]]},
                          "properties": {**{k: v for k, v in r.items() if k not in ("lon", "lat")},
                                         "kind": kind[:-1] if kind == "exits" else "entry"}})
    out.write_text(json.dumps({"type": "FeatureCollection", "features": feats}))
