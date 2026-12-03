# Surge Watch: a 1–3 week hospital surge forecast from free public data

**Team:** BlueVista · **Daentra Healthcare Hackathon** · December 2026

**Live site:** https://bluevista-ai.github.io/med-data-hackathon/ · **Repo:** https://github.com/bluevista-ai/med-data-hackathon · **Loom:** _link to add_

## What we made
Surge Watch is a free early-warning tool for any of the 5,435 US hospitals in CMS's list. A hospital claims itself on a 3D map and sees four things:

- **The forecast:** respiratory admissions and bed occupancy 1–3 weeks ahead, with a likely range.
- **What it costs:** the extra nurse shifts it needs, and the cost of booking them now versus covering them late with overtime and agency staff.
- **Who to reach:** which nearby counties and zip codes to focus outreach on to prevent avoidable admissions among adults 65+ and young children.
- **Why:** what's driving the forecast, and how each data source affects its accuracy.

It answers Track 1, problem 2 ("Anticipate changes in demand for care"), with problem 1 ("communities whose needs may be overlooked") as its outreach layer.

**Who uses it:**

- **The staffing and capacity lead** (primary). Schedules are set 4–6 weeks out, and a surge caught late is covered at premium rates.
- **The population health team:** where to focus outreach this week.
- **Executives:** a one-screen summary and a copyable Monday briefing.

## The "unexpected data" and what it adds
Public signals see surges before hospitals fill. Our model combines eight groups of free data (sources below) and **measures what each one adds** on held-out seasons. Users can switch any group off and see a separately trained model's forecast and accuracy (128 versions).

- **Wastewater + ER visits** is the clear win: 6.5% lower error nationally when included.
- **Weather** helps a little (+1.6%).
- **Air quality, unemployment claims and community risk** are within ±1% (noise).
- **Flu vaccination and nursing home staffing** made forecasts slightly worse, so they are off by default and marked experimental. We show this rather than hide it.

## Results: model vs simple baselines
**Test:** two flu seasons the model never trained on (2024–25 and 2025–26). We stepped through them week by week, retraining monthly, and every signal was delayed by its real publication lag, so each forecast used only what had been published by then.

**Baselines:** "carry forward" (the latest value) and "same week last year". The table compares against the better of the two.

**Respiratory admissions per 100k: mean absolute error, model vs better baseline (lower is better)**

| | 2024–25, 1 / 2 / 3 weeks ahead | 2025–26, 1 / 2 / 3 weeks ahead |
|---|---|---|
| All states | 2.58 vs 3.70 · 3.38 vs 4.85 · 4.05 vs 4.85 (**16–30% better**) | 1.37 vs 2.22 · 1.73 vs 2.97 · 2.07 vs 3.55 (**38–42% better**) |
| Utah | 1.56 vs 2.41 · 2.10 vs 3.24 · 2.63 vs 3.84 (**32–35%**) | 0.82 vs 1.17 · 1.04 vs 1.48 · 1.16 vs 1.72 (**30–33%**) |
| California | 1.29 vs 2.05 · 1.72 vs 2.48 · 2.01 vs 2.48 (**19–37%**) | 0.47 vs 0.94 · 0.65 vs 1.30 · 0.98 vs 1.68 (**42–51%**) |

**Bed and ICU occupancy** are harder to forecast, because they move slowly:

- **Nationally:** 15–27% better at 1–2 weeks; 2–18% at 3 weeks.
- **Utah and California:** mostly smaller gains.
- **California bed occupancy at 3 weeks:** worse than "same week last year" (−18% in 2024–25, +1% in 2025–26).

Full tables: `reports/model_scores.md`.

## Data (all free, no keys)
| Group | Source (dataset ID) |
|---|---|
| Target | CDC NHSN Weekly Hospital Respiratory Data (`ua7e-t2fy`, `mpgq-jmmr`), 51 states, weekly |
| Viruses | CDC NWSS wastewater (`atcp-73re`, ~1,770 sites), measles wastewater (`akvg-8vrb`), NSSP ER visits (`rdmq-nq56`, ~950 areas) |
| Weather | Open-Meteo historical archive, 61 population-weighted points |
| Air | EPA AQS daily county AQI; AirNow next-day AQI forecasts |
| Protection | CDC flu vaccination coverage (`vh55-3he6`) |
| Discharge pressure | CMS Payroll-Based Journal daily nursing home staffing (16 quarters) |
| Economy | US Department of Labor weekly unemployment claims (ar539) |
| Community risk | CDC PLACES county estimates (`swc5-untb`); CDC/ATSDR SVI 2022 |
| Hospitals and maps | CMS Hospital General Information (`xubh-q36u`), 2024 cost reports, ER volume (`yv7e-xc69`); Census geocoder, gazetteer, county shapes, zip-county file; NOAA HMS smoke plumes; RainViewer radar; NWS alerts |

**Data rules:**

- **Training window:** October 2022 onward, when ER and wastewater data begin. 2020–22 is left out as a COVID anomaly.
- **Reporting gap:** hospital reporting was voluntary May–Oct 2024, so we model rates and leave those weeks out.
- **Nursing home data** is used only after each quarter's real release date.

## Model

- **Model type:** gradient-boosted trees (LightGBM), one national model per target and horizon. Trees are shallow and heavily regularized, because about 100 signals meet only 2–3 seasons. It predicts the change from the newest published week.
- **Range:** quantile models give a 10th–90th percentile range.
- **"What's driving it":** SHAP contributions summed by data group.
- **Local numbers (labeled estimated):**
    - **Area forecast:** the state forecast scaled by the area's ER respiratory share.
    - **Hospital numbers:** the area forecast scaled by the hospital's share of area beds.
    - **Outreach ranking:** expected 65+ and under-5 admissions by county × a community risk score (chronic disease, age, poverty, uninsured, no car).

## Assumptions (labeled "assumed" in the app, editable)

- **Nurse-to-patient ratios:** California Title 22 minimums.
- **Pay:** staff RN $45.00/hour (BLS 2024 median); overtime 1.5×; agency $90.54/hour (SIA/NATHO 2025 bill rate). Late coverage is assumed to be half overtime, half agency.
- **Vaccine scenario:** 40% vaccine effectiveness. Under-5 population is approximated as 5/18 of under-18.

## Scope and limits

- **Area and hospital numbers are estimates** scaled from state forecasts. No public area-level admissions data exists to check them. About 29% of areas, including all of California, have no CDC area-level ER data and use the state forecast.
- **A forecast, not causal proof:** we don't claim that outreach prevents admissions.
- **No patient data:** the outreach list names places and groups, never people. Hospitals reach their own patients through their own records, or run no-name outreach (clinics, mailers, community partners).
- **Weather:** the model uses past weather only, because archived weather *forecasts* don't cover enough time for a fair 1–3 week test. Forecast weather drives alerts and the snowstorm scenario, which has a small effect.
- **Smoke and bad-air trigger:** uses AirNow's next-day forecast. It is not yet validated against outcomes; the demo shows two past days (Utah inversion 2023-02-03, California smoke 2023-09-20) using observed AQI.
- **Data gaps in the live forecast:** EPA air history ends June 2026, and the weather archive lags about 5 days.
- **Next steps:** let a hospital upload its own census to calibrate; live AirNow input; real alerts; norovirus once a free feed exists.
