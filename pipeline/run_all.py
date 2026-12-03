"""Run the whole pipeline in order.

Run: python -m pipeline.run_all
Downloads are cached in data/raw/ (a day for CDC, a week for CMS; geocodes until
deleted), so reruns are quick.
"""
from __future__ import annotations

import time

from . import evaluate, export, geocode, local, targets

STEPS = [
    ("Hospital data targets", targets.main),
    ("Local ER data by area", local.main),
    ("Hospital geocodes", geocode.main),
    ("Baselines and backtest", evaluate.main),
    ("App data files", export.main),
]


def main() -> None:
    t0 = time.time()
    for i, (name, fn) in enumerate(STEPS, 1):
        print(f"\n[{i}/{len(STEPS)}] {name}")
        t = time.time()
        fn()
        print(f"  done in {time.time() - t:.0f}s")
    print(f"\nPipeline finished in {time.time() - t0:.0f}s.")


if __name__ == "__main__":
    main()
