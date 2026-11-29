# PROGRESS

Updated by ATLAS at the end of every work block. Latest first.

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
