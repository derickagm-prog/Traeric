"""GEO — Reproducible OpenStreetMap extraction for a motorway corridor.

Why the OSM API 0.6 and not Overpass:
  The development environment's network policy blocks Overpass and Geofabrik
  (see DECISIONS.md, D-003). The official API is reachable, so we extract the
  corridor with a *targeted* crawl instead of a bulk download:

  1. ``relation/{id}/full``  -> every way + node of the motorway route relation.
  2. For every endpoint node of those ways -> ``node/{id}/ways`` to discover the
     ramps (``highway=motorway_link``) that attach to the mainline.
  3. One small ``map?bbox`` per interchange (merged ramp bounding boxes) to capture every
     ramp branch and the roads the ramps end on. A ramp end that touches a non-ramp road
     is an *external origin/destination* (local street) or a *boundary connection*
     (another motorway/trunk). Boxes are added while ramp chains leave the fetched area.

The crawl is rate limited (default 1 request/second, generic User-Agent) to
respect https://operations.osmfoundation.org/policies/api/ .

Output is a self-contained ``.osm`` XML file (ODbL, © OpenStreetMap
contributors) plus a JSON manifest with the timestamp, request count and the
ids that were crawled, so the extraction can be audited and repeated.
"""
from __future__ import annotations

import argparse
import hashlib
import json
import time
import urllib.request
import xml.etree.ElementTree as ET
from dataclasses import dataclass, field
from datetime import datetime, timezone
from pathlib import Path

API = "https://api.openstreetmap.org/api/0.6"
USER_AGENT = "FLOW-traffic-research-sim/0.1 (research simulation; low-rate crawler)"

ROAD_CLASSES_FOLLOW = {"motorway_link"}
MAINLINE_CLASSES = {"motorway"}
# OSM ways of the same corridor that are not members of the route relations (see DECISIONS D-005)
EXTRA_MAINLINE_NAMES = ("Florida's Turnpike Thru Lane",)


@dataclass
class OsmStore:
    nodes: dict[str, ET.Element] = field(default_factory=dict)
    ways: dict[str, ET.Element] = field(default_factory=dict)
    relations: dict[str, ET.Element] = field(default_factory=dict)

    def ingest(self, root: ET.Element) -> None:
        for el in root:
            if el.tag == "node":
                self.nodes[el.get("id")] = el
            elif el.tag == "way":
                self.ways[el.get("id")] = el
            elif el.tag == "relation":
                self.relations[el.get("id")] = el

    def write(self, path: Path) -> None:
        out = ET.Element("osm", version="0.6", generator="FLOW fetch_osm.py")
        ET.SubElement(out, "note").text = (
            "Data (c) OpenStreetMap contributors, ODbL 1.0. https://www.openstreetmap.org/copyright"
        )
        for coll in (self.nodes, self.ways, self.relations):
            for key in sorted(coll, key=int):
                out.append(coll[key])
        ET.ElementTree(out).write(path, encoding="utf-8", xml_declaration=True)


def tags(el: ET.Element) -> dict[str, str]:
    return {t.get("k"): t.get("v") for t in el.findall("tag")}


def way_nodes(el: ET.Element) -> list[str]:
    return [nd.get("ref") for nd in el.findall("nd")]


class Crawler:
    def __init__(self, delay: float = 1.0, cache_dir: Path | None = None):
        self.delay = delay
        self.requests = 0
        self.cache_dir = cache_dir
        if cache_dir:
            cache_dir.mkdir(parents=True, exist_ok=True)

    def get(self, path: str) -> ET.Element:
        cache = None
        if self.cache_dir:
            key = path.strip("/").replace("/", "_").replace("?", "_").replace("=", "_").replace(",", "_")
            if len(key) > 120:
                key = key[:40] + "_" + hashlib.sha1(key.encode()).hexdigest()
            cache = self.cache_dir / (key + ".xml")
            if cache.exists():
                return ET.fromstring(cache.read_bytes())
        url = f"{API}/{path.lstrip('/')}"
        for attempt in range(5):
            try:
                req = urllib.request.Request(url, headers={"User-Agent": USER_AGENT})
                with urllib.request.urlopen(req, timeout=90) as resp:
                    data = resp.read()
                break
            except Exception as exc:  # network hiccup -> back off and retry
                if attempt == 4:
                    raise RuntimeError(f"OSM API request failed: {url}: {exc}") from exc
                time.sleep(2 ** attempt * self.delay + 1)
        self.requests += 1
        time.sleep(self.delay)
        if cache:
            cache.write_bytes(data)
        return ET.fromstring(data)


