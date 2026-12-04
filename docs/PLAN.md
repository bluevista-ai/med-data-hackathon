# Surge Watch – Build Plan

How we get from an empty repo to a submitted product by **Fri 2026-12-04 at noon**, then the live demo **Sat 2026-12-05 at 9am**. What we build and why is in [PRD.md](PRD.md); every dataset is in [DATA_SOURCES.md](DATA_SOURCES.md).

Written 2026-12-03; updated the same day after Boston's review (see Decisions from the plan review below). Phase 1 is broken into individual steps; later phases list exactly what has to be done and how we know it's finished. Times are targets, not promises. The **Thursday 8pm checkpoint** decides what gets cut.

## Decisions from the plan review (2026-12-03)
- **National model, two polished states.** Train on every state. Polish **Utah** and **California** (wildfire smoke; Justin is in San Francisco). Other states show real forecasts with less polish. No dummy data anywhere.
- **Areas:** forecasts use the CDC ER data's ~950 county-group Health Service Areas (`hsa_nci_id`), the finest level the data supports. The map shows counties grouped into those areas. When zoomed in, a Census tract layer shows the risk multiplier (PLACES has ~79,000 tracts, and tracts sit neatly inside counties). Zip codes appear only in the outreach CSV export. Dartmouth's zip-based service areas are dropped.
- **Training window:** start at **Oct 2022**, when ER and wastewater data begin. 2020–22 is dropped as a COVID anomaly.
- **Test seasons:** **2024–25** is the main held-out test. **2025–26** is a second test and the replay season.
- **Fair backtest:**
  - Every signal is delayed by its normal publication lag, so each pretend forecast date sees only what had been posted.
  - Past weather is used freely.
  - Future weather comes from **the forecast as it was issued on that date** (Open-Meteo's historical forecast archive; to verify). "Perfect weather" is allowed only in scenario mode, labeled.
- **Retraining:** once a month through the test seasons.
- **Data sources simplified (items 6–8):**
  - Hospitals get map coordinates from the free Census Bureau geocoder, with zip-code centers as the fallback.
  - Past weather comes from Open-Meteo for every state; NOAA stations only double-check Utah snow.
  - The school calendar and TSA travel are dropped as low value.
- **Phase 1 is split** into 1a (the critical path, by 2pm) and 1b (afternoon).
- **Toggles:**
  - The 128 toggle versions are scored on **one target, using only the best-guess (middle) forecast**.
  - The low/high range and the other targets are built only for the full model.

## Ground rules
- **Branches:**
  - This work lives on the `boston` branch, so it can't conflict with anything on `main`. Merge `main` into `boston` whenever `main` changes.
  - Open a PR into `main` once Phase 1 works.
- **Whole team owns everything.** Say what you're taking in the team chat before starting it, and keep pull requests small.
- **The repo goes public Friday morning.** Never commit keys, tokens or `.env` files. Raw data stays out of git (`data/raw/` is ignored).
- **Data rules:**
  - Model percentages and per-hospital rates, never raw counts.
  - Flag May–Oct 2024, when hospital reporting was voluntary.
  - Lagged sources are for training only; live sources are for the current week.
- **Label every number shown in the app** as observed, estimated or assumed.

## Phases at a glance
| Phase | What | When (target) | Done when |
|---|---|---|---|
| 0 | Setup and team admin | Done | Skeleton and Prelint done; submission admin handled by the team |
| **1a** | **Critical path: hospital data, baselines, data spec, map shell** | **Thu by ~2pm** | **Baseline scores for all states; app shell reads placeholder files** |
| 1b | Local ER data, hospital list with coordinates, pickers, deploy | Thu afternoon | Every hospital on the map; picker works |
| 2 | Factor groups and the real model | Done (Thu) | Model beats baselines; the 128 toggle versions are scored |
| 3 | Local forecasts, B alerts, staffing | Thu ~5pm–9pm | Area and hospital forecasts, both B triggers, shifts and dollars exported |
| 4 | App features (runs alongside 1–3) | Done (Thu) | All P0 screens read real files |
| 5 | Checkpoint, then P1 if time allows | Thu 8pm–late | P0 works end to end; P1 only after that |
| 6 | Ship | Fri 8am–noon | Live site, memo, two-minute Loom, repo public, submitted |
| 7 | Demo prep | Fri afternoon–Sat 9am | Rehearsed demo, Q&A answers, backup video |
| 8 | After the hackathon | – | Roadmap only (PRD P2) |

---

## Phase 0 – Setup and team admin
- [x] **Prelint** connected to the repo (Boston, 2026-12-03).
- [x] Organizers' `DaentraHackathon` account added to the repo.
- [x] **Repo skeleton** on `boston`: `pipeline/`, `app/`, `docs/`, `data/`, `.gitignore`.
- [x] **Submission admin** (team leader, Discord, submission link): the team handles it (Boston, 2026-12-03).
- No GitHub issues; the team coordinates directly.

---

## Phase 1 – Foundation (detailed)
**Goal:** real data in, a first honest score out, and an app shell the rest of the work plugs into. Two tracks run side by side.

**Split:**
- **Phase 1a, the critical path, by ~2pm:** steps 1, 2, 3, 4, 7 and 8 (pipeline) and steps 10, 11, 13 (app). The map shell uses placeholder hospital points until step 6 lands.
- **Phase 1b, Thursday afternoon:** steps 5, 6, 9 (pipeline) and steps 12, 14 (app). None of these blocks Phase 2.

### Track 1A – Pipeline and baselines
**1. Python environment**
- Python 3.11+, in a virtual environment at `.venv/` (ignored by git).
- `pipeline/requirements.txt`:
  - `pandas`, `pyarrow`, `requests`, `numpy`
  - `lightgbm`, `scikit-learn`, `shap`
  - `geopandas`, `shapely`
  - `holidays`
- Check: `python -c "import lightgbm, geopandas"` runs.

**2. Config** – `pipeline/config.py`
- Paths: `data/raw/`, `data/interim/`, `data/processed/`, `app/public/data/`.
- Dataset IDs (from DATA_SOURCES.md):
  - NHSN `ua7e-t2fy` (final) and `mpgq-jmmr` (preliminary)
  - NSSP `rdmq-nq56` and `vjzj-u7u8`
  - wastewater `atcp-73re`, measles `akvg-8vrb`
  - flu vaccination `vh55-3he6`
  - CMS hospital list `xubh-q36u`
- Constants:
  - Utah's state FIPS is `49`.
  - Forecast horizons are 1, 2 and 3 weeks.
  - Training starts 2022-10-01.
  - Test seasons: 2024–25 (main) and 2025–26 (second test and replay).
  - Publication lags per source (hospital data ~1 week, wastewater ~1 week, ER data ~1 week; set from each dataset's release dates).
  - A season runs from week 40 to week 20 of the next year.
  - The reporting-gap window is 2024-05-01 to 2024-10-31.

**3. Download helper** – `pipeline/fetch.py`
- A function that pages through any data.cdc.gov dataset (Socrata `$limit` / `$offset`, 50,000 rows per page) and saves it to `data/raw/<id>.parquet`.
- It skips the download if the file is less than a day old, and writes a `data/raw/manifest.json` with each dataset's download time and row count.
- No key is needed for the data.cdc.gov or data.cms.gov downloads.

**4. Hospital data (the forecast target)** – `pipeline/targets.py`
- Download both NHSN datasets. Use the final file for history and the preliminary file for the newest weeks that aren't final yet.
- **Check the actual column names first** (e.g. `pctinptbedsocc`, `pcticubedsocc`, the admissions-by-age fields and the hospitals-reporting counts). Write the mapping in one place.
- Build one table, one row per state per week, with:
  - inpatient bed occupancy %
  - ICU occupancy %
  - flu + COVID + RSV new admissions per reporting hospital
  - admissions by age band (0–4, 5–17, 18–49, 50–64, 65–74, 75+)
  - hospitals reporting
  - a `reporting_gap` flag
- Per 100,000 people: use state population summed from the SVI county file (`E_TOTPOP`), so we don't need a Census API key.
- Keep 2020–22 in the file for reference, but the model uses weeks from 2022-10-01 on.
- Save to `data/processed/targets_state_week.parquet`.
- **Sanity check:** Utah, week ending 2026-11-21, should show about 6,170 inpatient beds and 4,210 occupied, 850 ICU beds occupied, 133 new flu admissions and 28 COVID. These figures were checked by hand on 2026-12-02. Fail loudly if they're far off.

**5. Local ER data** – `pipeline/local.py`
- Download NSSP `rdmq-nq56`. Build an area-week table (Health Service Area × week) with ER % for COVID, flu and RSV. Use the pathogen columns, not "combined".
- Save the county → area mapping the dataset carries (`hsa_nci_id`, `hsa_counties`, `fips`). It defines every area in the product.
- Save to `data/processed/er_hsa_week.parquet`.
- Check: Utah has about 11 areas, and San Juan County is its own area.

**6. Hospital list** – `pipeline/hospitals.py`
- Download CMS Hospital General Information `xubh-q36u` from the data.cms.gov provider-data API: 5,435 hospitals.
- Keep these fields: CMS ID, name, address, city, state, county, type, ownership, ER yes/no and star rating.
- The map needs coordinates to place each hospital, and the CMS list has only addresses. Get them from the free Census Bureau geocoder's batch service (no key, up to 10,000 addresses per batch). Any address it can't match falls back to its zip code's center, flagged as approximate.
- Export `app/public/data/hospitals.json`, all US hospitals, with these minimal fields: `id`, `name`, `city`, `state`, `county`, `lat`, `lon`, `type`, `er`.
- Check: about 50 Utah hospitals have coordinates.

**7. Baselines and the scoring harness** – `pipeline/evaluate.py`
- Two baselines, for every state, target and horizon:
  - **Same week last year:** the value 52 weeks before the target week.
  - **Carry forward:** the latest observed value.
- **Rolling-origin backtest:**
  - For each week in the test seasons, forecast 1, 2 and 3 weeks ahead using only data **published** by that week (apply each source's publication lag).
  - Models are retrained once a month as the test moves forward.
  - Score it with mean absolute error (MAE) and mean absolute percentage error (MAPE).
  - Weeks flagged as the reporting gap are scored separately, not mixed in.
- This harness is reused for every model in Phase 2, so the comparison is always the same test.
- Outputs:
  - `reports/baselines.json`
  - a Markdown table at `reports/baselines.md`, by horizon, for Utah and the national average
- **This is the first real result:** how hard the problem is, and the number the model has to beat.

**8. Data contract for the app** – `docs/DATA_CONTRACT.md`
- Write down the exact JSON shape of every file the app reads, so the app can be built with placeholder files before the model exists:
  - `hospitals.json`
  - `forecast_state.json`: state × week × horizon, with a point value, p10/p90 and baselines
  - `forecast_area.json`
  - `drivers.json`: contribution of each factor group
  - `scores.json`: held-out score for each of the 128 group combinations
  - `outreach.json`: B's virus and smoke triggers
  - `staffing_defaults.json`
- Each file carries `generated_at` and a `label` field (observed, estimated or assumed) for every value the app displays.

**9. Pipeline runner** – `pipeline/run_all.py`
- One command runs steps 3–7 in order: `python -m pipeline.run_all`.

### Track 1B – App shell
**10. Scaffold** – `app/`
- Vite + React + TypeScript.
- Libraries:
  - `deck.gl` 9 (`@deck.gl/react`, `@deck.gl/layers`, `@deck.gl/aggregation-layers`)
  - `react-map-gl` with `maplibre-gl`, using a free basemap style (e.g. CARTO Positron or Dark Matter, which need no key)

**11. Map**
- Opens on the US, with buttons to fly to Utah and California.
- Hospitals from `hospitals.json` drawn as 3D columns. Height is a placeholder (constant or bed count) until forecasts exist.
- A 2D/3D toggle.

**12. Hospital picker and role picker**
- Search box over `hospitals.json`. Picking a hospital flies the map to it and stores the choice in the page address, so links are shareable.
- Role picker: staffing, population health or executive.

**13. Layout**
- Top bar: hospital, horizon (1, 2 or 3 weeks), date slider.
- Left: factor panel, with the 8 groups as placeholder toggles.
- Right: forecast panel, showing a placeholder chart that reads `forecast_state.json` from the data contract.

**14. Deploy**
- A GitHub Actions workflow builds `app/` and publishes it to GitHub Pages on each push to `main`.
- Until the repo is public, Pages may not be available for a private repo on our plan. Test the build locally, and switch Pages on Friday morning when the repo goes public.

### Phase 1a status (2026-12-03)
Done: steps 1, 2, 3, 4, 7, 8, 10, 11, 13.
- **Utah sanity check passes exactly** (6,170 beds, 4,210 occupied, 850 ICU, 133 flu and 28 COVID admissions, week ending 2026-11-21).
- **Hospital data already includes per-100k rates and "hospitals reporting" counts**, so no population source is needed.
- **The preliminary file revises recent weeks:** use final data for history and preliminary data only for newer weeks. This is what `targets.py` does.
- **Admissions for ages 50+ only exist from Oct 2024.** Under-5 and other younger bands go back further. B's senior detail can be tested only on 2024–25 and 2025–26.
- **CMS returns 403 for custom user agents;** `fetch.py` sends the default for CMS.
- **Hospitals are placed at their zip code's center for now** (136 of 5,435 have no match; mostly PO-box zips). Phase 1b geocodes them.
- **Baselines:** carry forward wins at 1 week ahead almost everywhere. Same week last year catches up by week 3 in the big 2024–25 season and for California bed occupancy. See `reports/baselines.md`.

### Phase 1b status (2026-12-03)
Done: steps 5, 6, 9, 12, 14. **Phase 1 is complete.**
- **Local ER data:** 949 areas from 3,141 counties, Oct 2022 to Nov 2026. Utah has 10 areas (San Juan County is its own). About 29% of area-weeks have no ER value. `county_hsa.parquet` is the county → area lookup used everywhere.
- **Geocoding:** the Census batch geocoder matched 4,646 of 5,435 hospitals (85%) to a street address in about 25 seconds. 753 fall back to their zip code's center; 36 have no position (not on the map, but still searchable).
- **Area links:** every hospital is linked to its CDC area by the geocoder's county code, else by county name. 77 aren't linked: 59 in Puerto Rico and 5 in other territories, which CDC ER data doesn't cover, plus 13 stragglers.
- **Runner:** `python -m pipeline.run_all` runs the whole pipeline in seconds once downloads are cached.
- **App:**
  - Hospital search by name, city, county, state or CMS ID.
  - The claimed hospital and role are saved in the address (`?h=<CMS ID>&role=...`), so links can be shared.
  - A profile card shows the hospital type, ER, star rating and area.
  - Column width and height scale with zoom.
- **Deploy:** `.github/workflows/pages.yml` builds `app/` and publishes it on pushes to `main`. It needs Pages switched on (Settings → Pages → Source: GitHub Actions) when the repo goes public.
- **Known issue (fixed in Phase 4):** opening a shared link jumps to the hospital, but the basemap can stay blank until the map is moved.


### Phase 1 is done when
- [ ] `python -m pipeline.run_all` downloads and builds the targets, area ER data and the hospital list, and passes the Utah sanity check.
- [ ] `reports/baselines.md` shows baseline errors at 1, 2 and 3 weeks for Utah and nationally.
- [ ] The app runs locally: the US map with every hospital, fly to Utah, pick a hospital, the panels reading placeholder JSON.
- [ ] `docs/DATA_CONTRACT.md` is written, and placeholder files match it.

---

## Phase 2 – Factor groups and the real model
**Features.** Each group becomes state-week (and where possible area-week) features, with 1–4 week lags and rolling averages:
- [ ] **Season and calendar:**
  - week of year (sine and cosine)
  - holiday weeks (the `holidays` package)
- [ ] **Viruses:**
  - wastewater COVID, flu and RSV activity (`atcp-73re`), averaged per state and area, weighted by population served
  - measles wastewater (`akvg-8vrb`)
  - the NSSP ER trend
- [ ] **Weather:**
  - **Past weather:** Open-Meteo historical weather (free, no key) at a few population-weighted points per state, aggregated by week: snowfall, snow depth, minimum and maximum temperature. NOAA NCEI stations only double-check Utah snow.
  - **Weather ahead:** the forecast as it was issued on each forecast date (Open-Meteo historical forecast archive; verify that it exists and goes back to 2022). Never the actual future weather.
  - Cold-snap and heat flags, and days of snow per week.
- [ ] **Air:** EPA AQS daily AQI by county → weekly mean and count of unhealthy days; NOAA HMS smoke days per county → weekly.
- [ ] **Protection:** flu vaccination by state and age (`vh55-3he6`), the share vaccinated so far this season for 65+ and 6 months–4 years.
- [ ] **Discharge pressure:** CMS daily nursing home staffing and census, summed per state per week: staffing hours per resident and the agency share. Nursing Home Provider Info gives free beds. Carry forward between quarterly releases.
- [ ] **Economy:** DOL weekly unemployment claims by state (`ar539.csv`).
- [ ] **Community risk multiplier:** PLACES, SVI 2022, County Health Rankings and USDA rolled into a single score per county and area. Used for scaling and targeting, and tested as a feature.

**Model**
- [ ] LightGBM, one model per horizon (1, 2, 3 weeks), trained on all states.
  - Targets: inpatient occupancy %, ICU %, respiratory admissions per 100k (with age bands for B).
  - Quantile versions give the 10th and 90th percentile range.
- [ ] Same rolling-origin test as the baselines (Phase 1, step 7): publication lags applied, retrained monthly, tested on 2024–25 and 2025–26. Report the % improvement over the better baseline for each season.
- [ ] **What's driving it:** SHAP contributions summed by factor group for each forecast → `drivers.json`.
- [ ] **Toggle versions:**
  - Train one model for every combination of the 7 optional groups (128; season is always on), and save each version's held-out score and forecasts → `scores.json`.
  - Toggle versions predict **one target with the best-guess forecast only**: respiratory admissions per 100k, the target the signals mainly move. The low/high range and the other targets (bed and ICU occupancy) come only from the full model.
  - Run them in parallel on all laptop cores and time the first run. Expect minutes to about an hour.
  - If that takes too long, fall back to all groups, all-but-one (8) and baseline only: 10 versions.
  - Season and calendar always stays on as the floor.
- [ ] Groups with no measurable gain (likely snow or economy) are marked **experimental** in `scores.json`.

**Done when:** the full model beats the better baseline at 1–3 weeks for Utah and nationally, and every group's gain is measured and saved.

---

### Phase 2 status (2026-12-03)
**Done.** Full results: `reports/model_scores.md`.
- **All 8 groups have data:**
  - viruses: wastewater COVID, flu A and RSV from about 1,770 sites; measles detections; state ER share
  - weather: Open-Meteo past weather at 61 population-weighted points, including San Francisco and San Juan County
  - air: EPA daily county AQI
  - protection: flu vaccination for 65+, 6 months–4 years and everyone
  - discharge: CMS daily nursing home staffing, 16 quarters, each used only after its real release date
  - economy: DOL weekly claims
  - community: PLACES and SVI, population-weighted by state
- **Weather in the model is past weather only.** Open-Meteo's archive of past forecasts covers only 7 days ahead and only from 2024, too short for 1–3 week horizons and an Oct 2022 start. Forecast weather is for the daily alerts and scenarios instead.
- **Model:** LightGBM, shallow and heavily regularized (deeper trees overfit with about 100 signals and 2–3 seasons). It predicts the change from the newest published week. Monthly retraining; every signal delayed by its publication lag.
- **Default model = viruses, weather, air, economy, community.** Protection (vaccination) and discharge pressure didn't lower the held-out error, so they're **experimental**: off by default, still switchable.
- **128 toggle versions, not 256:** season is always on and 7 groups switch. Each has held-out scores and a live best guess.
- **Main target (respiratory admissions per 100k) vs the better baseline:**
  - 2024–25: 16–30% lower error nationally, 32–35% in Utah, 19–37% in California
  - 2025–26: 38–42% nationally, 30–33% in Utah, 42–51% in California
- **Bed and ICU occupancy:** mostly better at 1–2 weeks; mixed at 3 weeks (California bed occupancy at 3 weeks is worse than same-week-last-year).
- **Group gains vs the default model (US average):** viruses +6.5%, weather +1.6%. Air, economy and community are within ±1% (noise). Viruses is the clear "unexpected data" win.
- **Live forecast:** issued for the week ending 2026-12-05 from data through 2026-11-28, with a 10th–90th percentile range and "what's driving it" by group.
- **Known gaps:**
  - EPA air data ends June 2026, so the live air signal is missing until AirNow is added (Phase 5).
  - Weather for the live week comes from the archive, which lags about 5 days.

## Phase 3 – Local forecasts, B alerts, staffing
- [ ] **Area forecast:** state forecast × the area's relative ER trend × its risk multiplier → `forecast_area.json`, labeled estimated.
- [ ] **Hospital forecast:**
  - Area forecast × the hospital's share of the area's beds, using CMS cost report beds; join on CMS ID.
  - The ER volume band (CMS measure EDV) turns ER % into rough visit counts.
  - Labeled estimated.
- [ ] **B, virus trigger (weekly):**
  - Expected 65+ and under-5 respiratory admissions × (1 + vaccination gap) × risk multiplier.
  - Ranked list of areas and counties, with the reasons for each.
- [ ] **B, smoke and bad-air trigger (daily):**
  - Fires when the AirNow next-day forecast or smoke reaches an unhealthy level. Verify the NOAA HRRR-Smoke 48-hour forecast; use it if it works.
  - Ranked by asthma and COPD prevalence (PLACES) × age × risk multiplier.
  - Test at state level against the daily ER share for acute respiratory illness (`vjzj-u7u8`) and bed occupancy, including big past smoke events. If it shows no effect, label it experimental.
- [ ] `outreach.json` and the CSV export format: one row per area and group (counties, zip codes, age group, reasons, trigger, rank). **Places and groups only, never people;** see the PRD's "How outreach works".
- [ ] **Staffing defaults:** `staffing_defaults.json` holds nurse-to-patient ratios by unit, staff vs overtime vs agency hourly rates, and shift length. Each is an assumption with a cited source in the memo, and editable in the app.
- [ ] **Season replay data:** for the held-out 2025–26 season, what we forecast 2 weeks ahead vs what happened, plus the baselines, every week.

**Done when:** every file in the data contract is produced from real data.

---

### Phase 3 status (2026-12-03)
**Done** (`pipeline/areas.py`), with the role views in the app.
- **County risk multiplier:** COPD, asthma, diabetes, heart disease (PLACES), plus 65+, poverty, uninsured and no car (SVI), combined into about 0.75–1.35, with its top reasons.
- **Area forecasts for 945 CDC areas:** the state forecast × the area's ER respiratory share relative to its state (clipped 0.5–2). Also fixed: NSSP county codes lacked their leading zero, which had dropped California.
- **Hospital numbers:**
  - beds from the 2024 CMS cost reports (5,078 hospitals)
  - share of the area's beds
  - weekly respiratory admissions
  - extra occupied beds from the state occupancy forecast
  - respiratory ER visits from the CMS ER volume band (midpoint, assumed)
- **Virus trigger:** expected 65+ and under-5 respiratory admissions over 3 weeks by county, using:
  - the state's age-group rates from the last 4 weeks
  - under-5 population assumed as 5/18 of under-18
  - the state vaccination gap and rising wastewater as reasons

  Sorted by count or by rate per 1,000. Utah and California list every county; other states their top 25. CSV export includes zip codes.
- **Smoke and bad-air trigger:** AirNow's free next-day AQI forecast (no key). Counties at AQI 101+ are ranked by asthma and COPD burden. **Today nothing fires (national max forecast AQI 90).** Not yet validated against outcomes: marked experimental.
- **Staffing defaults:**
  - California Title 22 ratios
  - BLS 2024 median RN pay ($45/hour)
  - overtime at 1.5×
  - SIA/NATHO 2025 travel-nurse bill rate ($90.54/hour)
  - late coverage assumed half overtime, half agency

  All editable in the app.
- **App:**
  - staffing view (beds → RN shifts → book-now vs react-late cost)
  - population health view (outreach list, sort, my-area filter, CSV, smoke status)
  - executive summary
  - area forecast on the hospital card
  - map columns scaled by area
- **Not done:**
  - A smoke backtest (needs a past smoke example for the demo).
  - The area forecast isn't validated, because there's no public area-level admissions data. It's labeled estimated.

## Phase 4 – App features (P0)
Built alongside Phases 1–3, against the data contract.
- [ ] **Forecast panel:** 1–3 week forecast with its range, last year, both baselines, and units (ED, ICU, adult, pediatric) where the data has them.
- [ ] **Factor toggles:**
  - The 8 groups load the matching version from `scores.json` and show the held-out gain for each.
  - Simple and expert modes.
  - Experimental groups are marked.
- [ ] **What's driving it:** a stacked bar by factor group.
- [ ] **Staffing view:** extra beds → RN shifts per unit → book-now vs react-late cost, with editable assumptions.
- [ ] **Population health view:** both B triggers, the ranked areas with reasons, CSV export, and outreach areas highlighted on the map.
- [ ] **Executive view:** a one-screen summary of surge, dollars and preventable admissions.
- [ ] **Season replay:** a slider over 2025–26 that drives the map columns and the forecast vs actual chart.
- [ ] **3D map:**
  - column height = forecast load, color = surge level
  - the claimed hospital's area raised, built from its counties (`hsa_nci_id`)
  - zoomed in: Census tracts colored by the risk multiplier
  - risk multiplier hexagons and wastewater site dots
- [ ] **Methods page:** every source with its ID, dates and refresh rate; the model, baselines and results; assumptions; caveats (the 2024 gap, area ≠ hospital, correlation ≠ causation).
- [ ] Observed, estimated and assumed labels on every number.
- [ ] **Polish Utah and California:** check their areas, hospitals, outreach lists and replay by hand. They're the demo states.

---

### Phase 4 status (2026-12-03)
**Done**, checked in the browser:
- **Methods page** (top bar): what we forecast, how we tested it, accuracy vs baselines by state, season and horizon, each group's gain, how local numbers are made, staffing sources, limits, and every source with its link (`sources.json`).
- **Season replay:** the Week slider steps through the held-out seasons. The panel shows what we forecast for that week vs what happened; map columns show every state's forecast; the track record marks the week.
- **Map:** the claimed hospital's area is outlined from county shapes (`pipeline/shapes.py`, Census 1:20m), and a "Community risk" layer shades counties by risk score. County level, not tract level: simpler, and it matches the outreach list.
- **Smoke demo:** past bad-air days, observed EPA AQI, labeled as historical examples:
  - Utah, 2023-02-03: Wasatch Front inversion, 6 counties
  - California, 2023-09-20: Northern California and Bay Area smoke, 14 counties
- **Fixed:** opening a shared link left the basemap blank. The hospital is now restored after the basemap loads, keeping the link's hospital until then.
- **Found and flagged:** 274 of 945 areas, including all of California, have no area-level ER data from the CDC, so they use the state forecast. The app says so on the hospital card and the methods page.
- **Not done (low value or P1):**
  - simple/expert toggle modes (signals are already listed under each group)
  - wastewater site dots (the CDC file has no site coordinates)
  - tract-level risk

## Phase 5 – Thursday 8pm checkpoint, then P1
- [ ] **Checkpoint:** can someone claim a Utah hospital and see a real forecast, toggles with measured gain, drivers, staffing dollars, the outreach list, the replay and the methods page?
  - **If not:** cut instead of adding. Use 10 model versions instead of 128, a 2D map before 3D, and the state forecast only if hospital-level is broken.
- [ ] **P1, only after the checkpoint passes,** in this order:
  1. Weather, smoke and radar layers (RainViewer radar, NWS alerts, NOAA smoke plumes, air-quality haze).
  2. Scenarios: a snowstorm next week, a flu season like 2022–23, vaccinate 10% more seniors here.
  3. AI Monday briefing: numbers from the model, prose from AI. Pre-generate it for the demo weeks so no key ships in a public repo.

---

### Phase 5 status (2026-12-03)
- **Checkpoint passed.** Every P0 feature works end to end. A production build served from a Pages-style subfolder (`/med-data-hackathon/`) loads all data, and shared links restore. Added a 3-second fallback so a slow or blocked basemap can't stop a shared link from restoring.
- **P1 map layers:**
  - Radar (RainViewer) and NWS warnings (painted by county from each alert's county codes) load live in the browser.
  - NOAA smoke plumes (latest and both demo days) and AirNow air quality are precomputed (`pipeline/layers.py`).
  - Opening a past smoke example turns on that day's smoke plumes.
- **P1 scenarios** (`pipeline/scenarios.py`):
  - "Plan for the high end": 90th percentile for admissions and bed occupancy (staffing view).
  - "Snowstorm next week": default model rerun with heavy snow and cold. Small effect, as the backtest suggests.
  - "Vaccinate 10% more seniors": arithmetic with an assumed 40% vaccine effectiveness.
- **Dropped scenario:** "flu season like 2022–23" was dropped after testing. Rerunning the model with stronger virus signals (or 2022's) gave *lower* forecasts: the tree model reads levels beyond what it has seen as a peak about to turn. Not believable, so not shipped.
- **P1 briefing:** the executive view has a "Monday briefing" with a copy button. It's written from the numbers by a fixed template rather than an AI model, so no key ships in the public repo and it can't invent figures.

### Simpler first experience (2026-12-03, after Boston's review)
- **Start screen:** pick your role (three cards, each with the question it answers) and your hospital (search, or two example buttons). "Explore the national map" skips it.
- **Map scoped to your hospital:** after you pick, it shows only the hospitals in your area, outlined. "My state" and "All US" widen it.
- **Headline answer for your role** at the top of the panel:
  - staffing: patients in beds, shifts and dollars
  - outreach: trend and which counties to start in
  - executive: trend, beds and preventable admissions in reach
- **Calmer layout:** the data-sources panel is collapsed into a slim tab, "Change hospital" sits in the top bar, and the top bar wraps on narrower screens.

## Phase 5b – Intermountain admin dashboard (from the 2026-12-03 team meeting)
Source: Circleback "ER surge dashboard planning" (2026-12-03, filed in bluevista-brain). The team decided to make the main view a hospital-admin dashboard for a simulated Intermountain Health network. The decisions were:
- surge forecast
- nurse scheduling with drag-and-drop shift filling
- outreach to flagged high-risk patients, simulated SMS/email, on fake data
- the map set aside

### What carries over unchanged
- **The real forecast and fair backtest** (16–51% better than baselines): the meeting assumed judges won't back-test, but the brief asks for a baseline comparison, so this stays the engine behind every number. It's our strongest evidence, and it's already done.
- **Factor switches with measured gain, drivers, track record, scenarios, methods page.** These move into a "Data and accuracy" tab.
- **Area and hospital estimates, staffing math (sourced rates), outreach triggers (virus surge, bad air with past examples).**
- **The start screen and the role headline**, which become the login and the overview.

### Decisions to confirm (open)
1. **Keep the real forecast and backtest underneath** (recommended), using synthetic data only for what a hospital would supply from its own systems: patients and the nurse roster. Every synthetic item is labeled "simulated", as the brief requires.
2. **Hospitals:** the meeting named Provo, Las Vegas and Boise, but the CMS list has no Intermountain acute hospital in Las Vegas, and "Intermountain Hospital" in Boise is a different organization. Recommended five real Intermountain hospitals in different climates:
   - Intermountain Medical Center, Murray, UT: Wasatch inversion and flu
   - Utah Valley Hospital, Provo, UT
   - St. George Regional Hospital, UT: desert heat
   - Lutheran Hospital, Wheat Ridge, CO: Denver
   - St. Vincent Regional Hospital, Billings, MT: cold and snow
3. **The map:** keep it as a secondary "Region map" tab (recommended) rather than delete it.

### Build steps (target: done by about 2am, polish Friday 8–10am)
1. **Synthetic data** (`pipeline/synthetic.py`, seeded so it's repeatable), written to `app/public/data/network.json`.
   - **Patients:** 150 per hospital.
     - age and sex
     - zip codes from the hospital's area
     - conditions (asthma, COPD, diabetes, heart disease) drawn from the area's real PLACES rates, adjusted for age
     - last visit date and preferred contact
     - made-up names
   - **Nurse roster:** ER, ICU and medical-surgical units, sized by the hospital's real bed count; a 14-day schedule of 12-hour day and night shifts.
   - **Float and travel pool:** 10–15 nurses with hourly rates.
2. **Staffing need:** daily nurses needed per unit = base staffing + the hospital's forecast extra beds ÷ patients per RN. ER need comes from the respiratory ER visit estimate. Gap = need − scheduled, shown as "3 additional ER nurses needed, Tue night".
3. **Demo login:** choose "Intermountain network admin" or one hospital's admin. No password; labeled demo.
4. **Network overview** (network admin): one card per hospital with status, extra beds, open shift gaps and outreach due. Click a card to open that hospital.
5. **Hospital dashboard tabs:**
   - **Overview:** headline, 3–4 numbers, the forecast chart with range, what's driving it.
   - **Staffing:** a week grid (units × days), with gaps in red and filled shifts in green. The nurse pool sits in a sidebar; drag a nurse into a gap to fill it, and the cost updates (book now vs late).
   - **Patients and outreach:** high-risk patients flagged by trigger (virus surge: 65+ or under 5 with chronic conditions; bad air: asthma or COPD), with filters and a short, non-invasive message preview. "Send SMS/email" is simulated: it logs and shows "sent", with no real messages and no keys.
   - **Data and accuracy:** the factor switches, accuracy, track record, scenarios and methods.
   - **Region map:** the existing scoped map.
6. **Update** the memo, README, PRD PDF and Loom script for the dashboard story; re-run the PDFs.
7. **Phase 6 as planned:** freeze, merge to `main`, repo public, Pages, submit by 11:30.

### Phase 5b status (2026-12-03, evening)
**Built**, with the recommended choices. Tested in the browser.
- **`pipeline/synthetic.py` → `network.json`:** five real Intermountain hospitals (Murray, Provo, St. George, Wheat Ridge CO, Billings MT) with real beds, ER volume, area forecast and area health rates.
  - **Patients:** 150 synthetic patients each, with conditions drawn from the area's PLACES rates, adjusted for age.
  - **Rosters:** ER, ICU and Med-Surg nurses on a 14-day day/night schedule with a realistic buffer, plus a 12-nurse float and travel pool.
  - **Need per shift:** base staffing + forecast extra beds ÷ Title 22 ratios. The ER is scaled by the hospital's real respiratory share of ER visits, about 5%.
- **App flow:**
  - Demo login: network admin, one of 5 hospital admins, or "explore any of 5,435 US hospitals."
  - Network overview: cards, worst first.
  - Hospital dashboard with tabs:
    - **Overview:** answer, numbers, to-do list, drivers, track record.
    - **Staffing:** week grid, red gaps, drag-and-drop or click-to-book from the pool, auto-fill, booked vs last-minute cost.
    - **Patients and outreach:** flu/RSV, bad-air (simulate) and follow-up triggers; patient table; message preview; simulated send.
    - **Forecast and data:** the full explorer, embedded on that hospital.
- **Demo changes are saved in the browser** (localStorage) and can be cleared with "Reset demo." Every simulated element is labeled.
- **First open shifts this week (simulated roster vs real forecast):** Intermountain Medical Center 40, Utah Valley about 37 over 14 days, Billings 3. Billings is the quiet one.

### Risks
- **Time** (due noon Friday). Order of cuts if late: drag-and-drop becomes click-to-assign; network overview becomes a hospital dropdown; message previews become a list.
- **Synthetic data looking real:** a banner on every simulated table, plus a methods note on how it's generated.

## Phase 6 – Ship (Friday morning)
- [ ] **9:00** Freeze the numbers: final pipeline run, commit the exported JSON.
- [ ] **9:00–10:00**
  - Merge `boston` into `main` (resolve anything from Ben's work first).
  - Make the repo public (decided 2026-12-03); switch on GitHub Pages; check the live site from a logged-out browser.
- [ ] **Memo** (`docs/MEMO.md`, plus whatever format the submission asks for):
  - what we made
  - who it's for
  - the data, with IDs and dates
  - scope
  - model vs baselines, with the numbers
  - assumptions and limits
- [ ] **README:** what it is, the live link, how to run the pipeline and the app, and the data sources.
- [ ] **Loom: two minutes** (decided 2026-12-03), following the demo script in the PRD.
- [ ] **By 11:30:** the team leader submits the memo, repo link and Loom. Don't wait until noon.

---

## Phase 7 – Saturday demo prep
- [ ] Rehearse the live demo twice, timed.
- [ ] Have a backup: the Loom and screenshots, in case the Wi-Fi or the site fails.
- [ ] Prepare answers for likely judge questions:
  - Why is it regional, not my hospital?
  - How do you handle the 2024 gap?
  - What does wastewater add, in numbers?
  - Is this causal?
  - Who pays for it?
  - How would a hospital use its own data?
- [ ] Show the toggle lift live; it's the clearest proof of "creativity with data".

---

## Phase 8 – After the hackathon (roadmap slide only)
- A hospital uploads its own census to calibrate the forecast.
- Neighbors view for transfers and shared staffing.
- Real weekly and daily alerts by email or Slack.
- Verified hospital login.
- Norovirus once a free feed exists.
- A weekly GitHub Action that reruns the pipeline automatically.
