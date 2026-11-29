// MapLibre basemap + real OSM network + deck.gl vehicle layer fed exclusively by SUMO frames.
// Multiple LiveMap instances share one camera (dual reality, synchronised view state).
import { useEffect, useRef, useState, type ReactNode } from "react";
import maplibregl from "maplibre-gl";
import "maplibre-gl/dist/maplibre-gl.css";
import { MapboxOverlay } from "@deck.gl/mapbox";
import { ScatterplotLayer } from "@deck.gl/layers";
import type { PickingInfo } from "@deck.gl/core";
import { api } from "../api";
import type { LineProps, NetworkGeoJSON, PointProps, Reality, SegmentRow } from "../api";
import { currentPositions, interpolationDone, liveBus } from "../lib/live";
import { decodeEntities, hexToRgb, ratioColor } from "../lib/format";
import { REF_SPEED_MPS, useApp } from "../store";

export const BASEMAP = "https://basemaps.cartocdn.com/gl/dark-matter-gl-style/style.json";

// ------------------------------------------------------------------ shared camera
const registry = new Set<maplibregl.Map>();
let syncing = false;
let lastView: { center: [number, number]; zoom: number; bearing: number; pitch: number } | null = null;
let lastFitNet: string | null = null;
if (import.meta.env.DEV) (window as unknown as Record<string, unknown>).__flowMaps = registry; // e2e test hook (dev only)

function syncFrom(src: maplibregl.Map) {
  if (syncing) return;
  syncing = true;
  const c = src.getCenter();
  lastView = { center: [c.lng, c.lat], zoom: src.getZoom(), bearing: src.getBearing(), pitch: src.getPitch() };
  for (const m of registry) if (m !== src) m.jumpTo(lastView);
  syncing = false;
}

// ------------------------------------------------------------------ network cache
const netCache = new Map<string, Promise<NetworkGeoJSON>>();
export function loadNetwork(net: string): Promise<NetworkGeoJSON> {
  if (!netCache.has(net)) {
    const p = api.networkGeojson(net);
    p.catch(() => netCache.delete(net));
    netCache.set(net, p);
  }
  return netCache.get(net)!;
}

type Coord = [number, number];
function dist(a: Coord, b: Coord): number {
  const k = Math.cos(((a[1] + b[1]) / 2) * (Math.PI / 180));
  const dx = (b[0] - a[0]) * 111320 * k;
  const dy = (b[1] - a[1]) * 110540;
  return Math.hypot(dx, dy);
}

/** Split mainline LineStrings at 500 m bin boundaries of the NB reference km. km along the
 * feature is interpolated linearly between its km_start and km_end (from the backend). */
const chunkCache = new WeakMap<NetworkGeoJSON, GeoJSON.FeatureCollection>();
function segmentChunks(g: NetworkGeoJSON): GeoJSON.FeatureCollection {
  const hit = chunkCache.get(g);
  if (hit) return hit;
  const out: GeoJSON.Feature[] = [];
  for (const f of g.features) {
    if (f.geometry.type !== "LineString") continue;
    const p = f.properties as LineProps;
    if (p.kind !== "mainline") continue;
    const cs = f.geometry.coordinates as Coord[];
    const cum = [0];
    for (let i = 1; i < cs.length; i++) cum.push(cum[i - 1] + dist(cs[i - 1], cs[i]));
    const L = cum[cum.length - 1];
    const k0 = p.km_start, k1 = p.km_end;
    if (!(L > 0) || !Number.isFinite(k0) || !Number.isFinite(k1)) continue;
    const kmAt = (s: number) => k0 + (s / L) * (k1 - k0);
    const cuts = [0, L];
    const lo = Math.min(k0, k1), hi = Math.max(k0, k1);
    for (let b = Math.ceil(lo / 0.5) * 0.5; b < hi; b += 0.5) if (b > lo) cuts.push(((b - k0) / (k1 - k0)) * L);
    cuts.sort((a, b) => a - b);
    const pointAt = (s: number): Coord => {
      let i = 1;
      while (i < cum.length - 1 && cum[i] < s) i++;
      const t = cum[i] === cum[i - 1] ? 0 : (s - cum[i - 1]) / (cum[i] - cum[i - 1]);
      return [cs[i - 1][0] + (cs[i][0] - cs[i - 1][0]) * t, cs[i - 1][1] + (cs[i][1] - cs[i - 1][1]) * t];
    };
    for (let c = 0; c < cuts.length - 1; c++) {
      const sa = cuts[c], sb = cuts[c + 1];
      if (sb - sa < 1) continue;
      const line: Coord[] = [pointAt(sa)];
      for (let i = 0; i < cs.length; i++) if (cum[i] > sa && cum[i] < sb) line.push(cs[i]);
      line.push(pointAt(sb));
      const mid = kmAt((sa + sb) / 2);
      out.push({
        type: "Feature",
        geometry: { type: "LineString", coordinates: line },
        properties: { dir: p.dir, bin: +(Math.floor(mid / 0.5) * 0.5).toFixed(1), ratio: -1, n: 0, speed: null },
      });
    }
  }
  const fc: GeoJSON.FeatureCollection = { type: "FeatureCollection", features: out };
  chunkCache.set(g, fc);
  return fc;
}

