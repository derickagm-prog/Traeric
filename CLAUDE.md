# FLOW — Autonomous Traffic Intelligence Research Laboratory

## Mission
Test, inside a microscopic traffic simulator, whether **voluntary, legal, safe driving
recommendations** to a fraction of drivers (speed harmonisation, early lane positioning,
merge cooperation, following distance) can improve motorway flow in South Florida **without
changing** schedules, destinations, demand, infrastructure or drivers' freedom of choice.

FLOW is a **research and simulation platform only**. It never controls steering, throttle or
brakes, and nothing here is validated for use on public roads.

ATLAS (the main Claude session) is the architect and coordinator. Eight specialised agents
live in `.claude/agents/`: GEO, FLUX, HUMAN, NEURAL, VISION, METRICS, SENTINEL, BRIDGE.

## Read before working (shared memory between sessions)
`PROJECT_PLAN.md` · `PROGRESS.md` · `DECISIONS.md` · `DATA_SOURCES.md` · `EXPERIMENT_LOG.md` ·
`SAFETY_REQUIREMENTS.md` · `KNOWN_LIMITATIONS.md`. Update `PROGRESS.md` and, for any
reversible architectural choice, `DECISIONS.md`, in the same commit as the change.

## Non-negotiable scientific rules
1. Never invent geographic data. Every edge, ramp, lane count and speed limit comes from
   OpenStreetMap (or another documented source) via `flow/geo`. Gaps are reported, not filled
   silently; any default (e.g. a missing lane count) is logged in `geography/validation/`.
2. Never invent results. Every number in a report, dashboard or discovery is produced by SUMO
   through `flow/sim` and stored with its experiment id, seed and config hash.
3. Data provenance is labelled everywhere: `real`, `estimated`, `synthetic`, `calibrated`.
   Demand is currently **synthetic** and must never be described as measured Miami traffic.
4. Vehicles are never removed to improve results. Inserted-but-waiting vehicles (insertion
   backlog) count in every metric. Destinations and requested departure times are identical
   across compared strategies (same seed → same trip list).
5. Train / validation / test scenarios use disjoint seed ranges (`flow/experiments/splits.py`).
   A policy is not "successful" on its training scenarios.
6. Report negative and null results. Report confidence intervals, not just means.
7. No decorative metrics, no fake buttons. A UI control either works end to end or is visibly
   disabled with the reason.
8. Every benchmark includes a **P0-placebo** arm (same trips, different SUMO seed); effects are judged against the
   mean of ≥ 2 conventional realisations. Only the **test** split can make a finding "validated"; validation-split
   findings are "supported" until replicated (the discovery engine links replications automatically).
9. Do not change engine/policy behaviour while a benchmark is running; bump `ENGINE_VERSION` and re-run affected arms.
10. An LLM never decides per-vehicle, per-second actions. Control is numeric (heuristics,
   optimisation, RL). LLMs may only interpret stored evidence.

## Safety rules (SENTINEL has veto)
Safety is a **hard constraint**, not a reward term. All recommendations go through
`flow/safety/filter.py`, which rejects: speeds above the legal limit, speed drops larger than
the comfortable-deceleration budget, lane changes into unavailable/closed lanes, following
gaps below the minimum, and any recommendation when the information is insufficient.
See `SAFETY_REQUIREMENTS.md`.

## Engineering standards
* Python ≥ 3.11, package `flow/`, venv at `.venv` (`python -m venv .venv && pip install -e .[dev]`).
* SUMO via the `eclipse-sumo` / `libsumo` / `traci` wheels (no system install needed).
* Pure functions + dataclasses; configs are YAML/JSON validated by pydantic models in
  `flow/config.py`. Every run writes `config.json` + `metrics.parquet` + `summary.json`.
* Tests: `pytest -q` must pass before every commit; simulation tests use the small
  Level-1 network so they stay fast.
* Frontend: React + TypeScript + Vite + MapLibre GL + deck.gl in `frontend/`. Vehicle positions
  come **only** from the backend WebSocket fed by SUMO.
* No paid services, no API keys when a local alternative exists, no private APIs/scraping.

## Layout
```
flow/            Python package (geo, sim, human, intelligence, safety, metrics, bridge, kb, experiments)
backend/         FastAPI app (REST + WebSocket) -> flow_api
frontend/        React/TS web platform (control room, lab, dual reality, FLOW Drive, Research site)
geography/       raw OSM extracts, processed SUMO networks, validation reports
simulation/      generated SUMO networks/routes/scenarios used by runs
intelligence/    checkpoints and trained models
experiments/     configurations, results (parquet), benchmarks
discoveries/     Discovery records (JSON + Markdown) generated from stored evidence
knowledge_base/  SQLite knowledge base (experiments, hypotheses, discoveries)
reports/         generated reports
tests/           pytest suite
scripts/         CLI entry points
docs/            technical documentation
```
