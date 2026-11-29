"""python -m flow.experiments.run_single <cfg.json> <group> <keep_steps 0|1> — one isolated run."""
import sys
from pathlib import Path

from flow.experiments.runner import run_one

if __name__ == "__main__":
    s = run_one(Path(sys.argv[1]).read_text(), sys.argv[2], sys.argv[3] == "1")
    sys.exit(1 if "error" in s else 0)