function boundsOf(g: NetworkGeoJSON): [[number, number], [number, number]] | null {
  let x0 = Infinity, y0 = Infinity, x1 = -Infinity, y1 = -Infinity;
  for (const f of g.features) {
    const cs = (f.geometry.type === "Point" ? [f.geometry.coordinates] : f.geometry.coordinates) as Coord[];
    for (const [x, y] of cs) {
      x0 = Math.min(x0, x); y0 = Math.min(y0, y); x1 = Math.max(x1, x); y1 = Math.max(y1, y);
    }
  }
  return Number.isFinite(x0) ? [[x0, y0], [x1, y1]] : null;
}

// ------------------------------------------------------------------ component
export function LiveMap({
  reality,
  network,
  label,
  segRow,
  overlay,
}: {
  reality: Reality;
  network: string;
  label: ReactNode;
  segRow: SegmentRow | null;
  overlay?: ReactNode;
}) {
  const el = useRef<HTMLDivElement>(null);
  const mapRef = useRef<maplibregl.Map | null>(null);
  const deckRef = useRef<MapboxOverlay | null>(null);
  const [loaded, setLoaded] = useState(false);
  const [geo, setGeo] = useState<NetworkGeoJSON | null>(null);
  const [geoErr, setGeoErr] = useState<string | null>(null);
  const pitch3d = useApp((s) => s.pitch3d);
  const showSegments = useApp((s) => s.showSegments);

  // create map once
  useEffect(() => {
    if (!el.current) return;
    const map = new maplibregl.Map({
      container: el.current,
      style: BASEMAP,
      center: lastView?.center ?? [-80.39, 25.67],
      zoom: lastView?.zoom ?? 11.3,
      bearing: lastView?.bearing ?? 0,
      pitch: lastView?.pitch ?? 0,
      attributionControl: false,
      maxPitch: 70,
    });
    map.addControl(new maplibregl.AttributionControl({ compact: false }), "bottom-right");
    map.addControl(new maplibregl.NavigationControl({ visualizePitch: true }), "top-right");
    map.addControl(new maplibregl.ScaleControl({ unit: "metric" }), "bottom-left");
    registry.add(map);
    map.on("move", () => syncFrom(map));
    map.on("load", () => setLoaded(true));
    const deck = new MapboxOverlay({ interleaved: false, layers: [] });
    map.addControl(deck as unknown as maplibregl.IControl);
    mapRef.current = map;
    deckRef.current = deck;
    const ro = new ResizeObserver(() => map.resize());
    ro.observe(el.current);
    return () => {
      ro.disconnect();
      registry.delete(map);
      map.remove();
      mapRef.current = null;
      deckRef.current = null;
    };
  }, []);

  // network geometry
  useEffect(() => {
    let stop = false;
    setGeo(null);
    setGeoErr(null);
    loadNetwork(network)
      .then((g) => !stop && setGeo(g))
      .catch((e) => !stop && setGeoErr(String(e?.message ?? e)));
    return () => {
      stop = true;
    };
  }, [network]);

  useEffect(() => {
    const map = mapRef.current;
    if (!map || !loaded || !geo) return;
    const data = geo as unknown as GeoJSON.FeatureCollection;
    const src = map.getSource("net") as maplibregl.GeoJSONSource | undefined;
    if (src) src.setData(data);
    else {
      map.addSource("net", { type: "geojson", data });
      map.addSource("seg", { type: "geojson", data: segmentChunks(geo) });
      map.addLayer({
        id: "ramp", type: "line", source: "net",
        filter: ["all", ["==", ["geometry-type"], "LineString"], ["==", ["get", "kind"], "ramp"]],
        paint: { "line-color": "#64748b", "line-width": ["interpolate", ["linear"], ["zoom"], 10, 1, 15, 3], "line-opacity": 0.85 },
        layout: { "line-cap": "round", "line-join": "round" },
      });
      map.addLayer({
        id: "main-casing", type: "line", source: "net",
        filter: ["all", ["==", ["geometry-type"], "LineString"], ["==", ["get", "kind"], "mainline"]],
        paint: { "line-color": "#0e7490", "line-width": ["interpolate", ["linear"], ["zoom"], 10, 4, 15, 12], "line-opacity": 0.35, "line-blur": 2 },
        layout: { "line-cap": "round", "line-join": "round" },
      });
      map.addLayer({
        id: "main", type: "line", source: "net",
        filter: ["all", ["==", ["geometry-type"], "LineString"], ["==", ["get", "kind"], "mainline"]],
        paint: { "line-color": "#67e8f9", "line-width": ["interpolate", ["linear"], ["zoom"], 10, 1.4, 15, 5], "line-opacity": 0.75 },
        layout: { "line-cap": "round", "line-join": "round" },
      });
      map.addLayer({
        id: "seg", type: "line", source: "seg",
        layout: { visibility: "none", "line-cap": "butt", "line-join": "round" },
        paint: {
          "line-width": ["interpolate", ["linear"], ["zoom"], 10, 3, 15, 10],
          "line-color": [
            "case", ["<", ["get", "ratio"], 0], "#334155",
            ["interpolate", ["linear"], ["get", "ratio"], 0, "#7f1d1d", 0.3, "#ef4444", 0.55, "#f59e0b", 0.75, "#facc15", 0.9, "#2dd4bf", 1.05, "#22d3ee"],
          ],
          "line-opacity": 0.95,
        },
      });
      map.addLayer({
        id: "pts", type: "circle", source: "net",
        filter: ["==", ["geometry-type"], "Point"],
        paint: {
          "circle-radius": ["interpolate", ["linear"], ["zoom"], 10, 3, 15, 6],
          "circle-color": ["match", ["get", "kind"], "entry", "#10b981", "#f97316"],
          "circle-stroke-color": "#05070a",
          "circle-stroke-width": 1.5,
        },
      });
      const popup = new maplibregl.Popup({ closeButton: false, closeOnClick: false, className: "flow-popup", offset: 8, maxWidth: "340px" });
      map.on("mousemove", "pts", (e) => {
        const f = e.features?.[0];
        if (!f) return;
        const p = f.properties as unknown as PointProps;
        map.getCanvas().style.cursor = "help";
        popup
          .setLngLat((f.geometry as GeoJSON.Point).coordinates as [number, number])
          .setHTML(
            `<div class="text-[11px]"><div class="font-semibold">${decodeEntities(p.name) || p.id}</div>` +
              `<div class="font-mono text-slate-400">${p.kind.toUpperCase()} · ${p.dir} · km ${Number(p.km).toFixed(2)} · ${p.connection}</div></div>`,
          )
          .addTo(map);
      });
      map.on("mouseleave", "pts", () => {
        map.getCanvas().style.cursor = "";
        popup.remove();
      });
      const linePopup = new maplibregl.Popup({ closeButton: false, closeOnClick: false, className: "flow-popup", offset: 8, maxWidth: "340px" });
      for (const lid of ["main", "ramp"]) {
        map.on("mousemove", lid, (e) => {
          const f = e.features?.[0];
          if (!f) return;
          const p = f.properties as unknown as LineProps;
          linePopup
            .setLngLat(e.lngLat)
            .setHTML(
              `<div class="text-[11px]"><div class="font-semibold">${decodeEntities(p.name) || (p.kind === "ramp" ? "Ramp" : "Mainline")}</div>` +
                `<div class="font-mono text-slate-400">${p.kind} · ${p.dir} · ${p.lanes} lanes · ${(p.speed * 2.23694).toFixed(0)} mph limit</div>` +
                `<div class="font-mono text-slate-500">km ${Number(p.km_start).toFixed(2)}–${Number(p.km_end).toFixed(2)} · OSM ${String(p.osm).split(" ")[0]}</div></div>`,
            )
            .addTo(map);
        });
        map.on("mouseleave", lid, () => linePopup.remove());
      }
    }
    if (lastFitNet !== network || !lastView) {
      const b = boundsOf(geo);
      if (b) map.fitBounds(b, { padding: 40, duration: 0 });
      lastFitNet = network;
      syncFrom(map);
    }
  }, [loaded, geo, network]);

  // segment speed layer
  useEffect(() => {
    const map = mapRef.current;
    if (!map || !loaded || !geo || !map.getLayer("seg")) return;
    map.setLayoutProperty("seg", "visibility", showSegments ? "visible" : "none");
    map.setLayoutProperty("main", "visibility", showSegments ? "none" : "visible");
    if (!showSegments) return;
    const fc = segmentChunks(geo);
    const lookup: Record<string, Map<number, [number, number, number, number]>> = { NB: new Map(), SB: new Map() };
    for (const d of ["NB", "SB"] as const) for (const b of segRow?.[d] ?? []) lookup[d].set(+b[0].toFixed(1), b);
    const features = fc.features.map((f) => {
      const p = f.properties as { dir: "NB" | "SB"; bin: number };
      const b = lookup[p.dir]?.get(p.bin);
      const has = b && b[2] > 0 && b[3] > 0;
      return { ...f, properties: { ...p, ratio: has ? b![1] / b![3] : -1, n: b ? b[2] : 0 } };
    });
    (map.getSource("seg") as maplibregl.GeoJSONSource).setData({ type: "FeatureCollection", features });
  }, [segRow, showSegments, loaded, geo]);

  // 2D / 3D
  useEffect(() => {
    const map = mapRef.current;
    if (!map) return;
    map.easeTo({ pitch: pitch3d ? 55 : 0, bearing: pitch3d ? map.getBearing() || -20 : 0, duration: 600 });
  }, [pitch3d]);

  // vehicle layer render loop (deck.gl binary attributes; no React re-render per frame)
  useEffect(() => {
    let raf = 0;
    let lastSeq = -1;
    let lastKey = "";
    let posBuf: Float32Array | undefined;
    let colBuf = new Uint8Array(0);
    const loop = () => {
      raf = requestAnimationFrame(loop);
      const deck = deckRef.current;
      if (!deck) return;
      const s = useApp.getState();
      const buf = liveBus.realities[reality];
      const curr = buf.curr;
      const key = `${s.colorMode}|${JSON.stringify(s.palette)}|${s.interpolate}|${s.selection?.vid ?? ""}`;
      const animating = s.interpolate && !interpolationDone(reality);
      if (s.frameSeq === lastSeq && key === lastKey && !animating) return;
      const colorsChanged = s.frameSeq !== lastSeq || key !== lastKey;
      lastSeq = s.frameSeq;
      lastKey = key;
      if (!curr || !liveBus.present[reality]) {
        deck.setProps({ layers: [] });
        return;
      }
      const n = curr.ids.length;
      posBuf = currentPositions(reality, s.interpolate, posBuf) ?? undefined;
      if (!posBuf) return;
      if (colorsChanged || colBuf.length !== n * 4) {
        if (colBuf.length !== n * 4) colBuf = new Uint8Array(n * 4);
        const pal = s.palette;
        const cConv = hexToRgb(pal.conventional), cConn = hexToRgb(pal.connected), cAct = hexToRgb(pal.acting);
        const cSlow = hexToRgb(pal.slow), cCong = hexToRgb(pal.congested);
        for (let i = 0; i < n; i++) {
          const fl = curr.flags[i];
          let c = fl & 1 ? (fl & 2 ? cAct : cConn) : cConv;
          if (s.colorMode === "speed") {
            const sp = curr.speed[i];
            if (sp < 0.3 * REF_SPEED_MPS) c = cCong;
            else if (sp < 0.6 * REF_SPEED_MPS) c = cSlow;
          }
          colBuf[4 * i] = c[0];
          colBuf[4 * i + 1] = c[1];
          colBuf[4 * i + 2] = c[2];
          colBuf[4 * i + 3] = 235;
        }
      }
      const layers: unknown[] = [
        new ScatterplotLayer({
          id: `veh-${reality}`,
          data: {
            length: n,
            attributes: {
              getPosition: { value: posBuf, size: 2 },
              getFillColor: { value: colBuf, size: 4, normalized: true },
            },
          },
          radiusUnits: "pixels",
          getRadius: 3,
          radiusMinPixels: 2,
          radiusMaxPixels: 8,
          stroked: false,
          pickable: true,
          autoHighlight: true,
          highlightColor: [255, 255, 255, 200],
          onClick: (info: PickingInfo) => {
            const c = liveBus.realities[reality].curr;
            if (c && info.index >= 0 && info.index < c.ids.length) useApp.getState().setSelection({ reality, vid: c.ids[info.index] });
            return true;
          },
          updateTriggers: { getFillColor: key },
        }),
      ];
      const sel = s.selection;
      const si = sel ? curr.index.get(sel.vid) : undefined;
      if (sel && si !== undefined) {
        const p: [number, number] = [posBuf[2 * si], posBuf[2 * si + 1]];
        const cSel = hexToRgb(s.palette.selected);
        layers.push(
          new ScatterplotLayer({
            id: `sel-${reality}`,
            data: [p],
            getPosition: (d: [number, number]) => d,
            radiusUnits: "pixels",
            getRadius: 7,
            getFillColor: [...cSel, 255],
            stroked: true,
            getLineColor: [255, 255, 255, 230],
            lineWidthUnits: "pixels",
            getLineWidth: 2,
            updateTriggers: { getPosition: `${p[0]},${p[1]}` },
          }),
          new ScatterplotLayer({
            id: `sel-halo-${reality}`,
            data: [p],
            getPosition: (d: [number, number]) => d,
            radiusUnits: "pixels",
            getRadius: 16,
            getFillColor: [...cSel, 40],
            stroked: true,
            getLineColor: [...cSel, 160],
            lineWidthUnits: "pixels",
            getLineWidth: 1,
          }),
        );
      }
      deck.setProps({
        layers: layers as never,
        getTooltip: (info: PickingInfo) => {
          const c = liveBus.realities[reality].curr;
          if (!c || info.layer?.id !== `veh-${reality}` || info.index < 0 || info.index >= c.ids.length) return null;
          const sp = c.speed[info.index];
          const fl = c.flags[info.index];
          return {
            html: `<div style="font:11px 'JetBrains Mono',monospace"><b>${c.ids[info.index]}</b><br/>${(sp * 2.23694).toFixed(1)} mph · ${fl & 1 ? "connected" : "conventional"}${fl & 2 ? " · acting on advice" : ""}<br/><span style="color:#64748b">click to inspect</span></div>`,
            style: { background: "rgba(5,7,10,0.92)", border: "1px solid #263142", borderRadius: "6px", color: "#e2e8f0", padding: "6px 8px" },
          };
        },
      } as never);
    };
    raf = requestAnimationFrame(loop);
    return () => cancelAnimationFrame(raf);
  }, [reality]);

  return (
    <div className="relative h-full w-full overflow-hidden">
      {/* inline style: .maplibregl-map sets position:relative, which would collapse the container */}
      <div ref={el} style={{ position: "absolute", inset: 0 }} />
      <div className="pointer-events-none absolute left-3 top-3 z-10">{label}</div>
      {overlay}
      {geoErr && (
        <div className="absolute inset-x-3 top-14 z-10 rounded border border-red-500/40 bg-ink-950/90 px-3 py-2 font-mono text-[11px] text-red-300">
          Network geometry unavailable: {geoErr}
        </div>
      )}
    </div>
  );
}

export { ratioColor };
