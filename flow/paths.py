from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent
NETWORKS = ROOT / "simulation" / "networks"
SCENARIOS = ROOT / "simulation" / "scenarios"
RESULTS = ROOT / "experiments" / "results"
CONFIGS = ROOT / "experiments" / "configurations"
BENCHMARKS = ROOT / "experiments" / "benchmarks"
CHECKPOINTS = ROOT / "intelligence" / "checkpoints"
DISCOVERIES = ROOT / "discoveries"
KB_DIR = ROOT / "knowledge_base"
REPORTS = ROOT / "reports"
GEO_RAW = ROOT / "geography" / "raw"
GEO_PROCESSED = ROOT / "geography" / "processed"
GEO_VALIDATION = ROOT / "geography" / "validation"
