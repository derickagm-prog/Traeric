# FLOW architecture

```
 OpenStreetMap API ──► flow.geo.fetch_osm ──► geography/raw/*.osm (+manifest)
                                   │
                         netconvert (flow.geo.build_network) ──► simulation/networks/<net>/{net.xml, interfaces.json, geojson}
                                   │                                     ▲ validation: geography/validation/<net>.json
 ExperimentConfig ──► flow.sim.demand (seeded Poisson + gravity OD over real interfaces) ──► routes.rou.xml + trips.parquet
                                   │                      (cached by demand hash → A and B share the same file)
                                   ▼
            ┌──────────────── flow.sim.engine.Reality (one SUMO via libsumo or TraCI) ────────────────┐
            │ step → subscriptions → Observation (500 m segments, ramp queues, merges, connected vehs) │
            │        → policy.decide()  [flow.intelligence.policies: P0..P5]                            │
            │        → comms (loss, latency) → SENTINEL filter (flow.safety.filter)                     │
            │        → driver acceptance (profile × global) → reaction delay → actuation (SUMO-safe)    │
            │        → step metrics; tripinfo at the end (arrived / en route / never inserted)          │
            └───────────────────────────────────────────────────────────────────────────────────────────┘
                 │ headless (libsumo, spawn pool)                      │ live (TraCI ×2, lockstep thread)
   flow.experiments.runner/benchmark ──► experiments/results/…         backend.flow_api.live ──► /ws/live frames
   flow.experiments.report (paired bootstrap CI, Wilcoxon, equity) ──► reports/<group>.{json,md}
   flow.discovery.engine ──► discoveries/D-xxxx.{json,md}             frontend (React, MapLibre, deck.gl)
   flow.kb.store (SQLite + BM25) ──► /api/kb/search
   flow.intelligence.learning_lab (Optuna TPE + constraints) ──► intelligence/checkpoints/<run>/{optuna.db, progress.json, policy.json}
   flow.intelligence.env + train_ppo (Gymnasium + SB3 PPO) ──► intelligence/checkpoints/<run>/ppo.zip
   flow.bridge (instructions, device emulator, FLOW Score)
```

## Key invariants
* **Same population**: the trip list depends only on `ExperimentConfig.demand_key()`; adoption only selects
  which (fixed) vehicles are connected via a pre-drawn uniform (`u_connect < adoption`, nested sets).
* **Nothing removed**: SUMO is run without `--max-depart-delay`; tripinfo writes unfinished and undeparted
  vehicles; the objective counts waiting-to-enter time from the requested departure.
* **Rendering decoupled**: the simulation thread steps at the requested speed (or as fast as possible);
  WebSocket clients sample the latest frame at 1–20 fps. Benchmarks never render.
* **Safety as constraint**: the filter runs before delivery; the Learning Lab uses Optuna `constraints_func`.

## Hierarchical control
strategic (segment / zone, every 2 s or 30 s for PPO) → tactical (one Recommendation per connected vehicle,
priority exit > merge > speed > gap) → SENTINEL → driver model (acceptance, reaction) → SUMO.

## Scaling path
SQLite + Parquet locally → PostgreSQL/PostGIS + object storage; `run_many` pool → distributed workers
(Ray/Celery) with the same `run_one(cfg_json, group)` contract; Level 3 network built by adding relations
to `fetch_osm` (Palmetto SR 826, I-75, SR 836, SR 874, SR 878, I-95).
