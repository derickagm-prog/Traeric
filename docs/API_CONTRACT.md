# FLOW API contract (backend ⇄ frontend)

Base URL: `http://127.0.0.1:8000`. Vite dev server proxies `/api` and `/ws` to it.
All vehicle positions come from SUMO via the backend. The frontend never invents motion.

Undefined statistics (e.g. CIs with n < 3, empty bins) are sent as `null` (never NaN).

## Meta
| Method | Path | Returns |
|---|---|---|
| GET | `/api/health` | `{ok, time}` |
| GET | `/api/system` | `{cpu_percent, cpus, ram_used_gb, ram_total_gb, gpu}` |
| GET | `/api/options` | `{policies:{P0:label…}, time_profiles:{name:[24 multipliers]}, profiles:[…], classes:[…], default_class_mix, default_profile_mix, networks:[…], adoption_levels:[…], defaults: ExperimentConfig}` |

## Network (real OSM geometry)
| GET | `/api/network/{net}/geojson` | FeatureCollection. LineString features: `{id, kind:"mainline"|"ramp", dir:"NB"|"SB", lanes, speed (m/s legal limit), name, km_start, km_end, osm}`. Point features: entries/exits `{id, kind:"entry"|"exit", name, dir, km, connection:"local"|"motorway"|"external", edge}` |
| GET | `/api/network/{net}/interfaces` | `{network, reference_line_km, entries:[…], exits:[…], od_pairs:<count>, provenance}` |
| GET | `/api/network/{net}/validation` | GEO validation report (defaulted lanes/speeds counts, provenance) |

Networks: `heft_l1` (Level 1, Kendall slice, 16.8 km) and `heft_l2` (Level 2, whole HEFT SR 821, 76.3 km).

## ExperimentConfig (JSON)
```json
{ "name":"exp1", "network":"heft_l1", "seed":1, "step_length":0.5,
  "duration_s":1800, "cooldown_s":900,
  "demand": {"rate_veh_s":2.0, "arrival":"poisson"|"constant", "time_profile":"flat"|"weekday"|"weekend"|"special_event",
             "custom_profile":null|[24 floats], "start_hour":7.0,
             "origin_weights":{}, "destination_weights":{}, "direction_multipliers":{"NB":1,"SB":1},
             "boundary_weight":4.0, "distance_decay_km":25, "min_trip_km":2},
  "class_mix":null|{"passenger":0.62,...}, "profile_mix":null|{"normal":0.45,...},
  "adoption":0.25, "acceptance":1.0, "policy":"P0".."P5", "policy_params":{},
  "control_interval_s":2.0,
  "incidents":[{"km":8.0,"direction":"NB","lanes_closed":1,"start_s":600,"end_s":1500,"kind":"lane_closure"}],
  "comms":{"latency_s":0,"loss_prob":0,"gps_error_m":0} }
```

## Live simulation (Reality A = P0 conventional, Reality B = chosen policy, same trips)
| POST | `/api/live/start` body `{config: ExperimentConfig, dual: true, speed: 10}` | status |
| POST | `/api/live/pause` · `/api/live/resume` · `/api/live/reset` | status |
| POST | `/api/live/speed?speed=20` | status (`0` = as fast as possible) |
| GET | `/api/live/status` | `{state:"idle"|"running"|"paused"|"finished"|"error", speed, error, realities:{A:{t,policy,adoption,acceptance,network,seed,demand_hash}, B:{…}}, wall_elapsed_s}` |
| GET | `/api/live/vehicle/{A|B}/{vid}` | `{id, origin, destination, origin_id, destination_id, edge, lane, n_lanes, speed_mps, limit_mps, accel, lon, lat, dir, km, requested_depart, elapsed_s, distance_to_exit_m, est_remaining_s, vclass, profile, connected, accept_prob, stats:{lane_changes,hard_brakes,recs,recs_accepted,recs_ignored}, recommendation: null | {id,text,voice,haptic,led,reason,explanation,context,confidence,valid_s,est_benefit,safety_constraints,cancel_if,status}}` (404 if not in network) |
| GET | `/api/live/segments/{A|B}` | `{t, NB:[[km0, mean_speed, n, limit],…], SB:[…]}` current per-500 m segment state. Bins are in **travel order** (SB = descending km). When `n == 0` the bin has no vehicles and `mean_speed` is set to the limit (no data, NOT a measured free-flow speed) |
| GET | `/api/live/heatmap/{A|B}` | list of rows (every 10 sim-s) of the same shape → time × space speed heatmap |
| GET | `/api/live/series/{A|B}?every=4` | list of step-metric dicts (see frame.metrics) |
| GET | `/api/live/device/{A|B}/{vid}?gps_error_m=&latency_s=&camera_blocked=&connection_lost=` | FLOW Drive emulator view (see below) |

