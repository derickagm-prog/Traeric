# KNOWN LIMITATIONS (owner: SENTINEL)

| id | limitation | impact | mitigation / plan |
|---|---|---|---|
| L-001 | Simulation only. All results are SUMO outputs. | No claim about real traffic can be made. | Calibration (L-002) + independent validation before any real-world statement. |
| L-002 | **Demand is synthetic** (gravity OD over real interfaces, Poisson arrivals, generic hourly profiles). Not fitted to FDOT counts. | Absolute volumes, OD structure and peak shapes may differ substantially from Miami. | Phase 2: FDOT counts/AADT and speed data for calibration; label results "calibrated" only then. |
| L-003 | Missing OSM tags: 15 ramp edges without `lanes`, 510 ramp edges without `maxspeed` (default 50 mph), 8 mainline edges with inherited speed (D-006/D-007). | Ramp capacity/speeds are approximations. | Verify against FDOT straight-line diagrams; contribute fixes to OSM. |
| L-004 | Driver profiles and their mix are assumptions, not measured distributions. | Effect sizes depend on behaviour assumptions (e.g. acceptance rates). | Sensitivity analysis over profile mix and acceptance (planned benchmark). |
| L-005 | Local streets are not simulated; ramps end at the first local road. No signal spillback from arterials into ramps. | Off-ramp queues backing onto the mainline (common in Miami) are not represented. | Model ramp terminal capacity / signals at Level 3. |
| L-006 | Tolling gantries (SunPass, all-electronic) do not affect driving in SUMO here; express/managed lane rules are not modelled beyond OSM access tags. | Lane choice near tolling points is simplified. | Add lane access restrictions where OSM tags them (`--osm.lane-access` enabled). |
| L-007 | Construction zones and temporary configurations present on the date of the OSM extract are as mapped by volunteers. | Network may differ from current field conditions. | Re-extract and diff before major benchmarks; record the extract date (DATA_SOURCES). |
| L-008 | Krauss car-following at 0.5 s steps still produces rare collisions (≈1 per 25 min at 5 veh/s on L1) and uses maximum deceleration routinely. | Safety indicators are relative (A vs B), not absolute crash predictions. | Offer IDM; smaller steps for safety studies. |
| L-009 | Level 1 slice cuts the corridor: its boundaries are artificial (mainline boundary flows). | Spillback beyond the slice is not represented. | Use Level 2 (whole HEFT) for headline results. |
| L-010 | Benchmarks so far use few seeds (5) and a limited parameter range. | Wide CIs; results are preliminary. | More seeds on the test split before any "validated" label in public material. |
| L-011 | Knowledge-base Q&A uses keyword retrieval and templates, not semantic understanding. | Paraphrased questions may retrieve weaker evidence. | Optional local embedding model / local LLM for rephrasing only. |
| L-012 | The connected-vehicle model assumes perfect knowledge of segment speeds from connected/probe data; latency, loss and GPS error are configurable but default to 0. | Optimistic information quality. | Robustness benchmarks with comms faults. |
| L-013 | The FLOW Drive device, FLOW Score and reward programmes are concepts. No hardware, no partners. | — | — |
