# Data Sources (National Data Pass)

> Copied from BlueVista's team notes (bluevista-brain) on 2026-12-03. The vault copy is the working source; keep the two in sync when either changes.

Every free dataset checked on 2026-12-02, with dataset IDs, coverage, update frequency and known problems. Dataset IDs are data.cdc.gov unless noted.

Checked by Boston and Claude, 2026-12-02. Dataset IDs are data.cdc.gov unless noted. Extends the Utah test in Daentra Hackathon Data Check.

## Verdict by factor
| Factor | Verdict | Source (free) | Grain | Since | Updated |
|---|---|---|---|---|---|
| Hospital beds, ICU, admissions | ✅ | NHSN `ua7e-t2fy` / `mpgq-jmmr` | State, weekly | 2020-08 | Weekly |
| ER respiratory share | ✅ | NSSP `rdmq-nq56` (weekly), `vjzj-u7u8` (daily, state) | ~950 areas | 2022-10 | Weekly / daily |
| Wastewater: COVID, flu A, RSV | ✅ | `atcp-73re` + raw files | ~1,770 sites | 2022 | Weekly |
| Wastewater: measles | ✅ | `akvg-8vrb` | 833 sites, 50 states | 2024-04 | Weekly |
| Stomach bugs (norovirus) | ❌ for now | WastewaterSCAN shows it; no free download confirmed | – | – | – |
| Flu vaccination | ✅ | `vh55-3he6` | State by age, monthly in season (counties 2018–22 only) | 2009 | Monthly |
| RSV / COVID vaccination | ⚠ | Several CDC files, mostly national | National | varies | varies |
| Discharge bottleneck | ✅ | CMS Payroll-Based Journal daily nurse staffing | Each nursing home, daily | – | Quarterly (to 2026 Q2) |
| Nursing home beds | ✅ | CMS Nursing Home Provider Info | 14,681 homes | – | Monthly |
| Weather history | ✅ | NCEI daily summaries (no token); NOAA county daily grids | Station / county, daily | 1951 | Daily (county file lags) |
| Snow history | ✅ | NCEI station data (SNOW, SNWD) | Station, daily | decades | Daily |
| Weather and snow forecasts | ✅ | NWS API (snowfall, ice, temperature, wind chill); Open-Meteo 16-day | Point, hourly | – | Hourly |
| Air quality | ✅ | EPA AQS daily AQI by county (history); AirNow files (recent, no key) | County / monitor, daily | 1980s | Daily |
| Wildfire smoke | ✅ | NOAA HMS smoke plumes | Polygons, daily | 2005 | Daily |
| Holidays, school calendar | ✅ / ⚠ | Holiday lists (code library); no national school calendar | – | – | – |
| Travel | ✅ | TSA checkpoint volumes | National, daily | 2019 | Daily |
| Tourism | ⚠ | NPS visitor stats | Park, monthly | 1979 | Monthly |
| Pollen | ❌ | Only paid APIs | – | – | – |
| Overdose ER | ⚠ | CDC DOSE dashboard only (no dataset); overdose deaths county monthly `gb4e-yj24` | – | – | ~3.5-month lag |
| Economic stress | ✅ | DOL weekly unemployment claims by state | State, weekly | 1971 | Weekly |
| Hospital list | ✅ | CMS Hospital General Information | 5,435 hospitals | – | Quarterly |
| Hospital size, payer mix | ✅ | CMS Hospital Provider Cost Report | 6,058 hospitals | – | Annual |
| Hospital ER volume | ✅ | CMS measure EDV (low → very high) | 4,655 hospitals | 2024 | Annual |
| Service zones | ✅ | Dartmouth zip → HSA crosswalk (2019) + Census zip shapes | Zip | – | – |
| Risk multiplier | ✅ | PLACES (2,958 counties, 78,815 tracts), SVI (3,144 counties), County Health Rankings, USDA | County / tract | – | Annual |

