# Data contract: files the app reads

The pipeline writes these JSON files to `app/public/data/`. The app reads only these, so pipeline and app work can happen in parallel. **If you change a shape, update this page and both sides in the same PR.**

Every file has `generated_at` (UTC, ISO 8601). Every number the app displays carries a `label`:
- **observed:** straight from a public dataset
- **estimated:** produced by our model or downscaling
- **assumed:** an editable assumption (staffing ratios, pay rates)

Dates are ISO `YYYY-MM-DD`. A "week" is identified by its **week-ending Saturday**, as in the CDC hospital data.

Status column: **real** = built from real data now; **starter** = real shape, placeholder values; **empty** = shape only.

| File | Status (Phase 1a) | Written by |
|---|---|---|
| `hospitals.json` | real (geocoded, linked to areas) | `pipeline/geocode.py` + `export.py` |
| `forecast_state.json` | real (model forecast, range, replay) | `pipeline/model.py` + `export.py` |
| `scores.json` | real (128 toggle versions, group lift) | `model.py` + `export.py` |
| `drivers.json` | real | `model.py` + `export.py` |
| `forecast_area.json` | not yet written | Phase 3 |
| `outreach.json` | empty | Phase 3 |
| `staffing_defaults.json` | starter (ratios sourced, rates TBD) | `export.py` → Phase 3 |

---

## hospitals.json
```json
{
  "generated_at": "...",
  "hospitals": [
    {
      "id": "460001",                 // CMS certification number (CCN)
      "name": "Intermountain Health Utah Valley Hospital",
      "city": "Provo", "state": "UT", "county": "Utah", "zip": "84604",
      "lat": 40.31866, "lon": -111.57695,
      "coord_quality": "geocoded",    // "geocoded" | "zip_center" | "missing"
      "county_fips": "49049",
      "hsa_id": "703",                // CDC NSSP Health Service Area (hsa_nci_id), or null
      "hsa_name": "Utah (Provo), UT - Sanpete, UT",
      "type": "Acute Care Hospitals",
      "ownership": "Voluntary non-profit - Private",
      "er": true,
      "rating": 5                     // CMS overall star rating, or null
    }
  ]
}
```
Later phases add `beds`, `ed_volume_band` and `share_of_area_beds`.

## forecast_state.json
```json
{
  "generated_at": "...",
  "model": "carry_forward",           // Phase 2: "lightgbm"
  "model_note": "...",
  "targets": { "resp_adm_per100k": { "name": "Respiratory admissions", "unit": "per 100k people per week" }, "...": {} },
  "horizons": [1, 2, 3],
  "states": {
    "UT": {
      "latest_data_week": "2026-11-28",   // newest published week
      "issued_for_week": "2026-12-05",    // forecast issued at the end of this week
      "actual": {
        "weeks": ["2024-09-28", "..."],
        "resp_adm_per100k": [1.2, "..."], "pct_inpt_occ": ["..."], "pct_icu_occ": ["..."],
        "reporting_gap": [true, "..."],   // grey these weeks out
        "label": "observed"
      },
      "forecast": [
        { "target": "resp_adm_per100k", "horizon": 1, "week": "2026-12-12",
          "value": 6.9, "p10": 5.8, "p90": 8.1,      // full model; range = 10th-90th percentile
          "last_year": 2.35, "label": "estimated" }
      ],
      "replay": {                                  // held-out seasons 2024-25 and 2025-26
        "resp_adm_per100k": {
          "2": { "weeks": ["..."], "actual": ["..."], "forecast": ["..."],
                 "p10": ["..."], "p90": ["..."], "carry_forward": ["..."] }
        }
      }
    }
  }
}
```
Horizon `h` is the week ending `issued_for_week + h weeks`. Because data lags a week, a 1-week-ahead forecast is 2 weeks past `latest_data_week`.

## scores.json
```json
{
  "generated_at": "...",
  "target": "resp_adm_per100k",
  "metric": "MAE on held-out seasons (lower is better)",
  "lift_note": "...",
  "groups": [ { "id": "viruses", "name": "Viruses", "signals": ["Wastewater COVID", "..."], "always_on": false,
                "lift": { "US (all states)": { "drop_one_pct": 4.2, "add_one_pct": 6.1 }, "UT": {}, "CA": {} },
                "experimental": false } ],
  "combinations": [
    { "groups": ["season", "viruses", "weather"],
      "key": "season+viruses+weather",   // season first, then groups in the order above
      "mae": { "US (all states)": { "2024-25": { "1": 2.9, "2": 3.6, "3": 4.1 } } },
      "forecast": { "UT": [6.1, 6.8, 7.2] },  // live best guess, horizons 1-3
      "label": "estimated" }
  ],
  "baselines": [ { "scope": "UT", "season": "2025-26", "horizon": 1, "model": "carry_forward", "mae": 1.17, "n": 33 } ]
}
```
128 combinations: `season` is always on and the other 7 groups switch. The app finds a combination by `key`. A group is `experimental` when it doesn't lower the error either way (drop-one or add-one, US average).

## drivers.json
```json
{
  "generated_at": "...",
  "groups": ["season", "viruses", "..."],
  "units": { "resp_adm_per100k": "% change vs latest week", "pct_inpt_occ": "percentage points" },
  "states": {
    "UT": { "resp_adm_per100k": { "1": { "baseline": 2.0, "season": 8.5, "viruses": 4.1, "weather": -0.6 } } }
  },
  "label": "estimated"
}
```
Each group's push on the full model's forecast (SHAP contributions summed by group). For respiratory admissions the model predicts a log change, so pushes are shown as % change from the latest week (they roughly add up). For occupancy, they're percentage points and add up exactly.

## forecast_area.json (Phase 3)
Same shape as `forecast_state.json`, keyed by CDC Health Service Area (`hsa_nci_id`). Each area also has `name`, `state`, `counties` (FIPS list), `risk_multiplier` and `label: "estimated"`.

## outreach.json (Phase 3)
Rows are **places and groups, never people**.
```json
{
  "generated_at": "...",
  "triggers": {
    "virus": [ { "rank": 1, "hsa_id": "...", "area": "San Juan County, UT", "counties": ["49037"],
                 "zips": ["84511", "84512"], "group": "Adults 65+",
                 "reasons": ["High COPD rate", "Low flu vaccination"],
                 "trigger": "Flu rising in wastewater; surge expected in 2 weeks",
                 "score": 0.87, "label": "estimated" } ],
    "smoke": [ "same row shape; daily" ]
  }
}
```

## staffing_defaults.json
```json
{
  "generated_at": "...",
  "label": "assumed",
  "patients_per_rn": { "icu": 2, "med_surg": 5, "pediatrics": 4, "ed": 4 },
  "shift_hours": 12,
  "hourly_rate_usd": { "staff_rn": null, "overtime_rn": null, "agency_rn": null },
  "sources": { "patients_per_rn": "California Code of Regulations, Title 22, Section 70217", "hourly_rate_usd": "TBD" }
}
```
