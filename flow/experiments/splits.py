"""Disjoint scenario seed ranges. Training never sees validation/test seeds.

The seed drives *everything* stochastic in a scenario: arrival times, OD choices, vehicle
classes, driver profiles, connectivity draws and SUMO's own driver imperfection.
"""
SPLITS = {
    "train": range(1000, 2000),
    "validation": range(2000, 3000),
    "test": range(9000, 10000),
}


def seeds(split: str, n: int, offset: int = 0) -> list[int]:
    r = SPLITS[split]
    if offset + n > len(r):
        raise ValueError(f"split {split} has only {len(r)} seeds")
    return list(r[offset:offset + n])


def split_of(seed: int) -> str:
    for k, r in SPLITS.items():
        if seed in r:
            return k
    return "adhoc"
