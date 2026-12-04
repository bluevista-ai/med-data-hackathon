# Upstream

**A free early-warning tool that tells a hospital how busy it will be 1–3 weeks from now, what that means for nurse staffing and cost, and which patients to reach before the surge. Built only on free public data.**

BlueVista's entry to the Daentra Healthcare Hackathon (December 2–5, 2026). Submission (memo, repo, 2-minute Loom) is due **Friday Dec 4 at noon**; demos are Saturday at 9am.

- **Live site:** https://bluevista-ai.github.io/med-data-hackathon/ (live once the repo is public and Pages is on; see [What's left](#whats-left))
- **Memo:** [docs/MEMO.md](docs/MEMO.md) ([PDF](docs/Upstream_Memo.pdf)) · **Scores:** [reports/model_scores.md](reports/model_scores.md) · **Every dataset checked:** [docs/DATA_SOURCES.md](docs/DATA_SOURCES.md)

**Contents:** [What we're trying to do](#what-were-trying-to-do) · [Ben: start here](#ben-start-here) · [What the app does](#what-the-app-does) · [Data sources](#data-sources) · [Rules](#rules) · [How it fits together](#how-it-fits-together) · [Results](#results) · [Run it](#run-it) · [What's left](#whats-left) · [Repo map](#repo-map)

## What we're trying to do
Respiratory surges (flu, RSV, COVID) fill hospitals every winter, and hospitals mostly react after the beds are full: last-minute overtime and agency nurses cost far more than planned shifts, and many of the admissions were preventable with a flu shot or a check-in call a couple of weeks earlier.

The public data that sees a surge coming already exists: wastewater shows a virus rising 1–2 weeks before patients arrive, and ER visit trends show it next. Upstream turns that into three things a hospital can act on:
1. **A forecast** of respiratory admissions and bed use for the hospital's area, 1, 2 and 3 weeks ahead, with a likely range and a track record you can check.
2. **Staffing:** how many extra nurse shifts that means, which shifts are short, who to call, and what booking now saves versus covering late.
3. **Outreach:** which high-risk patients to text or email first (flu/RSV surge, bad-air and smoke days, overdue follow-ups), so fewer of them end up admitted.

"Upstream" is public health's word for acting before people get sick. The demo runs as a simulated **Intermountain Health** network so judges can click through it as a real admin would.

## Ben: start here
Boston built the app and the pipeline; **Ben owns the data from here through submission.** That means:
1. **Know every source.** Read [Data sources](#data-sources) and [Rules](#rules) below, then skim [docs/DATA_SOURCES.md](docs/DATA_SOURCES.md) (everything we checked, including what we dropped and why).
2. **Refresh the data Friday morning** so the live site shows the newest week: run the pipeline (see [Run it](#run-it)), check the printed Utah sanity check and that `reports/model_scores.md` still shows the model beating the baselines, then commit `app/public/data/` and `reports/`.
3. **Check the app still reads right** after a refresh: open the demo, look at Network, a hospital's Overview and Forecast and data. Every number should carry its label (observed, estimated, simulated or assumed).
4. **Keep the docs in step:** if a source, lag or rule changes, update this README, `docs/DATA_SOURCES.md` and the app's Methods text (`app/src/Methods.tsx`) together.
5. Then the items in [What's left](#whats-left).

If something breaks: downloads are cached in `data/raw/` (one day; CMS files one week). Delete a file there to force a fresh download. Each step can also run alone (`pipeline/README.md`).

## What the app does
Demo login (no password): **network admin** (all 8 hospitals) or **hospital admin** (one hospital). The network: Intermountain Medical Center (Murray), Utah Valley (Provo), St. George Regional, McKay-Dee (Ogden) and Logan Regional in Utah; Lutheran (Wheat Ridge) and St. Mary's Regional (Grand Junction) in Colorado; St. Vincent Regional (Billings) in Montana.

| Screen | What it shows |
|---|---|
| **Network** | Map of the hospitals (circle size = open nurse shifts); click one for its week. **Suggested moves**: each hospital fills from its own float pool, then same-state hospitals lend float nurses; apply one or all. |
| **Overview** | Four numbers (admits, extra patients in beds, open shifts, patients to reach), this week's open-shift heatmap, what's driving the forecast, top patients to reach, track record. |
| **Staffing** | Two-week board of open shifts by unit and day/night. Click a shift for a ranked **who to ask** list with Text and Call (simulated replies). Auto-fill, post to float pool, cost booked now vs last minute. |
| **Patients** | High-risk patients for each trigger (flu/RSV surge, bad air, overdue follow-up), a message preview, and a simulated send. |
| **Forecast and data** | Radar-style map of the state and its neighbors, week by week (slider + Play: last 12 weeks, then 3 forecast weeks); area and state numbers with the forecast range; drivers; track record; what it means for staffing. |

"Explore any US hospital" on the login opens the full national explorer (5,435 hospitals, data toggles, scenarios, map layers).

**Real vs simulated:** forecasts, hospitals, beds, ER volume, areas and health rates are real public data. Patients and nurse rosters are **simulated**: made-up names, 555 phone numbers, example.com emails, standing in for what a hospital's own EHR and staffing system would supply. Texts and calls are never sent.

## Data sources
All free and public. No API keys, no accounts, no patient data. Dataset IDs are on data.cdc.gov unless noted. "Lag" is how many weeks after a week ends we treat its data as public in the backtest.

### What we forecast (the target)
| Source | Publisher | ID / link | Gives us | Grain, since | Lag |
|---|---|---|---|---|---|
| Weekly Hospital Respiratory Data | CDC NHSN | `ua7e-t2fy` (`mpgq-jmmr` preliminary) | Respiratory admissions (flu + COVID + RSV) per 100k, inpatient and ICU % occupied, hospitals reporting | State, weekly, 2020-08 on | 1 wk |

### Forecast signals (model inputs, grouped as the app's toggles)
| Group | Source | Publisher | ID / link | Gives us | Lag |
|---|---|---|---|---|---|
| Season | Calendar, US holidays | `holidays` library | – | Week of year, holiday weeks (known in advance) | 0 |
| Viruses | Wastewater viral activity | CDC NWSS | `atcp-73re` | COVID, flu A, RSV levels at ~1,770 sites, weekly, 2022 on | 1 wk |
| Viruses | Wastewater measles | CDC NWSS | `akvg-8vrb` | Measles detections, 833 sites, 2024-04 on | 1 wk |
| Viruses | ER visit trajectories | CDC NSSP | `rdmq-nq56` | Share of ER visits for flu/COVID/RSV, ~950 Health Service Areas, weekly, 2022-10 on | 1 wk |
| Weather | Historical weather archive | Open-Meteo | open-meteo.com | Cold, heat, snow at 61 population-weighted points, daily, 2022-06 on | 0 |
| Air | Daily AQI by county | EPA AQS | aqs.epa.gov airdata files | Weekly mean AQI, unhealthy days (history to 2026-06) | 0 |
| Protection *(experimental)* | Flu vaccination coverage | CDC | `vh55-3he6` | Share vaccinated by state and age (65+, 6 mo–4 yr), monthly in season | 4 wk |
| Discharge *(experimental)* | Payroll-Based Journal daily nurse staffing | CMS | data.cms.gov | Nursing home staffing hours per resident, agency share; used only from each quarter's **release date** | quarterly |
| Economy | Weekly unemployment claims (`ar539`) | US Dept. of Labor | oui.doleta.gov | Claims per state, weekly | 1 wk |
| Community | PLACES county estimates 2025 | CDC | `swc5-untb` | Asthma, COPD, diabetes, heart disease rates | static |
| Community | Social Vulnerability Index 2022 | CDC/ATSDR | svi.cdc.gov | Age, poverty, uninsured, no car | static |

### Hospitals, areas and the map
| Source | Publisher | Gives us |
|---|---|---|
| Hospital General Information (`xubh-q36u`) | CMS | All 5,435 hospitals: name, address, county, type, ER yes/no |
| Hospital Provider Cost Report 2024 | CMS | Beds; each hospital's share of its area's beds |
| Timely and Effective Care, measure EDV (`yv7e-xc69`) | CMS | ER volume band (low → very high), to turn ER percentages into visit counts |
| Batch geocoder, gazetteer, zip-county file, county shapes | US Census Bureau | Hospital coordinates and counties; zips for outreach; map shapes |
| Zip → Hospital Service Area crosswalk (2019) | Dartmouth Atlas | Which area each county and zip belongs to |
| Reporting-area AQI forecasts (`reportingarea.dat`) | EPA AirNow | Tomorrow's air quality: the bad-air outreach trigger and map layer |
| HMS smoke plumes | NOAA | Wildfire smoke polygons for the smoke trigger and map layer |

The app lists every source with its row count and download date on its Methods page (built from `app/public/data/sources.json`).

### Checked and dropped
No free, current feed for **norovirus**, **pollen** or **overdose ER visits**, so they're out (decided 2026-12-02; no more searching). School calendars and TSA travel were also dropped. Details in [docs/DATA_SOURCES.md](docs/DATA_SOURCES.md).

## Rules
These keep the forecast honest and the demo safe. Don't break them without telling the team.

**Data**
1. **Free public data only.** No keys, no paid APIs, no real patient data.
2. **Rates, not raw counts.** NHSN counts collapse in the **2024 reporting gap** (May–Oct 2024, when reporting was voluntary and hospitals reporting fell from ~5,400 to ~2,000). We model per-100k and percent fields and flag those months (`config.REPORTING_GAP`).
3. **ER data is a percentage**, not visits. We convert with each hospital's CMS ER volume band and label that as an assumption.
4. **Every number is labeled:** **observed** (published data), **estimated** (our model), **simulated** (made-up patients and staff) or **assumed** (rates like nurse pay and patients per nurse). The app shows the label next to the number.

**Fair forecasting (the backtest)**

5. **Only data that was public on the forecast date.** Each signal is shifted by its publication lag (tables above; `config.PUBLICATION_LAG_WEEKS` and `features.PUBLICATION_LAG`). Nursing home staffing is used only from each quarter's release date.
6. **Weather uses what was known then:** observed weather up to the forecast date, never the actual future weather.
7. **Training starts 2022-10** (when ER and wastewater data begin); 2020–22 COVID-era seasons are dropped.
8. **Held-out test seasons:** 2024–25 (main) and 2025–26. The model **retrains monthly** as it walks forward and never sees a test week before forecasting it.
9. **Beat the baselines or it doesn't ship:** every version is scored against "carry forward" (next week = this week) and "same week last year". Results are reported as % lower error than the better one.
10. **Toggles:** 7 optional groups (season is always on) → 128 model versions, each scored. Groups with no measurable gain are marked **experimental** and left out of the default model (today: protection and discharge).

**Area and hospital numbers**

11. **Area forecast** = state forecast × the area's ER respiratory share versus its state × its community risk multiplier. **Hospital forecast** = area forecast × the hospital's share of the area's beds. Both are labeled estimated.
12. **Radar map history** (past weeks per area) is estimated from the state's actual numbers scaled to the area's latest level; only the forecast weeks come from the model.

**Simulated network**

13. Patients: 150 per hospital, made-up names, 555 numbers, example.com emails; their conditions follow the area's real PLACES rates.
14. Nurse need per shift = base staffing + forecast extra patients ÷ patients per nurse (ER 4, ICU 2, Med-Surg 5, California Title 22). Rates: staff $45/h, overtime $67.50/h, agency $90.54/h; last minute = half overtime, half agency (`app/public/data/staffing_defaults.json`).
15. New hospitals go **at the end** of `HOSPITALS` in `pipeline/synthetic.py` so the shared random seed leaves the existing hospitals' patients and rosters unchanged.

**Repo**

16. **The repo goes public.** Never commit keys or `.env` files (`.gitignore` covers them). Raw downloads stay in `data/` (ignored); the app's data files in `app/public/data/` are committed.
17. Plain language in the app and docs; the Loom is **2 minutes**.

## How it fits together
```
public data ──► pipeline/ (Python) ──► app/public/data/*.json ──► app/ (React, static) ──► GitHub Pages
```
`python -m pipeline.run_all` runs these steps in order:

| Step | Module | Writes |
|---|---|---|
| Hospital data targets | `targets.py` | `data/processed/targets_state_week.parquet` (+ Utah sanity check) |
| Local ER data by area | `local.py` | county → area lookup, ER share by area and state |
| Hospital geocodes | `geocode.py` | hospital coordinates and counties |
| Baselines and backtest | `evaluate.py` | `reports/baselines.md`, `scores.json` |
| Weather | `weather.py` | state-week weather (~5 min first time) |
| Nursing home staffing | `nursing_homes.py` | state-week staffing by release date (16 large files first time) |
| Factor group features | `features.py` | every group's signals with their lags |
| Model | `model.py` | LightGBM per horizon, 128 versions, live forecast with range, drivers (~11 min) |
| App data files | `export.py` | `hospitals.json`, `forecast_state.json`, `drivers.json`, `scores.json`, `sources.json`, `staffing_defaults.json`, `reports/model_scores.md` |
| Area and hospital forecasts | `areas.py` | `forecast_area.json`, `hospital_forecast.json`, `outreach.json` |
| County shapes | `shapes.py` | `counties.geojson` |
| Smoke and air layers | `layers.py` | `smoke_*.geojson`, `air.json` |
| What-if scenarios | `scenarios.py` | `scenarios.json` |
| Simulated network | `synthetic.py` | `network.json` (8 hospitals, patients, rosters, float pools) |

File shapes are in [docs/DATA_CONTRACT.md](docs/DATA_CONTRACT.md).

## Results
On two flu seasons the model never trained on, using only data published by each forecast date, it beat the better simple baseline on weekly respiratory admissions:

| | 2024–25 | 2025–26 |
|---|---|---|
| All states | 16–30% lower error | 38–42% lower |
| Utah | 32–35% lower | 30–33% lower |
| California | 19–37% lower | 42–51% lower |

Wastewater and ER virus data add the most (6.5% lower error nationally). Details: memo and `reports/model_scores.md`.

## Run it
**App** (Node 20+). It reads the committed files in `app/public/data/`, so it runs without the pipeline:
```bash
cd app && npm install && npm run dev
```

**Pipeline** (Python 3.11; about 45 minutes the first time: large downloads plus ~11 minutes of model training):
```bash
uv venv --python 3.11 .venv && uv pip install -p .venv/bin/python -r pipeline/requirements.txt
.venv/bin/python -m pipeline.run_all
```
To rebuild only the simulated network: `.venv/bin/python -m pipeline.synthetic`.

**Deploy:** `.github/workflows/pages.yml` builds `app/` and publishes to GitHub Pages on every push to `main`.

## What's left
- [ ] **Ben:** refresh the data Friday morning and check it ([Ben: start here](#ben-start-here)).
- [ ] Make the repo public, then Settings → Pages → Source: **GitHub Actions**, and re-run the "Deploy app to GitHub Pages" workflow.
- [ ] Update the memo for the current app (Upstream name is in; screens, 8 hospitals and the radar map aren't), then rebuild `docs/Upstream_Memo.pdf`.
- [ ] Record the 2-minute Loom.
- [ ] Submit memo, repo link and Loom by **Friday noon**.

## Repo map
| Path | What |
|---|---|
| `pipeline/` | Python: downloads, features, model, backtest, area and hospital forecasts, simulated network, app data export ([README](pipeline/README.md)) |
| `app/` | Vite + React + TypeScript; deck.gl + MapLibre for the national explorer; static, no back end |
| `app/public/data/` | The JSON files the app reads (committed) |
| `docs/` | [Memo](docs/MEMO.md), [PRD](docs/PRD.md) ([PDF](docs/Upstream_PRD.pdf)), [build plan](docs/PLAN.md), [data sources](docs/DATA_SOURCES.md), [data contract](docs/DATA_CONTRACT.md) |
| `docs/brand/` | [Brand guide](docs/brand/BRAND.md): name, logo files, colors, type |
| `docs/design/` | [Claude Design boards](docs/design/README.md): every UI exploration and what was chosen |
| `reports/` | Baseline and model scores |
| `ProjectBreif.md` | The hackathon's participant brief |
