# Future integrations (BRIDGE) — architecture only, nothing implemented against third parties

The coordination algorithm stays **provider-independent**: FLOW exposes recommendations through
its own contract (`DriverInstruction` in `flow/bridge/instructions.py`); adapters translate it.

```
 FLOW coordination core (segment state → recommendations → SENTINEL)
            │  DriverInstruction {id, text, reason, confidence, valid_s, safety_constraints, cancel_if}
            ▼
 Delivery adapters (future):  mobile app SDK · CarPlay / Android Auto templates · fleet telematics API ·
                              BLE device (FLOW Drive) · OEM in-vehicle HMI · DOT dynamic message signs (aggregate only)
 Input adapters (future):     probe speeds from opted-in users · DOT detector feeds (public where licensed) ·
                              camera lane detection on the device (on-device only)
```

| Partner type | Possible role | Preconditions before any work |
|---|---|---|
| Google Maps Platform, Apple Maps, Waze | display/route context only; FLOW does not depend on them | official APIs + ToS review; no scraping; no private endpoints |
| Android Auto / Apple CarPlay | driver-safe templates for instructions | platform guidelines for driver distraction; app review |
| Dashcam / smart-camera makers | lane-level localisation on device | hardware partnership; privacy review |
| Fleet GPS providers | high-adoption pilot populations (simulation first) | data-processing agreements |
| FDOT / Florida's Turnpike Enterprise | counts, speeds, incident data; validation | data licences; transport-engineering oversight |
| Insurers, fuel/charging networks, toll operators | reward concepts (FLOW Score) | **concepts only** — no agreements exist |

## Privacy by design (for any future real application)
explicit opt-in consent · rotating temporary identifiers · data minimisation (segment-level aggregates;
no raw traces leave the device unless needed) · on-device processing of camera data · encrypted transport ·
configurable deletion · destinations protected (only "distance to next exit" needed) · no publication of
identities or plates · one-tap leave · FLOW never takes control of steering, brakes or throttle.

Any real deployment needs independent validation, human-factors evaluation, legal review and
transport-engineering specialists.