def _bbox(pts, pad):
    lons = [p[0] for p in pts]
    lats = [p[1] for p in pts]
    return [min(lons) - pad, min(lats) - pad, max(lons) + pad, max(lats) + pad]


def _overlap(a, b):
    return not (a[2] < b[0] or b[2] < a[0] or a[3] < b[1] or b[3] < a[1])


def _merge_boxes(boxes, max_area=0.0006):
    boxes = [list(b) for b in boxes]
    changed = True
    while changed:
        changed = False
        out = []
        while boxes:
            b = boxes.pop()
            for i, o in enumerate(out):
                u = [min(b[0], o[0]), min(b[1], o[1]), max(b[2], o[2]), max(b[3], o[3])]
                if _overlap(b, o) and (u[2] - u[0]) * (u[3] - u[1]) <= max_area:
                    out[i] = u
                    changed = True
                    break
            else:
                out.append(b)
        boxes = out
    return boxes


def crawl(relation_ids: list[str], out_osm: Path, manifest: Path, delay: float, cache_dir: Path | None,
          pad_deg: float = 0.0015, max_rounds: int = 4) -> dict:
    """Phase 1: route relations (mainline). Phase 2: ramp discovery at mainline way endpoints.
    Phase 3: one small `map` bbox per interchange to capture every ramp branch and the local
    roads the ramps connect to (terminal names). Iterates while ramp chains leave the boxes."""
    c = Crawler(delay=delay, cache_dir=cache_dir)
    store = OsmStore()
    for rid in relation_ids:
        store.ingest(c.get(f"relation/{rid}/full"))
    mainline_ways = {wid for wid, w in store.ways.items() if tags(w).get("highway") in MAINLINE_CLASSES}
    main_nodes = {n for wid in mainline_ways for n in way_nodes(store.ways[wid])}

    # Phase 2 — seeds: ramps attached at mainline way endpoints
    seeds: dict[str, ET.Element] = {}
    for wid in sorted(mainline_ways, key=int):
        nds = way_nodes(store.ways[wid])
        for nid in (nds[0], nds[-1]):
            for w in c.get(f"node/{nid}/ways").findall("way"):
                if tags(w).get("highway") in ROAD_CLASSES_FOLLOW:
                    seeds[w.get("id")] = w
    seed_nodes = sorted({n for w in seeds.values() for n in way_nodes(w)} - set(store.nodes), key=int)
    for i in range(0, len(seed_nodes), 400):
        store.ingest(c.get("nodes?nodes=" + ",".join(seed_nodes[i:i + 400])))

    def coords(nids):
        return [(float(store.nodes[n].get("lon")), float(store.nodes[n].get("lat"))) for n in nids if n in store.nodes]

    # Phase 3 — interchange boxes
    link_ways: dict[str, ET.Element] = dict(seeds)
    other_ways: dict[str, ET.Element] = {}
    boxes_done: list[list[float]] = []
    extra_mainline: list[str] = []
    pending = _merge_boxes([_bbox(coords(way_nodes(w)), pad_deg) for w in seeds.values()])
    for rnd in range(max_rounds):
        for b in pending:
            root = c.get("map?bbox=" + ",".join(f"{v:.5f}" for v in b))
            for el in root:
                if el.tag == "node":
                    store.nodes.setdefault(el.get("id"), el)
                elif el.tag == "way":
                    hw = tags(el).get("highway")
                    nm = tags(el).get("name", "")
                    if hw in ROAD_CLASSES_FOLLOW:
                        link_ways[el.get("id")] = el
                    elif hw in MAINLINE_CLASSES and any(p in nm for p in EXTRA_MAINLINE_NAMES) \
                            and el.get("id") not in mainline_ways:
                        # same carriageway as the route but missing from the relation (see D-005)
                        store.ways[el.get("id")] = el
                        mainline_ways.add(el.get("id"))
                        main_nodes.update(way_nodes(el))
                        extra_mainline.append(el.get("id"))
                    elif hw and el.get("id") not in mainline_ways:
                        other_ways[el.get("id")] = el
            boxes_done.append(b)
        # follow extra mainline chains (by name) to their real ends via node/ways
        q = [n for wid in list(extra_mainline) for n in (way_nodes(store.ways[wid])[0], way_nodes(store.ways[wid])[-1])]
        seen_n = set()
        while q:
            nid = q.pop()
            if nid in seen_n:
                continue
            seen_n.add(nid)
            for w in c.get(f"node/{nid}/ways").findall("way"):
                tg = tags(w)
                wid = w.get("id")
                if tg.get("highway") in MAINLINE_CLASSES and any(p in tg.get("name", "") for p in EXTRA_MAINLINE_NAMES) \
                        and wid not in mainline_ways:
                    store.ways[wid] = w
                    mainline_ways.add(wid)
                    main_nodes.update(way_nodes(w))
                    extra_mainline.append(wid)
                    q.extend((way_nodes(w)[0], way_nodes(w)[-1]))
                elif tg.get("highway") in ROAD_CLASSES_FOLLOW and wid not in link_ways:
                    link_ways[wid] = w
        # connected component of links reachable from the mainline
        node_to_links: dict[str, list[str]] = {}
        for wid, w in link_ways.items():
            for n in way_nodes(w):
                node_to_links.setdefault(n, []).append(wid)
        start = {wid for n in main_nodes for wid in node_to_links.get(n, [])}
        comp, q = set(start), list(start)
        while q:
            wid = q.pop()
            for n in way_nodes(link_ways[wid]):
                for w2 in node_to_links.get(n, []):
                    if w2 not in comp:
                        comp.add(w2)
                        q.append(w2)
        # chains that leave every fetched box -> fetch another box around them
        def inside(n):
            nd = store.nodes.get(n)
            if nd is None:
                return False
            x, y = float(nd.get("lon")), float(nd.get("lat"))
            return any(b[0] <= x <= b[2] and b[1] <= y <= b[3] for b in boxes_done)
        leaving = []
        for wid in comp:
            nds = way_nodes(link_ways[wid])
            for n in (nds[0], nds[-1]):
                if not inside(n) and n in store.nodes:
                    leaving.append(_bbox(coords([n]), pad_deg))
        pending = _merge_boxes(leaving)
        if not pending:
            break

    # keep: mainline + connected links (other motorways/streets only used for naming)
    for wid in comp:
        store.ways[wid] = link_ways[wid]
    link_nodes = {n for wid in comp for n in way_nodes(link_ways[wid])}
    terminals: dict[str, dict] = {}
    for wid, w in other_ways.items():
        for n in way_nodes(w):
            if n in link_nodes and n not in main_nodes:
                t = terminals.setdefault(n, {"highway": [], "names": []})
                tg = tags(w)
                if tg.get("highway") not in t["highway"]:
                    t["highway"].append(tg.get("highway"))
                nm = tg.get("name") or tg.get("ref")
                if nm and nm not in t["names"]:
                    t["names"].append(nm)
    keep_nodes = {n for w in store.ways.values() for n in way_nodes(w)}
    store.nodes = {k: v for k, v in store.nodes.items() if k in keep_nodes}
    missing = sorted(keep_nodes - set(store.nodes), key=int)
    for i in range(0, len(missing), 400):
        store.ingest(c.get("nodes?nodes=" + ",".join(missing[i:i + 400])))
    store.relations = {k: v for k, v in store.relations.items() if k in relation_ids}

    out_osm.parent.mkdir(parents=True, exist_ok=True)
    store.write(out_osm)
    info = {
        "source": "OpenStreetMap API 0.6 (api.openstreetmap.org)",
        "license": "ODbL 1.0, (c) OpenStreetMap contributors",
        "retrieved_utc": datetime.now(timezone.utc).isoformat(timespec="seconds"),
        "method": "relation/full + node/ways at mainline endpoints + map?bbox per interchange",
        "relations": relation_ids,
        "requests_this_run": c.requests,
        "interchange_boxes": len(boxes_done),
        "extra_mainline_ways_by_name": extra_mainline,
        "counts": {"nodes": len(store.nodes), "ways": len(store.ways), "mainline_ways": len(mainline_ways),
                   "ramp_ways": len(comp)},
        "ramp_terminals": terminals,
        "output": str(out_osm),
    }
    manifest.write_text(json.dumps(info, indent=2))
    return info


def main() -> None:
    ap = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    ap.add_argument("--relation", action="append", required=True, help="OSM route relation id (repeatable)")
    ap.add_argument("--out", type=Path, required=True)
    ap.add_argument("--manifest", type=Path, required=True)
    ap.add_argument("--delay", type=float, default=1.0)
    ap.add_argument("--cache", type=Path, default=None, help="cache raw API responses (resumable crawl)")
    a = ap.parse_args()
    info = crawl(a.relation, a.out, a.manifest, a.delay, a.cache)
    print(json.dumps({k: v for k, v in info.items() if k != "ramp_terminals"}, indent=2))
    print(f"ramp terminals: {len(info['ramp_terminals'])}")


if __name__ == "__main__":
    main()
