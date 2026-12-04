# pipeline

Python code that downloads the public data, builds features, trains and scores the models, and exports the JSON files the app reads. No keys needed.

## Setup
```bash
uv venv --python 3.11 .venv
uv pip install -p .venv/bin/python -r pipeline/requirements.txt
```
(Plain `python3.11 -m venv .venv && .venv/bin/pip install -r pipeline/requirements.txt` works too.)

## Run (from the repo root)
Everything, in order:
```bash
.venv/bin/python -m pipeline.run_all
```
Or one step at a time:
```bash
.venv/bin/python -m pipeline.local      # CDC ER data by area -> county_hsa, er_hsa_week, er_state_week
.venv/bin/python -m pipeline.geocode    # Census batch geocoder -> data/raw/hospital_geocodes.parquet
.venv/bin/python -m pipeline.targets    # hospital data -> data/processed/targets_state_week.parquet (+ Utah sanity check)
.venv/bin/python -m pipeline.evaluate   # baselines + backtest -> reports/baselines.md and .json
.venv/bin/python -m pipeline.export     # app files -> app/public/data/*.json
```
Downloads are cached in `data/raw/` for a day (CMS files for a week); delete a file there to force a fresh download.

## Modules
- `config.py`: paths, dataset IDs, training window, test seasons, publication lags
- `fetch.py`: cached downloads from data.cdc.gov and the CMS Provider Data Catalog
- `targets.py`: NHSN weekly hospital data -> the forecast targets, one row per state per week
- `local.py`: CDC ER visit share by area (Health Service Area) and the county → area lookup
- `geocode.py`: street-address coordinates and county codes for every hospital
- `run_all.py`: runs every step in order
- `weather.py`: past weather per state from Open-Meteo (population-weighted points)
- `nursing_homes.py`: CMS daily nursing home staffing → state-week, with each quarter's release date
- `features.py`: signals for each factor group, and their publication lags
- `areas.py`: county risk multiplier, area and hospital forecasts, virus and smoke/bad-air outreach triggers
- `shapes.py`: county shapes for the map, with area id and risk multiplier
- `layers.py`: NOAA smoke plumes (latest and demo days) and AirNow air quality points for the map
- `scenarios.py`: what-if scenarios (high end of range, snowstorm, vaccinate 10% more seniors)
- `synthetic.py`: simulated Intermountain network: 8 real hospitals, 150 synthetic patients each (conditions from real area rates), nurse rosters and a float/travel pool; staffing need from the real forecast
- `model.py`: LightGBM model, fair monthly-retrain backtest, 128 toggle versions, live forecast with range, drivers
- `evaluate.py`: the two baselines and the fair-backtest scoring every model uses
- `export.py`: writes the app's data files (shapes in `docs/DATA_CONTRACT.md`)
