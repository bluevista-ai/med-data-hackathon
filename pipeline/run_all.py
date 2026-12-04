"""Run the whole pipeline in order.

Run: python -m pipeline.run_all
Downloads are cached in data/raw/ (a day for CDC, a week for CMS; geocodes,
weather and nursing home summaries until deleted). The model step takes
10-20 minutes on a laptop.
"""
from __future__ import annotations

import time

from . import areas, evaluate, layers, scenarios, shapes, synthetic, export, features, geocode, local, model, nursing_homes, targets, weather

STEPS = [
    ("Hospital data targets", targets.main),
    ("Local ER data by area", local.main),
    ("Hospital geocodes", geocode.main),
    ("Baselines and backtest", evaluate.main),
    ("Weather (Open-Meteo, paced, ~5 min first time)", weather.main),
    ("Nursing home staffing (CMS, ~16 large files first time)", nursing_homes.main),
    ("Factor group features", features.main),
    ("Model, backtest and 128 toggle versions", model.main),
    ("App data files and model report", export.main),
    ("Area and hospital forecasts, outreach triggers", areas.main),
    ("County shapes for the map", shapes.main),
    ("Smoke and air quality map layers", layers.main),
    ("What-if scenarios", scenarios.main),
    ("Simulated Intermountain network (patients, nurse rosters)", synthetic.main),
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
