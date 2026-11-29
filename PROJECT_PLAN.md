# PROJECT PLAN — FLOW

Mission, constraints and agent roles: see `CLAUDE.md`. Status of each item: `PROGRESS.md`.

## Simulation levels
| level | scope | network | status |
|---|---|---|---|
| L1 Local prototype | HEFT Kendall slice SW 152 St – SW 40 St (16.8 km, SR 874 interchange) | `heft_l1` | built, benchmarked |
| L2 Regional | whole HEFT SR 821, Florida City (US-1) – Turnpike mainline junction (Miami Gardens/Miramar), 76.3 km, 70 entries / 80 exits incl. SR 874, SR 836, I-75, Okeechobee Rd | `heft_l2` | built, runs; benchmarks pending |
| L3 Metropolitan | + Turnpike mainline to Pembroke Pines, Palmetto SR 826, I-75, SR 836, SR 874, SR 878, later I-95 | — | planned |

## Phases and tasks (owner → acceptance)
### Phase 0 — Environment audit ✅
- Toolchain (Python 3.13, Node 22, Git, SUMO 1.28 wheels, PyTorch CPU, SB3) — ATLAS → PROGRESS P0.
- Agents in `.claude/agents/`, `CLAUDE.md`, governance files — ATLAS.

### Phase 1 — First living highway ✅
- GEO: OSM extraction (D-003/D-004), netconvert, validation, interfaces → no invented edges (test).
- FLUX: demand generator (Poisson, OD over real interfaces), engine, tripinfo outcomes incl. backlog.
- HUMAN: 6 profiles × 4 classes (synthetic), tau ≥ action step.
- METRICS: run summary (person-hours from requested departure).
- Acceptance: vehicles complete real trips in SUMO (integration test) ✅.

### Phase 2 — Regional expansion (in progress)
- L2 network ✅; bidirectional ✅; OD matrix ✅; external boundary flows ✅.
- Calibration with FDOT counts ⏳ (L-002) — download AADT for HEFT count stations, fit OD/time profile.
- L2 benchmarks ⏳ (CPU budget: ≈ 4–8× L1 per run).

### Phase 3 — Cooperative intelligence ✅ (first version)
- P1 speed harmonisation, P2 exit preparation, P3 merge cooperation, P4 combined; SENTINEL filter; adoption sweep.

### Phase 4 — Autonomous learning (in progress)
- Learning Lab (Optuna constrained BO, checkpoints, train/val/test splits) ✅ code; first runs ⏳.
- Gymnasium env + PPO ✅ code; first training ⏳.
- Discovery Engine ✅ code; first discoveries from benchmark v1 ⏳.

### Phase 5 — Human translation (first version)
- BRIDGE instructions, FLOW Drive emulator with fault injection, FLOW Score ✅ code; frontend view ⏳.
- Human-factors viability study (timing, comprehension) — needs specialists; out of scope for simulation.

### Phase 6 — Public research platform (in progress)
- FLOW Research pages (frontend) ⏳; reproducible reports ✅ (`reports/`).

## Contracts between components
- `flow/config.py::ExperimentConfig` — single experiment contract (CLI, API, Lab, Learning Lab).
- `flow/intelligence/types.py` — Observation / Recommendation between FLUX, NEURAL, SENTINEL, BRIDGE.
- `docs/API_CONTRACT.md` — backend ⇄ frontend.
- Results layout: `experiments/results/<group>/<run_id>/{config.json, summary.json, trips.parquet, steps.parquet}`.

## Next experiments (proposed)
1. Benchmark v1 analysis → discoveries (L1, 2 and 4 veh/s).
2. Acceptance sensitivity (25/50/75/100 %) and comms faults (latency 2 s, loss 10 %, GPS 8 m).
3. Incidents: one-lane closure at the busiest NB merge.
4. Learning Lab on L1 4 veh/s, 25 % adoption; validate on seeds 2010–2014; test split only for final claims.
5. L2 baseline at 2 veh/s with the weekday profile (07:00–09:00).
