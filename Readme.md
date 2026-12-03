# Surge Watch

**A free early-warning tool that tells any US hospital how busy it will be 1–3 weeks from now, what that means for nurse staffing and cost, and where to focus outreach to prevent avoidable admissions. Built only on free public data.**

BlueVista's entry to the Daentra Healthcare Hackathon (December 2–5, 2026).

- **Live site:** https://bluevista-ai.github.io/med-data-hackathon/ (once Pages is switched on)
- **Memo:** [docs/MEMO.md](docs/MEMO.md) · **Methods:** in the app (top bar) · **Scores:** [reports/model_scores.md](reports/model_scores.md)

## What it does
1. **Claim your hospital:** search any of 5,435 US hospitals; the map flies there and outlines its area. Links are shareable (`?h=<CMS ID>&role=...`).
2. **Forecast:** respiratory admissions and bed and ICU occupancy, 1–3 weeks ahead, with a likely range.
3. **Factor switches:** turn data groups on and off. Each combination is a separately trained model (128 versions) with its measured accuracy on held-out seasons.
4. **What's driving it, and track record:** each group's push on the forecast, and past forecasts against what actually happened. The Week slider replays past seasons on the map.
5. **Staffing:** extra beds become nurse shifts, then the cost of booking now vs covering late. Assumptions are editable and sourced.
6. **Outreach:** counties and zip codes to focus on, with reasons and a CSV download. It covers places and groups, never people. Two triggers: a weekly virus surge and daily bad air or smoke.
7. **Scenarios:** plan for the high end, a snowstorm next week, or vaccinating 10% more seniors.
8. **Map layers:** community risk, radar, weather warnings, smoke plumes, air quality.

## Results
On two flu seasons the model never trained on (2024–25 and 2025–26), using only data published by each forecast date, it beat the better simple baseline ("carry forward" or "same week last year") on weekly respiratory admissions:

| | 2024–25 | 2025–26 |
|---|---|---|
| All states | 16–30% lower error | 38–42% lower |
| Utah | 32–35% lower | 30–33% lower |
| California | 19–37% lower | 42–51% lower |

Wastewater and ER virus data add the most (6.5% lower error nationally). Details are in the memo and `reports/model_scores.md`.

## Run it
**App** (needs Node 20+):
```bash
cd app && npm install && npm run dev
```
The app reads precomputed files in `app/public/data/`, which are committed, so it runs without the pipeline.

**Pipeline** (needs Python 3.11; rebuilds every data file; about 45 minutes the first time (large downloads plus about 11 minutes of model training)):
```bash
uv venv --python 3.11 .venv && uv pip install -p .venv/bin/python -r pipeline/requirements.txt
.venv/bin/python -m pipeline.run_all
```
No API keys are needed. Downloads are cached in `data/raw/`, which is ignored by git. See [pipeline/README.md](pipeline/README.md) for each step.

**Deploy:** `.github/workflows/pages.yml` builds `app/` and publishes it to GitHub Pages on every push to `main` (Settings → Pages → Source: GitHub Actions).

## Repo map
| Path | What |
|---|---|
| `pipeline/` | Python: download, features, model, backtest, scenarios, app data export |
| `app/` | Vite + React + TypeScript, deck.gl + MapLibre; static, no back end |
| `docs/` | [Memo](docs/MEMO.md), [PRD](docs/PRD.md) (plus a [2-page PDF](docs/Surge_Watch_PRD.pdf)), [build plan](docs/PLAN.md), [data sources](docs/DATA_SOURCES.md), [data contract](docs/DATA_CONTRACT.md) |
| `reports/` | Baseline and model scores |
| `ProjectBreif.md` | The hackathon's participant brief |

## Data
All free public data, with no keys and no patient data:
- **CDC:** NHSN hospital data, NWSS wastewater, NSSP ER visits, flu vaccination, PLACES, SVI
- **CMS:** hospitals, cost reports, ER volume, nursing home staffing
- **EPA:** AQS and AirNow
- **NOAA:** HMS smoke
- **Open-Meteo:** weather
- **US Department of Labor:** unemployment claims
- **Census Bureau:** geocoder, gazetteer, county shapes, zip files

The full list with dataset IDs is in [docs/DATA_SOURCES.md](docs/DATA_SOURCES.md) and the app's Methods page.
