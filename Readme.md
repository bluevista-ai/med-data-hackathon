# Surge Watch

**A free early-warning tool that tells any US hospital how busy it will be 1–3 weeks from now, what that means for nurse staffing and cost, and where to focus outreach to prevent avoidable admissions. Built only on free public data.**

BlueVista's entry to the Daentra Healthcare Hackathon (December 2–5, 2026).

- **Live site:** https://bluevista-ai.github.io/med-data-hackathon/ (once Pages is switched on)
- **Memo:** [docs/MEMO.md](docs/MEMO.md) · **Methods:** in the app (top bar) · **Scores:** [reports/model_scores.md](reports/model_scores.md)

## What it does
The demo runs as a simulated **Intermountain Health** network: five real hospitals (Murray, Provo and St. George in Utah; Wheat Ridge, CO; Billings, MT).
1. **Demo login:** network admin, or one hospital's admin. No password.
2. **Network overview:** every hospital's surge outlook, extra patients in beds, open nurse shifts and patients to reach, worst first.
3. **Hospital overview:** one plain answer ("expect about 18 more patients in beds next week; 40 nurse shifts still open"), key numbers, a to-do list, what's driving it, and the track record.
4. **Staffing:** a week schedule by unit and shift. Red shifts are short of what the forecast needs. Drag (or click) float and travel nurses in, or auto-fill; see booked vs last-minute cost.
5. **Patients and outreach:** high-risk patients for the flu/RSV surge, a bad-air day (simulate one) or overdue follow-ups. Preview a friendly text or email and "send" it. Sending is simulated.
6. **Forecast and data:** the full explorer for that hospital:
    - map of its area
    - data switches with measured accuracy (128 model versions)
    - season replay
    - scenarios
    - map layers (risk, radar, warnings, smoke, air quality)
    - methods

**Real vs simulated:** forecasts, hospitals, beds, ER volume, areas and health rates are real public data. The patients and nurse rosters are simulated: made-up names, 555 phone numbers, example.com emails. They stand in for what a hospital's own EHR and staffing system would supply. Anyone can also explore all 5,435 US hospitals from the login screen.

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
