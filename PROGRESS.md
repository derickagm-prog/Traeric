# PROGRESS

Updated by ATLAS at the end of every work block. Latest first.

## 2026-11-29 — Session 1, block 2 (validation, real data, frontend)

* **Frontend (VISION) ✅** React 18 + TS + Vite + Tailwind + MapLibre 4 + deck.gl 9: control room with synchronised
  dual reality, vehicle inspector, A/B metrics with Δ, space-time heatmap, Research Lab (config form, saved
  experiments, replay, benchmark launcher, jobs, results with CIs/equity/SENTINEL, export), AI Training,
  Discoveries, Knowledge Base, FLOW Drive emulator with fault injection, FLOW Research public site.
  typecheck + build pass; Playwright e2e against the live backend verified start/pause/resume/reset/save/replay.
* **Backend fixes from VISION's report:** NaN/Inf → null in REST + WebSocket, 404 for unknown networks,
  unescaped OSM names, documented segment-bin semantics.
* **Real data ✅** FDOT TDA 2025 AADT/K/D/T for HEFT (20 mainline segments, 119 features) → calibration v0:
  peak-hour aggregate ≈ 7.7 veh/s (L1), ≈ 15.3 veh/s (L2). Base 2 veh/s = off-peak.
* **Engine v2 (D-018):** found and fixed a libsumo segfault whose root cause was stale lane advice executed on
  the next edge 2.9 m before a junction; advice is now re-validated at actuation (cancellation conditions).
  Process-isolated runner (D-017) records native crashes instead of hanging.
* **Methodology:** placebo control, robust effects vs two baseline realisations, CIs only with n ≥ 3,
  discovery statuses supported (validation) vs validated (test) vs null/negative/vetoed.
* **Results so far** (see EXPERIMENT_LOG): 2 veh/s — P3 merge cooperation *supported* (≈ −0.8 %), P1/P4 vetoed
  for emergency braking, P2 null; 4 veh/s — all null, noise floor ±3.5 %.
* Tests: 24 passing.

* Completed: bench_l1_peak (P1/P3 @10 % beyond noise, preliminary; P1 vetoed @25 %), bench_l1_r2_test
  (P3 **not replicated** on held-out seeds), Learning Lab `lab1_l1_r2_a10` (**no policy selected**: C1 binds).
* First results report: `reports/FIRST_RESULTS.md`.

### Open decisions (need owner input)
* SENTINEL constraint C1 formulation (relative vs per-veh-km + CI) — see EXPERIMENT_LOG lesson 6.

### Next
* Power analysis → replications per scenario; OD-structure calibration (IPF to all FDOT segments);
  L2 benchmarks; acceptance/comms-fault robustness; PPO training at scale (GPU optional).

## 2026-11-29 — Session 1 (Phases 0–4 bootstrap)

### Phase 0 — Environment audit ✅
| item | finding |
|---|---|
| OS / CPU / RAM (dev container) | Linux, 4 cores, 15 GB RAM, no GPU (target machine: Windows, 32 GB, CPU-first) |
| Python | 3.13 · venv `.venv` |
| Node / npm | 22.23 / 10.9 |
| SUMO | 1.28.0 via `eclipse-sumo`/`libsumo`/`traci` wheels (no system install) |
| ML | torch 2.x CPU (download.pytorch.org/whl/cpu), stable-baselines3, gymnasium 1.4, optuna 5.1 |
| Network | OSM API ✅, CARTO basemap ✅, PyPI/npm ✅, Overpass ❌, Geofabrik ❌ (D-003) |
| Cost | $0 — all open source, local; no API keys |

### Phase 1 — First living highway ✅
* GEO: HEFT extracted from OSM (relations 188063, 20814077 + 23 Thru-Lane ways; 50 interchange boxes;
  ~80 API requests). L2 = 76.3 km reference line, 70 entries / 80 exits, 1 609 routable OD pairs;
  L1 = Kendall slice 16.8 km, 16 entries / 18 exits, 85 OD pairs. Validation: 0 unmapped edges;
  defaulted: 15 ramp lane counts, 510 ramp speeds, 8 mainline speeds inherited (D-006).
* First run (L1, 2 veh/s, 900 + 600 s): 1 798 requested, 1 764 completed in SUMO, 34 en route, 0 not inserted.
* Fixed during validation: emergency-braking definition (D-010), collision counting (D-010),
  `distracted` profile tau < action step causing collisions (D-008), mainline 88 mph default (D-006).

### Phase 2 — Regional expansion (partial)
* L2 network built and routable; bidirectional; boundary flows at the Turnpike mainline junction.
* Not yet: FDOT calibration, L2 benchmarks.

### Phase 3 — Cooperative intelligence ✅ (v1)
* P1–P4 implemented; SENTINEL filter S-1…S-9; recommendation de-duplication (D-012).
* Live dual reality verified via API: identical demand hash A/B, 266 recommendations issued in 494 s (P4 @ 50 %).

### Phase 4 — Autonomous learning (code ✅, first runs ⏳)
* Learning Lab smoke test: 2 trials, constraints evaluated, checkpoint + validation path OK.
* PPO smoke test: 2 episodes; validation on 3 unseen seeds → **rejected by SENTINEL C1** (emergency braking
  +292 %) — expected for an untrained agent; demonstrates the hard constraint.
* Statistical guard added: CIs require ≥ 3 seeds (a 1-seed "validation" had produced false certainty).

### Tests
`pytest -q`: 19 passing (safety filter, stats/audit, demand reproducibility, real SUMO integration).

### In progress
* Benchmark v1 (`bench_l1_r2`, `bench_l1_r4`): P1–P4 × {10, 25, 50 %} × 5 validation seeds vs P0.
* Frontend (VISION).

### Next
* Placebo control (same trips, different SUMO seed) to measure chaotic run-to-run noise.
* Learning Lab on L1 at 4 veh/s; discoveries from benchmark v1; L2 baseline.
