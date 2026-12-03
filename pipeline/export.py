"""Write the JSON files the app reads (see docs/DATA_CONTRACT.md).

Phase 1a writes *starter* versions built from real data where we have it:
- hospitals.json: every CMS hospital, placed at its zip code's center for now
  (Phase 1b replaces these with geocoded street addresses)
- forecast_state.json: real actuals; the forecast is the carry-forward baseline
  until the Phase 2 model exists
- scores.json: the 8 factor groups, all 256 combinations (scores filled in
  Phase 2) and the real baseline scores
- drivers.json, outreach.json: empty shells in the final shape
- staffing_defaults.json: editable staffing assumptions

Run: python -m pipeline.export
"""
from __future__ import annotations

import io
import json
import zipfile
from datetime import datetime, timezone
from itertools import combinations

import pandas as pd
import requests

from . import config, fetch

GENERATED = datetime.now(timezone.utc).isoformat(timespec="seconds")
GAZETTEER_ZCTA = ("https://www2.census.gov/geo/docs/maps-data/data/gazetteer/"
                  "2024_Gazetteer/2024_Gaz_zcta_national.zip")

FACTOR_GROUPS = [
    {"id": "season", "name": "Season and calendar", "always_on": True,
     "signals": ["Week of year", "Holidays"]},
    {"id": "viruses", "name": "Viruses",
     "signals": ["Wastewater COVID", "Wastewater flu", "Wastewater RSV",
                 "Wastewater measles", "ER visit trend"]},
    {"id": "weather", "name": "Weather",
     "signals": ["Snow and ice", "Cold", "Heat"]},
    {"id": "air", "name": "Air",
     "signals": ["Air quality (AQI)", "Wildfire smoke"]},
    {"id": "protection", "name": "Protection",
     "signals": ["Flu vaccination by age"]},
    {"id": "discharge", "name": "Discharge pressure",
     "signals": ["Nursing home staffing", "Agency staff share", "Free nursing home beds"]},
    {"id": "economy", "name": "Economy",
     "signals": ["Unemployment claims"]},
    {"id": "community", "name": "Community risk multiplier",
     "signals": ["Age", "Chronic disease", "Poverty, uninsured, no car", "Access"]},
]
TARGET_INFO = {
    "resp_adm_per100k": {"name": "Respiratory admissions", "unit": "per 100k people per week"},
    "pct_inpt_occ": {"name": "Inpatient beds occupied", "unit": "%"},
    "pct_icu_occ": {"name": "ICU beds occupied", "unit": "%"},
}


def _write(name: str, obj) -> None:
    path = config.APP_DATA / name
    path.write_text(json.dumps(obj, separators=(",", ":"), default=str))
    print(f"  {name}: {path.stat().st_size / 1024:,.0f} KB")


def _zip_centroids() -> pd.DataFrame:
    path = config.RAW / "zcta_centroids.parquet"
    if path.exists():
        return pd.read_parquet(path)
    r = requests.get(GAZETTEER_ZCTA, timeout=120)
    r.raise_for_status()
    with zipfile.ZipFile(io.BytesIO(r.content)) as z:
        name = [n for n in z.namelist() if n.endswith(".txt")][0]
        df = pd.read_csv(z.open(name), sep="\t", dtype={"GEOID": str})
    df.columns = [c.strip() for c in df.columns]
    df = df.rename(columns={"GEOID": "zip", "INTPTLAT": "lat", "INTPTLONG": "lon"})[["zip", "lat", "lon"]]
    df.to_parquet(path, index=False)
    return df


def hospitals() -> list[dict]:
    h = fetch.cms_provider(config.CMS_DATASETS["hospital_general_info"], name="cms_hospitals")
    h["zip"] = h["zip_code"].astype(str).str[:5].str.zfill(5)
    h = h.merge(_zip_centroids(), on="zip", how="left")
    out = []
    for r in h.itertuples():
        out.append({
            "id": r.facility_id,
            "name": r.facility_name.title(),
            "city": r.citytown.title(),
            "state": r.state,
            "county": r.countyparish.title(),
            "zip": r.zip,
            "lat": None if pd.isna(r.lat) else round(float(r.lat), 5),
            "lon": None if pd.isna(r.lon) else round(float(r.lon), 5),
            "coord_quality": "zip_center" if not pd.isna(r.lat) else "missing",
            "type": r.hospital_type,
            "ownership": r.hospital_ownership,
            "er": r.emergency_services == "Yes",
            "rating": None if r.hospital_overall_rating in ("", "Not Available") else int(r.hospital_overall_rating),
        })
    missing = sum(x["lat"] is None for x in out)
    print(f"  hospitals: {len(out):,} ({missing} without coordinates)")
    return out