### WebSocket `/ws/live`
Client may send `{"fps": 5}`. Server pushes JSON at that rate:
```json
{"type":"frame","state":"running","realities":{
  "A":{"t":123.5,"ids":["v000001",…],"pos":[lon,lat,lon,lat,…],"speed":[m/s…],"angle":[deg…],
       "flags":[bit0=connected, bit1=acting on an accepted recommendation],
       "metrics":{"t","active","pending","departed","arrived","departed_total","arrived_total","mean_speed",
                  "speed_std","mean_speed_nb","mean_speed_sb","congested_km","lane_changes","hard_brakes",
                  "emergency_brakes","collisions","teleports","co2_g_s","fuel_g_s","connected_active",
                  "recs_issued","recs_accepted","recs_rejected_safety"},
       "cumulative":{"requested","departed","arrived","lane_changes","hard_brakes","emergency_brakes","co2_kg",
                     "teleports","collisions","recs_issued","recs_accepted","recs_ignored","recs_rejected_safety",
                     "recs_lost","filter_rejections":{reason:count}}},
  "B":{…}}}
```
When no session exists: `{"type":"status", …status}`.
`pending` = vehicles whose requested departure passed but that could not yet enter (insertion backlog).

## Experiments
| POST | `/api/experiments` body ExperimentConfig | `{saved, config_hash}` |
| GET | `/api/experiments` | `[{name, saved_utc, config_hash, demand_hash}]` |
| GET | `/api/experiments/{name}` | `{config, …}` |
| POST | `/api/experiments/{name}/replay?dual=true&speed=10` | deterministic re-run in the live view |

## Jobs (benchmarks, training) — run in separate processes
| POST | `/api/benchmark` body `{group?, base: ExperimentConfig, policies:["P1",…], adoptions:[0.1,…], acceptances:[1.0], split:"validation"|"test"|"train", n_seeds:5, workers:3}` | job status |
| POST | `/api/training/start` body `{kind:"learning", run:"lab1", base:ExperimentConfig, n_trials:100, train_seeds:3, val_seeds:3, max_minutes:60}` | job status |
| GET | `/api/jobs` · `/api/jobs/{id}` | `{id, kind, state:"queued"|"running"|"finished"|"failed", progress?, done?, total?, result?, error?}` |
| POST | `/api/jobs/{id}/stop` | cooperative stop (checkpoints kept) |
| GET | `/api/learning` · `/api/learning/{run}` | Learning Lab progress: trials, best params, discarded policies with reasons |

## Results / reports / discoveries / knowledge base
| GET | `/api/results` | `[{group, runs, report}]` |
| GET | `/api/results/{group}` | run summaries |
| GET | `/api/results/{group}/series/{run_id}?every=10` | step metrics time series |
| GET | `/api/reports/{group}` | report JSON: `{comparisons:[{policy, adoption, acceptance, n_seeds, effects:{metric:{label, mean_a, mean_b, mean_rel_change, ci95_rel:[lo,hi], wilcoxon_p, direction, ci_excludes_zero}}, equity, sentinel}], baseline, provenance}` |
| GET | `/api/reports/{group}/markdown` | Markdown report (Export Report) |
| GET | `/api/discoveries` | discovery records |
| POST | `/api/discoveries/generate/{group}` | generate discoveries from a benchmark group |
| GET | `/api/kb/search?q=…` | `{question, answer, evidence:[{type, id, title, snippet, score}], sufficient:bool, proposed_experiment?}` |

## FLOW Drive device view
`{vehicle, display:{current_lane, recommended_lane, speed_mph, suggested_speed_mph, distance_to_exit_mi, connection, confidence}, alert:{haptic, led, voice, text}, instruction, faults:{…}, abstained:bool, abstain_reason}`
