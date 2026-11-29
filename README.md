# FLOW — Autonomous Traffic Intelligence Research Laboratory

FLOW is a research platform that asks one question inside a microscopic traffic simulator:

> Can **voluntary, legal and safe** driving recommendations given to a fraction of drivers improve
> motorway flow — without changing schedules, destinations, demand, infrastructure or drivers'
> freedom of choice?

It models the **Homestead Extension of Florida's Turnpike (SR 821)** in Miami-Dade with real
OpenStreetMap geometry, simulates every vehicle in **Eclipse SUMO**, tests cooperative strategies
against conventional traffic on *identical* populations, and reports effects with confidence
intervals — including negative results.

**Status: research prototype, simulation only.** First results: [`reports/FIRST_RESULTS.md`](reports/FIRST_RESULTS.md)
— no strategy is validated yet; the only test-split confirmation attempted was a null result.
 Demand and driver behaviour are synthetic
(see `KNOWN_LIMITATIONS.md`). No real-world results, partners, clients or patents exist.

## What is real and what is not
| | |
|---|---|
| Road geometry, lanes, speed limits, ramps, interchange names | **real** (OpenStreetMap, ODbL) — gaps documented in `geography/validation/` |
| Vehicle motion, congestion, braking, lane changes | **simulated** by SUMO (Krauss + LC2013) |
| Traffic demand, OD matrix, driver profiles | **synthetic** (not yet calibrated to FDOT counts) |
| FLOW Drive device, FLOW Score rewards | **concepts** |

## Quick start (Windows or Linux, CPU only, no API keys)
```bash
python -m venv .venv
# Windows: .venv\Scripts\activate     Linux/macOS: source .venv/bin/activate
pip install -e ".[dev,rl]"            # SUMO comes as a pip wheel (eclipse-sumo, libsumo)
# for CPU-only PyTorch: pip install torch --index-url https://download.pytorch.org/whl/cpu

python -m pytest -q                   # 24 tests: safety filter, stats, demand, real SUMO runs
python -m flow.cli compare --network heft_l1 --policy P4 --adoption 0.25 --rate 2   # Reality A vs B, headless
uvicorn backend.flow_api.app:app --port 8000                                       # API + WebSocket
cd frontend && npm install && npm run dev                                          # web platform (http://localhost:5173)
```
The road networks are committed (`simulation/networks/`). To rebuild from OpenStreetMap:
`python -m flow.cli fetch-osm && python -m flow.cli build-net` (≈80 rate-limited OSM API requests).

### Windows notes
* Use PowerShell: `py -3.11 -m venv .venv; .venv\Scripts\Activate.ps1`. The `eclipse-sumo` wheel ships `sumo.exe`/`netconvert.exe`; no `SUMO_HOME` setup needed.
* Benchmarks use a `spawn` process pool (Windows default); set `FLOW_WORKERS` to (cores − 1).
* Production UI: `cd frontend && npm run build`, then the backend serves it at `http://127.0.0.1:8000/`.

## Real data used
OSM road geometry (ODbL) and **FDOT 2025 AADT** for HEFT (`geography/raw/fdot/`). FDOT data gives a
calibrated (v0) peak-hour demand of ≈ 7.7 veh/s on L1 and ≈ 15.3 veh/s on L2 — the brief's base 2 veh/s is
off-peak for this corridor. See `DATA_SOURCES.md`.

## Main commands
| command | what it does |
|---|---|
| `python -m flow.cli run …` | one headless run (summary JSON) |
| `python -m flow.cli compare …` | Reality A (P0) vs Reality B (chosen policy), same trips |
| `python -m flow.cli benchmark experiments/benchmarks/bench_l1_r2.json` | policies × adoption × seeds, parallel, + report |
| `python -m flow.cli report <group>` | rebuild `reports/<group>.md/.json` from stored runs |
| `python -m flow.cli discover <group>` | generate Discovery records from a report |
| `python -m flow.cli learn <payload.json>` | Learning Lab (constrained Bayesian optimisation → P5) |

## Strategies
P0 conventional · P1 speed harmonisation · P2 early exit lane positioning · P3 merge cooperation ·
P4 combined (+ following-distance advice) · P5 learned (Learning Lab checkpoint: Optuna or PPO).
Every recommendation passes the SENTINEL safety filter (`SAFETY_REQUIREMENTS.md`).

## Repository map
`CLAUDE.md` (mission, rules, agents) · `PROJECT_PLAN.md` · `PROGRESS.md` · `DECISIONS.md` · `DATA_SOURCES.md` ·
`EXPERIMENT_LOG.md` · `SAFETY_REQUIREMENTS.md` · `KNOWN_LIMITATIONS.md` · `docs/ARCHITECTURE.md` ·
`docs/API_CONTRACT.md` · `docs/INTEGRATIONS.md` · `.claude/agents/*.md` (GEO, FLUX, HUMAN, NEURAL, VISION, METRICS, SENTINEL, BRIDGE).

## Licence of data
Map data © OpenStreetMap contributors, ODbL 1.0. SUMO © Eclipse Foundation, EPL-2.0.