## Forecast core
- **NHSN hospital data:** 67 jurisdictions (states, territories, national) every week from 2020-08-08 to 2026-11-21, no missing weeks. Includes beds and occupancy (inpatient, ICU, adult, pediatric), flu/COVID/RSV patients and new admissions by age band, and **percent fields** (`pctinptbedsocc`, `pcticubedsocc` and others) plus the number of hospitals reporting each field.
- **NSSP ER data:** all 50 states plus DC and the US, about 950 Health Service Areas; pathogen columns filled in 75% of rows nationally ("combined" in 35% – don't use it). Counties within an area share one value.
- **Wastewater:** COVID at 1,766 sites, flu A at 1,364, RSV at 1,274 (activity levels, weekly, from 2022). Raw concentration files for each pathogen are also available (`j9g8-acpt`, `ymmh-divb`, `45cq-cw4i`), plus H5 bird flu and mpox.

## New factors
- **Measles:** CDC wastewater, 833 sites in 50 states, from 2024-04 to 2026-11-24.
- **Norovirus:** not on CDC's data portal. WastewaterSCAN (Stanford/Emory/Verily) tracks it at about 145+ plants and shows it on its dashboard; a Stanford Digital Repository record holds a research extract. No free, current download confirmed. Treat as dropped unless someone finds a feed.
- **Flu vaccination:** state by age group (including 65+, 6 months–4 years, high-risk adults), monthly through the season, 2009–10 to 2025–26; county estimates only for 2018–2022.
- **Discharge bottleneck:**
  - CMS Payroll-Based Journal daily nurse staffing: every nursing home, every day, with **daily resident census**, RN/LPN/aide hours, and **contract (agency) hours** separately. Latest quarter 2026 Q2 (released 2026-10-28), 1.3 million rows per quarter. Signals: falling staffing or rising agency use → fewer admissions accepted → hospital patients wait.
  - CMS Nursing Home Provider Info: certified beds and average residents per day for 14,681 homes → free nursing home beds per county.
  - Lag: quarterly release, so this is a slow-moving pressure signal, not a weekly one.

## Weather snow air smoke
- **History:** NCEI daily summaries API works with no token (max/min temperature, precipitation, **snowfall, snow depth** by station). NOAA's county-average daily grids (nClimGrid on AWS) cover every county from 1951, but the AWS copy stops at February 2026, and they have temperature and precipitation only (no snow).
- **Forecasts:** National Weather Service API (free, no key) gives hourly gridded **snowfall, ice accumulation**, temperature, apparent temperature, wind chill and precipitation probability for any US point, about a week ahead. Open-Meteo gives 16 days (free for non-commercial use).
- **Air quality:** EPA daily AQI by county (zip files, 1980s onward; the 2026 file was last updated July 2026). AirNow daily files load with no key for recent days.
- **Smoke:** NOAA HMS daily smoke plume shapefiles (checked).
- **Live radar and warnings for the map:** RainViewer and NWS alerts (checked earlier).

## Calendar tourism economy
- **Holidays:** standard code libraries; **school calendars:** no national dataset, so approximate by state start dates.
- **TSA checkpoint volumes:** national daily, current to 2026-12-01. National only.
- **National Park Service visitor statistics:** monthly per park, site reachable; useful for tourist counties (Utah's parks, Yellowstone). Low priority.
- **DOL weekly unemployment claims:** every state, weekly, current to 2026-11-21.
- **Pollen:** no free US source (Google forecast-only, Ambee and The Weather Company paid). Drop.
- **Overdose ER:** no downloadable dataset; only the DOSE dashboard. Overdose deaths by county (monthly, provisional) exist. Drop as a forecast input.

## Hospital profiles and map
- **Hospital General Information:** 5,435 hospitals with CMS ID, address, county, type, ownership, ER yes/no, star rating (updated 2026-10-26). The "claim your hospital" list.
- **Hospital Provider Cost Report:** 6,058 hospitals; beds, bed days available, discharges by payer (Medicare, Medicaid), Medicaid revenue, uncompensated care. Joins to the hospital list by CMS ID. Sizes each hospital's share of its area and shows its payer mix.
- **ER volume:** CMS measure EDV gives each hospital's 2024 ER volume band (low, medium, high, very high) for 4,655 hospitals; use it to turn ER percentages into rough visit counts.
- **Service zones:** Dartmouth Atlas zip → Hospital Service Area crosswalk (2019) plus Census zip shapes to draw each zone.

## Risk multiplier
- PLACES 2025 release: 2,958 counties and 78,815 tracts (not every county appears).
- SVI 2022: all 3,144 counties.
- County Health Rankings 2025: preventable hospital stays for 3,121 counties.
- USDA Food Access Research Atlas (tracts, 2019).

## Problems found
1. **2024 reporting gap.** Hospitals reporting to NHSN fell from about 5,400 to about 2,000 between May and October 2024, when reporting was voluntary, so raw national counts drop by more than half (inpatient beds occupied ~520,000 → ~200,000). **Fix:** model the percent fields (occupancy rate, admissions per hospital reporting), or scale counts by hospitals reporting, and flag those months.
2. **Norovirus:** no free feed confirmed. Measles is available instead.
3. **ER data is percent, not counts;** convert with the EDV volume band (labeled assumption).
4. **Time lags:** nursing home staffing (quarterly), EPA AQS (months), county weather grids (AWS copy to Feb 2026). Use them for training; use the live sources (NWS, AirNow, NCEI stations) for the current week.
5. **Pollen and overdose ER:** no usable free data. Drop.
6. **Snow:** history and forecasts are excellent; the outcome to check it against is only total occupancy and ER trends (no injury data, by decision). Test it; if no measurable effect, keep it as an experimental scenario toggle.

## Recommended toggle set
Based on what has data:
- **Season and calendar:** seasonal baseline, holidays, school start (state approximations), travel (TSA).
- **Respiratory and other viruses:** wastewater COVID / flu / RSV, measles, ER trend.
- **Weather:** snow and ice, cold, heat (forecast + history).
- **Air:** AQI, wildfire smoke.
- **Protection:** flu vaccination by age.
- **Discharge pressure:** nursing home staffing, agency use and free beds.
- **Economy:** unemployment claims.
- **Community risk multiplier:** age, chronic disease, poverty / uninsured / no car, access.

That's 8 groups, up from 6, so the pre-trained "every combination" approach becomes 256 versions. Still fine to precompute, or collapse the low-value groups after testing.

## Decisions (2026-12-02)
Boston approved the 8 toggle groups and the following:
- **Dropped:** norovirus, pollen and overdose ER. No free feed for any of them; no further searching.
- **Nursing home staffing stays in** even though it's released quarterly. It works as a slow pressure signal.
- **Cadence:** the forecast refreshes weekly when NHSN posts, and looks 1–3 weeks ahead. Weather, air and smoke refresh daily for the alert layer.

## How the groups map to A and B
- **A (staffing early warning):** forecasts total bed occupancy, ICU and ER load 1–3 weeks ahead. Uses the season and calendar, viruses, weather, air, discharge pressure and economy groups.
- **B (preventable surge alert):** the core is a preventable respiratory surge. Wastewater gives 1–2 weeks of warning, and NHSN admissions by age band show it in seniors 65+ and children under 5. It uses the viruses, protection (vaccination) and community risk multiplier groups to say who to reach first. Heat, cold and air quality are the daily secondary layer.
- **The risk multiplier feeds both:** it scales A's local forecast and targets B's outreach.
