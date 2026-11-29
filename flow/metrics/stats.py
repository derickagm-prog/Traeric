"""METRICS — Paired comparison statistics.

Two levels of pairing are available because Reality A and B contain the *same* trips:
  * scenario level — one value per seed (the unit of replication; used for headline CIs);
  * trip level     — Δ system time per trip id within a seed (used for equity analysis).
"""
from __future__ import annotations

import numpy as np
import pandas as pd
from scipy import stats


def bootstrap_ci(x: np.ndarray, n_boot: int = 5000, alpha: float = 0.05, seed: int = 0) -> tuple[float, float]:
    x = np.asarray(x, float)
    x = x[~np.isnan(x)]
    if len(x) < 3:   # too few replications: an interval would be false certainty
        return float("nan"), float("nan")
    rng = np.random.default_rng(seed)
    means = rng.choice(x, size=(n_boot, len(x)), replace=True).mean(1)
    return float(np.quantile(means, alpha / 2)), float(np.quantile(means, 1 - alpha / 2))


def paired_effect(a: np.ndarray, b: np.ndarray, higher_is_better: bool = False) -> dict:
    """Relative effect of B vs A per pair, with bootstrap CI and Wilcoxon signed-rank p."""
    a, b = np.asarray(a, float), np.asarray(b, float)
    rel = (b - a) / np.where(np.abs(a) > 1e-12, np.abs(a), np.nan)
    diff = b - a
    lo, hi = bootstrap_ci(rel)
    p = float("nan")
    if len(diff) >= 5 and np.any(diff != 0):
        try:
            p = float(stats.wilcoxon(diff).pvalue)
        except ValueError:
            pass
    mean_rel = float(np.nanmean(rel)) if len(rel) else float("nan")
    improved = (mean_rel > 0) if higher_is_better else (mean_rel < 0)
    sig = bool(len(a) >= 3 and not np.isnan(lo) and (lo > 0 or hi < 0))
    return {"n": int(len(a)), "mean_a": float(np.mean(a)), "mean_b": float(np.mean(b)),
            "mean_rel_change": mean_rel, "ci95_rel": [lo, hi], "wilcoxon_p": p,
            "direction": "improved" if improved else "worsened", "ci_excludes_zero": bool(sig)}


def equity(trips_a: pd.DataFrame, trips_b: pd.DataFrame, by: str) -> pd.DataFrame:
    """Per-group change in mean system time (B - A) for identical trips."""
    keep = ["id", "system_time", by]
    m = trips_a[keep].merge(trips_b[["id", "system_time"]], on="id", suffixes=("_a", "_b"))
    g = m.groupby(by).agg(n=("id", "size"), a=("system_time_a", "mean"), b=("system_time_b", "mean"))
    g["delta_s"] = g["b"] - g["a"]
    g["rel"] = g["delta_s"] / g["a"]
    m["worse_60s"] = (m["system_time_b"] - m["system_time_a"]) > 60
    g["share_worse_60s"] = m.groupby(by)["worse_60s"].mean()
    return g.reset_index()
