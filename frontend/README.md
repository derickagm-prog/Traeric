# FLOW frontend

React 18 + TypeScript + Vite 5 + Tailwind 3 + MapLibre GL 4 + deck.gl 9 web platform for the FLOW
traffic research simulator (Florida's Turnpike / HEFT SR 821). It talks to the backend **only**
through `docs/API_CONTRACT.md`. Every vehicle position comes from SUMO frames on `/ws/live`. Every
number on screen comes from an API response.

## Run

```bash
# 1. backend (repo root)
. .venv/bin/activate
uvicorn backend.flow_api.app:app --port 8000

# 2. frontend
cd frontend
npm install
npm run dev          # http://localhost:5173 — proxies /api and /ws (ws: true) to 127.0.0.1:8000
```

| script | what |
|---|---|
| `npm run dev` | Vite dev server with the `/api` + `/ws` proxy |
| `npm run typecheck` | `tsc --noEmit` |
| `npm run build` | typecheck, then production bundle in `frontend/dist/` |

After `npm run build`, the FastAPI app serves `frontend/dist` at `/`. It checks for the folder only
at startup, so restart uvicorn after the first build. Basemap: CARTO dark-matter (© OpenStreetMap
contributors © CARTO, attribution always visible). It needs internet access; the network geometry
itself comes from the backend.

## Architecture

```
src/
  api.ts                typed client mirroring docs/API_CONTRACT.md (+ NaN-tolerant JSON parsing)
  store.ts              zustand store: route, options, ExperimentConfig, live status, selection, display prefs
  lib/live.ts           the ONE WebSocket (/ws/live) with exponential-backoff reconnect; live data bus
                        (last two frames per reality as typed arrays, client-side history ring of 900 frames);
                        /api/live/status polling; interpolation helper (between the last two real frames only)
  lib/usePoll.ts        small polling hook
  lib/format.ts         number formatting ("—" for missing values; never placeholder numbers)
  components/
    LiveMap.tsx         MapLibre map + network layers (mainline / ramps / entries / exits with hover popups)
                        + deck.gl MapboxOverlay vehicle ScatterplotLayer (binary attributes, rAF loop, no
                        React re-render per frame); all map instances share one camera (dual reality)
    LivePanels.tsx      A vs B metrics dashboard with Δ, live time-series, legend/colour settings, vehicle card
    Heatmap.tsx         canvas space–time speed heatmap
    ConfigForm.tsx      ExperimentConfig editor (compact for Live, full for the Research Lab)
    charts.tsx          dependency-free SVG line chart and effect-vs-adoption CI chart
    ui.tsx              buttons (disabled + reason tooltip), panels, inputs, provenance badges
  views/                LiveView, LabView, LearningView, DiscoveriesView, KnowledgeView, DriveView, ResearchView
```

Routing is hash-based (`#/live`, `#/lab`, `#/learning`, `#/discoveries`, `#/kb`, `#/drive`,
`#/research/<page>`).

### View → endpoint map

| View | Endpoints |
|---|---|
| Live Simulation | `WS /ws/live` (vehicles + metrics), `GET /api/network/{net}/geojson`, `GET /api/options`, `POST /api/live/start · pause · resume · reset`, `POST /api/live/speed`, `GET /api/live/status`, `GET /api/live/vehicle/{r}/{vid}` (1 s while selected), `GET /api/live/segments/{r}` (2 s, segment layer), `GET /api/live/heatmap/{r}` (5 s), `POST /api/experiments` |
| Research Lab | `GET /api/network/{net}/interfaces`, `GET/POST /api/experiments`, `GET /api/experiments/{name}`, `POST /api/experiments/{name}/replay`, `POST /api/benchmark`, `GET /api/jobs` (3 s), `POST /api/jobs/{id}/stop`, `GET /api/results`, `GET /api/reports/{group}`, `GET /api/reports/{group}/markdown` |
| AI Training | `POST /api/training/start`, `GET /api/jobs`, `POST /api/jobs/{id}/stop`, `GET /api/learning`, `GET /api/learning/{run}` (3 s), `GET /api/system` (3 s) |
| Discoveries | `GET /api/discoveries`, `GET /api/results`, `POST /api/discoveries/generate/{group}` |
| Knowledge Base | `GET /api/kb/search?q=` |
| FLOW Drive | `GET /api/live/device/{r}/{vid}?gps_error_m&latency_s&camera_blocked&connection_lost` (1 s); vehicle list from WS frames |
| FLOW Research | static pages, plus `GET /api/results` and `GET /api/reports/{group}` for Benchmark Results |

### Honesty rules as implemented

* **Positions.** Vehicles are drawn from `/ws/live` frames only. "Interpolate" (on by default,
  labelled in the legend) blends each vehicle between the two most recent real frames. The blend
  factor is clamped to [0, 1], so nothing is extrapolated and the display lags by at most one frame.
  Vehicles that appear or disappear are not animated.
* **Numbers.** Missing values show as "—". Without a session or a backend, views show explicit
  empty or disconnected states. The live Δ (B−A) is labelled as a single-seed indication; CIs come
  only from benchmark reports.
* **Segment speed.** The map layer and the heatmap draw 500 m bins with `n = 0` as "no vehicles" (dark),
  not as free flow, although the backend reports `mean_speed = limit` for empty bins. Mainline
  LineStrings are split at 500 m boundaries of the NB reference km, which is interpolated linearly
  between each feature's `km_start` and `km_end`.
* **Buttons.** Every button calls a contract endpoint. When it cannot act (no session, wrong state,
  backend down, invalid name), it is disabled and its tooltip gives the reason. Backend errors are
  shown verbatim.
* **Provenance.** Badges on the data views read: geometry · real (OSM), demand & behaviour ·
  synthetic, metrics · simulated (SUMO). Research pages keep held-out test results apart from
  preliminary ones, mark the device as FUTURE CONCEPT, and state that no partnerships, clients or
  pilots exist.

### Colours

Blue = conventional, green = connected (flags bit0), lime = acting on accepted advice (bit1),
yellow = slow (< 60 % of 26.8 m/s), red = congested (< 30 %), purple = selected. Colours can be
edited in the legend. "By connectivity" turns off the speed overrides.

### Dev-only test hooks

In `npm run dev` only, `window.__flowMaps` (the MapLibre instances) and `window.__flowLive` (the
live data bus) are exposed for Playwright checks. They are stripped from production builds through
`import.meta.env.DEV`.
