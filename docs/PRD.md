# Surge Watch – Product Requirements (PRD)

> Last updated 2026-12-03 (end of Phase 3). Working copy: `docs/PRD.md` on the `boston` branch of [bluevista-ai/med-data-hackathon](https://github.com/bluevista-ai/med-data-hackathon/tree/boston).

**In one line:** a national hospital command center. It forecasts hospital demand 1–3 weeks ahead (option A) and flags preventable respiratory surges and who to reach first (option B). It uses only free public data, is shown on a 3D map of every US hospital, and Utah and California are the polished demo states. See [PLAN.md](PLAN.md) for the build phases and [DATA_SOURCES.md](DATA_SOURCES.md) for every dataset.

Drafted by Boston and Claude, 2026-12-03. Option A is a 1–3 week hospital demand and staffing early warning; option B is a preventable-surge outreach alert. "Surge Watch" is a placeholder name.

## Status and results (2026-12-03)
Phases 0–3 of [PLAN.md](PLAN.md) are built on the `boston` branch; Phase 4 (app polish) is next.
- **Forecast accuracy (respiratory admissions per 100k):** on two held-out flu seasons, using only data published by each forecast date, the error is lower than the better simple baseline by:
  - 2024–25: 16–30% nationally, 32–35% in Utah, 19–37% in California
  - 2025–26: 38–42% nationally, 30–33% in Utah, 42–51% in California
- **Bed and ICU occupancy:** mostly better at 1–2 weeks; mixed at 3 weeks. Full tables are in `reports/model_scores.md`.
- **Which data helps:** viruses (wastewater + ER) is the clear win (6.5% lower error nationally); weather helps a little. Air, economy and community are within ±1% (noise). Vaccination and nursing home staffing didn't help, so they're **experimental**: off by default, still switchable.
- **In the app today:**
  - claim any of 5,435 hospitals, with a shareable link
  - a 3D map with hospital columns
  - 128 real toggle versions showing each group's measured gain
  - forecast with likely range
  - what's driving it
  - track record against past seasons
  - staffing shifts and dollars
  - an outreach list with CSV
  - an executive summary
- **Smoke and bad-air trigger:** built on AirNow's next-day forecast, but nothing fires today (national max forecast AQI 90). Not yet validated: experimental.

## Problem
- Hospitals post staff schedules 4–6 weeks ahead, but most learn about a surge only when the ER fills. They then pay overtime and agency rates, board patients in the ER and cancel surgeries. In quiet weeks the opposite happens and staff sit idle.
- Many surge admissions are preventable: flu and RSV in seniors and young children, and chronic-disease flare-ups during cold, heat or bad air. Outreach is usually generic and set by the calendar, not aimed at the next surge.
- Public data already shows surges coming 1–3 weeks early: wastewater, ER trends, weather forecasts and nursing home pressure. No hospital-facing tool combines these signals for a specific hospital.

## Users
| Role | Question | What they get |
|---|---|---|
| **Staffing and capacity lead** (primary) | How many beds and nurses do I need in 1–3 weeks? | Bed forecast by unit with a range; extra RN shifts; cost of booking now vs late |
| **Population health manager** (secondary) | Which areas and groups should we focus on this week to prevent admissions? | Preventable surge alert; outreach areas and age groups with reasons; CSV export |
| **Executive** (summary) | What will this cost or save us? | One-screen summary: expected surge, dollars at stake, preventable admissions in reach |

**Buyer:** hospitals and systems paid to keep people out of the hospital (ACOs, Medicare Advantage risk contracts, global budgets), or any hospital that's full and short-staffed. Caveat: a hospital paid per admission may not want fewer admissions. The staffing savings appeal to every hospital; the prevention story appeals to the right buyers.

## Goals and success measures
**Judging fit:** creativity with data, original modeling against a baseline, and useful results (the three judging criteria in the participant brief).

| Goal | Measure | Target |
|---|---|---|
| Forecast beats simple baselines | Error on held-out seasons vs "same week last year" and "this week carries forward" | Lower error at 1, 2 and 3 weeks ahead; report the % improvement |
| Each data group earns its place | Accuracy lift per toggle group on held-out weeks | Shown on screen; groups with no lift are marked "experimental" |
| Personal to a hospital | Time from landing to a hospital-specific view | Under 30 seconds |
| Ends in an action | Each role view ends with a number to act on | Shifts and dollars; outreach list |
| Honest | Every number labeled observed, estimated or assumed | 100% of screens; required by the brief |

## Scope
**In:**
- National data and model, using every state and about 950 Health Service Areas (HSAs).
- Polished demo states: **Utah, the whole state**, and **California** (decided 2026-12-03; California for wildfire smoke, and Justin is in San Francisco). The model trains on every state; other states show real but less polished forecasts. It has snow, winter inversions, wildfire smoke, a strong respiratory season and San Juan County's tribal-access story.
- All 5,435 CMS hospitals can be claimed.
- Weekly forecasts with a daily weather and air layer.

**Out (for this hackathon):**
- Real login, hospital verification, uploading a hospital's own census, patient-level data, live production alerts.
- Factors dropped 2026-12-02: norovirus, pollen, overdose ER, injuries, disasters, power outages.

## Features
P0 = must ship Friday. P1 = ship if P0 is solid by Thursday evening. P2 = mention as roadmap.

### P0
1. **Claim your hospital.** A searchable picker over the CMS Hospital General Information list. Picking a hospital builds its profile:
   - its HSA and county
   - beds from the cost report (payer mix: not built yet)
   - ER volume band
   - the area's risk multiplier
   - nearby hospitals (not built yet; P2 neighbors view)

   It has no login. A role picker (staffing, population health, executive) sets the home view.
2. **Demand forecast (A).** The area's bed occupancy and respiratory admissions 1, 2 and 3 weeks ahead, each with a range (10th–90th percentile). It shows this time last year and the baseline for comparison. A hospital's own number is the area forecast scaled by its share of beds, and the screen says so.
3. **Factor toggles with measured lift.** The 8 groups:
   - season and calendar
   - viruses
   - weather
   - air
   - protection (vaccination)
   - discharge pressure
   - economy
   - community risk multiplier

   Switching a group loads the pre-trained model for that combination of groups (128 versions). It shows the new forecast and its held-out accuracy. Simple mode shows the groups; expert mode lists each signal.
4. **What's driving it.** A stacked bar showing how much each factor group adds to this week's forecast.
5. **Preventable surge alert (B).** Two triggers share one outreach list with the reasons shown and a CSV export.
   - **Virus trigger (weekly):** expected respiratory admissions for seniors 65+ and children under 5 over the next 1–3 weeks. The wastewater lead and the vaccination gap explain it. Areas are ranked by risk multiplier × expected surge.
   - **Smoke and bad-air trigger (daily; added 2026-12-03):**
     - **Fires when:** the smoke or air-quality forecast reaches an unhealthy level. This covers wildfire smoke and Utah's winter inversions.
     - **Who to reach:** areas with high asthma and COPD rates (PLACES), weighted by age and the risk multiplier.
     - **Actions:** N95 masks, air purifiers, inhaler refills, stay-indoors advice, 1–2 days ahead.
     - **How it's tested:** at state level, against the CDC's daily acute respiratory illness ER share and total bed occupancy, plus past smoke events. If it shows no measurable effect, it's labeled experimental.

   **How outreach works (no personal data):** the outreach list names **places and groups, never people**. Each row has an area, its counties and zip codes, an age group, the reasons (e.g. high COPD rate, low flu vaccination, long drive to care), the trigger and a priority rank. We never hold names, contact details or health records; everything is public, aggregate data. The hospital supplies the people:
   - **Its own patients:** the population health team runs the suggested search in its own records system (e.g. "our patients 65+ with COPD in 84511 or 84512") under its own privacy rules. This is the main path. The tool tells them which search to run this week and why.
   - **No-name outreach:** pop-up vaccine clinics, mailers to every address in the listed zip codes, senior centers, churches, tribal clinics (e.g. Indian Health Service in San Juan County), pharmacies, local radio and zip-targeted ads, and for smoke, mask and air purifier handouts through community partners.
   - **Partners:** health plans, accountable care organizations and county health departments can act on the same list.

   This is also a selling point: no patient data means no privacy exposure, no cost to set up, and it works for any hospital on day one.
6. **Staffing and dollars.** Turns extra beds into RN shifts per unit and compares the cost of booking now vs reacting late. Every rate and ratio is an editable assumption, labeled as such.
7. **Season replay and track record.** A slider replays a held-out season week by week, comparing what we forecast 2 weeks ahead with what actually happened, alongside the baselines.
8. **3D map.** Shows:
   - Hospitals as columns: height = forecast load, color = surge level.
   - The claimed hospital's service area, raised.
   - Risk multiplier hexagons.
   - Wastewater sites as dots.

   It has a 2D toggle and syncs with the time slider.
9. **Methods page.** Every source with its dataset ID, dates and refresh rate. Model description, baseline results, assumptions and caveats, including the 2024 reporting gap.

### P1
10. **Weather, smoke and alert layers** on the map: RainViewer radar, NWS warnings, NOAA smoke plumes, and AQI haze.
11. **Scenario mode:**
    - a snowstorm next week
    - a flu season like 2022–23
    - vaccinate 10% more seniors in these areas
12. **AI Monday briefing.** One click writes a plain-English summary for the executive. All numbers come from the model; the AI writes only the prose.

### P2 (roadmap slide only)
- A hospital uploads its own census to calibrate the forecast.
- Neighbors view for transfers and shared staffing.
- Real alerts by email or Slack.
- Verified hospital login.
- Norovirus once a free feed exists.

## Data
All free, no keys; full details and dataset IDs are in [DATA_SOURCES.md](DATA_SOURCES.md).

| Group | Sources | Grain | Use |
|---|---|---|---|
| Target | NHSN hospital data (`ua7e-t2fy`, `mpgq-jmmr`): occupancy %, admissions per reporting hospital, age bands | State, weekly | What we forecast |
| Local target | NSSP ER % (`rdmq-nq56`) | HSA, weekly | Local forecast and share |
| Season and calendar | Week of year, holidays | Weekly | Baseline pattern |
| Viruses | Wastewater COVID, flu, RSV (`atcp-73re`), measles (`akvg-8vrb`), ER trend | Site → HSA, weekly | Lead signal |
| Weather | Open-Meteo past weather at 61 population-weighted points; NWS gridpoints for live forecasts (alerts, scenarios) | Point, daily | Snow, ice, cold, heat |
| Air | EPA AQS daily county AQI (history); AirNow next-day AQI forecast (no key); NOAA smoke plumes (map layer, P1) | County / point, daily | Air quality, smoke, B's smoke trigger |
| Protection | Flu vaccination (`vh55-3he6`) | State × age, monthly | Size of the surge, B's outreach |
| Discharge pressure | CMS daily nursing home staffing and census (each quarter used only after its release date) | Nursing home → state, quarterly | Bed blocking |
| Economy | DOL weekly claims | State, weekly | Economic stress |
| Risk multiplier | PLACES (COPD, asthma, diabetes, heart disease, obesity), SVI 2022 (65+, poverty, uninsured, no car) | County | Outreach targeting |
| Hospitals and zones | CMS Hospital General Info, cost reports, EDV; CDC county-group Health Service Areas (`hsa_nci_id`); Census tracts and county shapes | Hospital / county / tract | Claim, share, map |

**Data rules:**
- Model on percentages and per-hospital rates, never raw counts, and flag May–Oct 2024, when reporting was voluntary.
- Every signal is delayed by its publication lag, so the backtest only uses what had been published.
- No keys are needed. If a later source needs one, it goes in an environment variable, never in the repo.

## Model
- **Targets:**
  - State weekly inpatient bed occupancy % and ICU %.
  - Respiratory admissions per 100k by age band.
  - Horizons of 1, 2 and 3 weeks.
  - HSA-level ER % for local detail.
- **Baselines:** "same week last year" and "this week carries forward". The memo leads with how much we beat these.
- **Model:** gradient-boosted trees (LightGBM), shallow and heavily regularized, one per target and horizon, predicting the change from the newest published week. Quantile models give the 10th–90th percentile range. Per-feature contributions (SHAP) are summed by group for "what's driving it".
- **Default model:** season, viruses, weather, air, economy and community. Vaccination and nursing home staffing are left out because they didn't lower the held-out error; they remain toggles marked experimental.
- **Toggles:** one model per combination of the groups, 128 in all (season and calendar always on), each with its held-out score saved. Toggle versions predict one target (respiratory admissions per 100k) with the best-guess forecast only; the range and other targets come from the full model. The full run takes about 11 minutes on a laptop.
- **Training window:** from Oct 2022, when ER and wastewater data begin. 2020–22 is dropped as a COVID anomaly.
- **Validation:** rolling-origin backtest with each signal delayed by its publication lag, retrained monthly. Test seasons: 2024–25 (main) and 2025–26 (second test and replay).
- **Weather uses past weather only.** Open-Meteo's archive of past forecasts covers only 7 days ahead and only from 2024, too short for a fair test at 1–3 weeks. Forecast weather is used for the daily alerts and scenarios instead.
- **Local downscaling:**
  - **To an area:** state forecast × the area's ER respiratory share relative to its state (clipped 0.5–2). The risk multiplier is used for outreach ranking, not to scale the forecast.
  - **To a hospital:** the area forecast × the hospital's share of the area's beds, with the ER volume band used to turn ER % into rough visits.

  These are labeled estimates.
- **B scoring:** these scores rank areas; they don't promise savings.
  - **Virus trigger:** expected 65+ and under-5 respiratory admissions over 3 weeks (state age-group rates × county population) × risk multiplier × the state's vaccination gap. Under-5 population is approximated as 5/18 of under-18.
  - **Smoke trigger:** forecast AQI above 100 × asthma and COPD burden × risk multiplier.
- **Staffing math (assumed, editable):** extra occupied beds ÷ patients per RN (California Title 22 ratios) → RN shifts. Book-now cost at staff rates ($45/hour, BLS 2024 median) vs react-late cost at half overtime ($67.50) and half agency ($90.54/hour, SIA/NATHO 2025 bill rate).

## Architecture
- **Repo:** [bluevista-ai/med-data-hackathon](https://github.com/bluevista-ai/med-data-hackathon).
  - `pipeline/` (Python: fetch, clean, features, train, export)
  - `app/` (front end)
  - `docs/` (memo, methods)
- **Pipeline:** Python scripts that download the sources and write the outputs below. A GitHub Action could rerun it weekly (P2).
  - Parquet for the model
  - Small JSON or GeoJSON files for the app: forecasts by area and horizon, model scores per combination, hospital profiles, map layers
- **App:** static site (Vite + React) with deck.gl 9 and a MapLibre basemap, hosted on GitHub Pages. No back end; everything is precomputed. Live map layers (radar, NWS alerts) are fetched directly from the browser.
- **AI briefing (P1):** a templated prompt over the model's numbers. If it can't run without an exposed key, ship pre-generated briefings for the demo weeks.
- **Prelint:** connected to the repo; run it on PRs to qualify for the credits prize.

## Build plan to Friday noon
| When | Pipeline / model | App | Story |
|---|---|---|---|
| Thu (done) | Data, baselines, all 8 groups, model and 128 versions, area and hospital forecasts, both triggers | Map, picker, toggles, drivers, track record, role views | Demo region decided |
| Thu evening | Smoke example for the demo; checks | Phase 4 polish: season replay slider, area outlines, methods page | **Checkpoint:** P0 working end to end? Start P1 only if yes |
| Fri morning (by ~10am) | Freeze numbers | Methods page, polish, deploy to Pages | Memo, Loom, make repo public |
| Fri noon | – | – | **Submit** |

The whole team owns everything (decided 2026-12-03). Nobody has a fixed area. To avoid two people doing the same task, say what you're taking in the team chat before starting it, and use small pull requests.

## Demo script
For the two-minute Loom and Saturday's live demo:
1. **Hook:** "Hospitals learn about surges when the ER fills. Public data sees them two weeks early."
2. **Claim:** open the 3D national map → claim a Utah hospital → its service area lights up.
3. **Replay:** scrub to a week in the 2025–26 season. The forecast says +X beds in two weeks. Wastewater, cold and snow drive it.
4. **Proof:** toggle wastewater off and accuracy drops by Y%. The model beats "same week last year" by Z%.
5. **Act:** the staffing view says book N shifts now and save $; the population health view lists the senior areas to focus on first, with no patient data involved; the hospital reaches its own patients there.
6. **Close:** it works for any of 5,435 hospitals, uses only free public data, and every number is labeled.

## Submission checklist
- [ ] Memo: what we made, data used (with IDs), scope, model vs baselines, assumptions and limits
- [ ] Repo made public Friday morning (decided 2026-12-03) and README with how to run
- [ ] Loom: two minutes (decided 2026-12-03)
- [ ] Live site URL on GitHub Pages
- [ ] Every screen labels observed / estimated / assumed
- [ ] Team leader submits (the team is handling registration and the submission channel)

## Risks
| Risk | Plan |
|---|---|
| Not enough time for 128 models plus 3D | Fall back to 10 models; 2D map first, 3D on top |
| The 2024 reporting gap distorts training | Use percent fields; flag those months; test with and without them |
| Snow or other groups show no lift | Mark as experimental; keep them as scenarios. Showing that honestly is a strength |
| Area ≠ my hospital | On-screen caveat; calibration with the hospital's own census is on the roadmap |
| Dollar figures look made up | Editable assumptions with cited defaults; mark them as assumed |
| Maps of vulnerable areas read as blame | Frame them as gaps in access; aggregate data only |
| Correlation, not causation | Say the model forecasts; it doesn't prove that outreach prevents admissions |

## Decisions (2026-12-03)
Boston decided:
- **Demo region:** Utah, the whole state, plus California.
- **B:** add the smoke and bad-air trigger.
- **Team:** everyone owns everything; no split by area.
- **Repo:** make it public Friday morning.
- **Loom:** two minutes, matching the participant brief.
- **Plan review, items 6–10:**
  - Hospital coordinates come from the Census geocoder, with zip centers as the fallback.
  - Past weather comes from Open-Meteo.
  - The school calendar and TSA travel are dropped.
  - Phase 1 is split into 1a and 1b.
  - Prelint is connected.
- **Plan review:**
  - Train on every state; polish Utah and California.
  - Map by county-group areas with a tract risk layer; zip codes only in the export.
  - Train from Oct 2022.
  - Test on 2024–25 and 2025–26.
  - Delay signals by their publication lag; use weather forecasts as issued.
  - Retrain monthly.
  - Toggles scored on one target, best guess only.

## Open questions
- Product name ("Surge Watch" is a placeholder).
- A past smoke or inversion day to demo the smoke trigger (nothing fires live today).
- Sanity-check the live Utah forecast against this week's data before the demo: the model expects a big early flu rise (about +80% in 2 weeks, with a wide range).