def forecast_state() -> dict:
    t = pd.read_parquet(config.PROCESSED / "targets_state_week.parquet")
    lag = config.PUBLICATION_LAG_WEEKS["nhsn"]
    show_from = config.TEST_SEASONS["2024-25"][0]
    states = {}
    for state, d in t.groupby("state"):
        d = d.sort_values("week")
        recent = d[d.week >= show_from]
        latest = d.dropna(subset=["resp_adm_per100k"]).iloc[-1]
        origin = latest.week + pd.Timedelta(weeks=lag)
        forecast = []
        for target in TARGET_INFO:
            last = d.dropna(subset=[target]).iloc[-1]
            for h in config.HORIZONS:
                week = origin + pd.Timedelta(weeks=h)
                ly = d.loc[d.week == week - pd.Timedelta(weeks=52), target]
                forecast.append({
                    "target": target, "horizon": h, "week": week.date().isoformat(),
                    "value": round(float(last[target]), 2),
                    "p10": None, "p90": None,
                    "last_year": None if ly.empty or pd.isna(ly.iloc[0]) else round(float(ly.iloc[0]), 2),
                    "label": "estimated",
                })
        states[state] = {
            "latest_data_week": latest.week.date().isoformat(),
            "issued_for_week": origin.date().isoformat(),
            "actual": {
                "weeks": [w.date().isoformat() for w in recent.week],
                **{k: [None if pd.isna(v) else round(float(v), 2) for v in recent[k]]
                   for k in TARGET_INFO},
                "reporting_gap": recent["reporting_gap"].tolist(),
                "label": "observed",
            },
            "forecast": forecast,
        }
    return {
        "generated_at": GENERATED,
        "model": "carry_forward",
        "model_note": "Placeholder: the latest observed value carried forward. Replaced by the Phase 2 model.",
        "targets": TARGET_INFO,
        "horizons": config.HORIZONS,
        "states": states,
    }


def scores() -> dict:
    ids = [g["id"] for g in FACTOR_GROUPS if not g.get("always_on")]
    combos = []
    for k in range(len(ids) + 1):
        for c in combinations(ids, k):
            combos.append({"groups": ["season", *c], "mae": {}, "label": "estimated"})
    base = json.loads((config.REPORTS / "baselines.json").read_text())["scores"]
    baselines = [s for s in base if s["target"] == config.MAIN_TARGET and not s["reporting_gap"]]
    return {
        "generated_at": GENERATED,
        "target": config.MAIN_TARGET,
        "metric": "MAE on held-out seasons (lower is better)",
        "groups": FACTOR_GROUPS,
        "combinations": combos,  # mae filled in Phase 2: {scope: {season: {horizon: value}}}
        "baselines": [{k: s[k] for k in ("scope", "season", "horizon", "model", "mae", "n")}
                      for s in baselines],
    }


def staffing_defaults() -> dict:
    return {
        "generated_at": GENERATED,
        "label": "assumed",
        "note": "Editable in the app. Ratios are California's legal minimum staffing ratios "
                "(Title 22), used as a conservative default; rates still need sources.",
        "patients_per_rn": {"icu": 2, "med_surg": 5, "pediatrics": 4, "ed": 4},
        "shift_hours": 12,
        "hourly_rate_usd": {"staff_rn": None, "overtime_rn": None, "agency_rn": None},
        "sources": {
            "patients_per_rn": "California Code of Regulations, Title 22, Section 70217",
            "hourly_rate_usd": "TBD",
        },
    }


def main() -> None:
    print("Writing app data:")
    _write("hospitals.json", {"generated_at": GENERATED, "hospitals": hospitals()})
    _write("forecast_state.json", forecast_state())
    _write("scores.json", scores())
    _write("drivers.json", {"generated_at": GENERATED, "groups": [g["id"] for g in FACTOR_GROUPS],
                            "states": {}, "note": "Filled in Phase 2."})
    _write("outreach.json", {"generated_at": GENERATED, "triggers": {"virus": [], "smoke": []},
                             "note": "Filled in Phase 3. Rows are places and groups, never people."})
    _write("staffing_defaults.json", staffing_defaults())


if __name__ == "__main__":
    main()
