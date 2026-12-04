"""Write the JSON files the app reads (see docs/DATA_CONTRACT.md).

Phase 1a writes *starter* versions built from real data where we have it:
- hospitals.json: every CMS hospital, geocoded by street address (zip-code
  center as the fallback) and linked to its NSSP Health Service Area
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


STATE_NAMES = config.STATE_NAMES


def _norm_county(s: pd.Series) -> pd.Series:
    return (s.fillna("").str.lower()
            .str.replace(r"\b(county|parish|borough|census area|municipality|city and borough)\b", "", regex=True)
            .str.replace(r"^st\.? ", "saint ", regex=True)
            .str.replace(r"[^a-z]", "", regex=True))


def hospitals() -> list[dict]:
    h = fetch.cms_provider(config.CMS_DATASETS["hospital_general_info"], name="cms_hospitals")
    h["zip"] = h["zip_code"].astype(str).str[:5].str.zfill(5)

    # 1. Street-address geocodes (Census batch geocoder), else 2. zip code center.
    geo = pd.read_parquet(config.RAW / "hospital_geocodes.parquet")
    geo = geo[geo.match == "Match"].rename(columns={"id": "facility_id"})
    h = h.merge(geo[["facility_id", "lat", "lon", "county_geoid"]], on="facility_id", how="left")
    z = _zip_centroids().rename(columns={"lat": "zlat", "lon": "zlon"})
    h = h.merge(z, on="zip", how="left")
    h["coord_quality"] = "geocoded"
    no_geo = h["lat"].isna()
    h.loc[no_geo, "lat"] = h.loc[no_geo, "zlat"]
    h.loc[no_geo, "lon"] = h.loc[no_geo, "zlon"]
    h.loc[no_geo, "coord_quality"] = "zip_center"
    h.loc[h["lat"].isna(), "coord_quality"] = "missing"

    # Link to the NSSP area: county code from the geocoder, else county name + state.
    ch = pd.read_parquet(config.PROCESSED / "county_hsa.parquet")
    ch["key"] = ch["state_name"] + "|" + _norm_county(ch["county"])
    by_fips = ch.set_index("fips")
    by_name = ch.drop_duplicates("key").set_index("key")
    h["key"] = h["state"].map(STATE_NAMES).fillna("") + "|" + _norm_county(h["countyparish"])
    h["county_fips"] = h["county_geoid"].where(h["county_geoid"].isin(by_fips.index))
    miss = h["county_fips"].isna() & h["key"].isin(by_name.index)
    h.loc[miss, "county_fips"] = h.loc[miss, "key"].map(by_name["fips"])
    h["hsa_id"] = h["county_fips"].map(by_fips["hsa_nci_id"])
    h["hsa_name"] = h["county_fips"].map(by_fips["hsa_name"])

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
            "coord_quality": r.coord_quality,
            "county_fips": None if pd.isna(r.county_fips) else r.county_fips,
            "hsa_id": None if pd.isna(r.hsa_id) else r.hsa_id,
            "hsa_name": None if pd.isna(r.hsa_name) else r.hsa_name,
            "type": r.hospital_type,
            "ownership": r.hospital_ownership,
            "er": r.emergency_services == "Yes",
            "rating": None if r.hospital_overall_rating in ("", "Not Available") else int(r.hospital_overall_rating),
        })
    q = pd.Series([x["coord_quality"] for x in out]).value_counts().to_dict()
    no_area = sum(x["hsa_id"] is None for x in out)
    print(f"  hospitals: {len(out):,} {q}; {no_area} not linked to an area "
          f"(mostly territories and hospitals NSSP doesn't cover)")
    return out


def _r(v, nd=2):
    return None if v is None or pd.isna(v) else round(float(v), nd)


def _model_ready() -> bool:
    return (config.PROCESSED / "model_live.parquet").exists()


def forecast_state() -> dict:
    t = pd.read_parquet(config.PROCESSED / "targets_state_week.parquet")
    lag = config.PUBLICATION_LAG_WEEKS["nhsn"]
    show_from = config.TEST_SEASONS["2024-25"][0]
    use_model = _model_ready()
    if use_model:
        live = pd.read_parquet(config.PROCESSED / "model_live.parquet")
        bt = pd.read_parquet(config.PROCESSED / "model_backtest.parquet")
        bt = bt[bt.target_week >= show_from]
        base = pd.read_parquet(config.PROCESSED / "baseline_predictions.parquet")
        cf = base[base.model == "carry_forward"].set_index(["target", "state", "horizon", "target_week"])["y_pred"]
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
                pt = {"value": last[target], "p10": None, "p90": None}
                if use_model:
                    row = live[(live.target == target) & (live.state == state) & (live.horizon == h)]
                    if len(row):
                        r = row.iloc[0]
                        lo, hi = sorted([r.y_p10, r.y_p90])
                        pt = {"value": r.y_pred, "p10": min(lo, r.y_pred), "p90": max(hi, r.y_pred)}
                forecast.append({
                    "target": target, "horizon": h, "week": week.date().isoformat(),
                    "value": _r(pt["value"]), "p10": _r(pt["p10"]), "p90": _r(pt["p90"]),
                    "last_year": None if ly.empty else _r(ly.iloc[0]),
                    "label": "estimated",
                })
        entry = {
            "latest_data_week": latest.week.date().isoformat(),
            "issued_for_week": origin.date().isoformat(),
            "actual": {
                "weeks": [w.date().isoformat() for w in recent.week],
                **{k: [_r(v) for v in recent[k]] for k in TARGET_INFO},
                "reporting_gap": recent["reporting_gap"].tolist(),
                "label": "observed",
            },
            "forecast": forecast,
        }
        if use_model:
            # Season replay: what the model said h weeks ahead vs what happened.
            rp = {}
            for target in TARGET_INFO:
                b = bt[(bt.target == target) & (bt.state == state)].sort_values("target_week")
                rp[target] = {}
                for h in config.HORIZONS:
                    bh = b[b.horizon == h]
                    keys = [(target, state, h, w) for w in bh.target_week]
                    rp[target][str(h)] = {
                        "weeks": [w.date().isoformat() for w in bh.target_week],
                        "actual": [_r(v) for v in bh.y_true],
                        "forecast": [_r(v) for v in bh.y_pred],
                        "p10": [_r(v) for v in bh.y_p10],
                        "p90": [_r(v) for v in bh.y_p90],
                        "carry_forward": [_r(cf.get(k)) for k in keys],
                    }
            entry["replay"] = rp
        states[state] = entry
    return {
        "generated_at": GENERATED,
        "model": "lightgbm" if use_model else "carry_forward",
        "model_note": ("Gradient-boosted trees trained on all states, using each factor group's signals "
                       "as published by the forecast date. Range = 10th to 90th percentile."
                       if use_model else "Placeholder: the latest observed value carried forward."),
        "targets": TARGET_INFO,
        "horizons": config.HORIZONS,
        "states": states,
    }


def _combo_scores() -> tuple[pd.DataFrame, pd.DataFrame]:
    from . import evaluate
    bt = pd.read_parquet(config.PROCESSED / "combo_backtest.parquet")
    sc = evaluate.score(bt)
    sc = sc[~sc.reporting_gap]
    return sc, pd.read_parquet(config.PROCESSED / "combo_live.parquet")


def _avg_mae(sc: pd.DataFrame, key: str, scope: str = "US (all states)") -> float:
    d = sc[(sc.model == key) & (sc.scope == scope)]
    return float(d.mae.mean())


def scores() -> dict:
    from .model import DEFAULT_GROUPS, combo_key
    ids = [g["id"] for g in FACTOR_GROUPS if not g.get("always_on")]
    base = json.loads((config.REPORTS / "baselines.json").read_text())["scores"]
    baselines = [s for s in base if s["target"] == config.MAIN_TARGET and not s["reporting_gap"]]
    have = (config.PROCESSED / "combo_backtest.parquet").exists()
    sc, lv = _combo_scores() if have else (None, None)
    groups = [dict(g) for g in FACTOR_GROUPS]
    combos = []
    for k in range(len(ids) + 1):
        for c in combinations(ids, k):
            key = combo_key(list(c))
            entry = {"groups": ["season", *c], "key": key, "mae": {}, "forecast": {}, "label": "estimated"}
            if have:
                d = sc[sc.model == key]
                for r in d.itertuples():
                    entry["mae"].setdefault(r.scope, {}).setdefault(r.season, {})[str(r.horizon)] = round(r.mae, 3)
                l = lv[lv.model == key]
                for st, g in l.groupby("state"):
                    entry["forecast"][st] = [_r(v) for v in g.sort_values("horizon").y_pred]
            combos.append(entry)
    if have:
        from .model import DEFAULT_GROUPS, EXPERIMENTAL_GROUPS
        default = combo_key(DEFAULT_GROUPS)
        season_only = combo_key([])
        for g in groups:
            if g.get("always_on"):
                continue
            gid = g["id"]
            lift = {}
            for scope in ["US (all states)", *config.POLISHED_STATES]:
                m_def = _avg_mae(sc, default, scope)
                if gid in DEFAULT_GROUPS:  # default with vs without this group
                    with_g, without = m_def, _avg_mae(sc, combo_key([x for x in DEFAULT_GROUPS if x != gid]), scope)
                else:                      # default plus this group vs default
                    with_g, without = _avg_mae(sc, combo_key([*DEFAULT_GROUPS, gid]), scope), m_def
                m_base = _avg_mae(sc, season_only, scope)
                m_add = _avg_mae(sc, combo_key([gid]), scope)
                lift[scope] = {
                    # % lower error with this group, given the default model's other groups
                    "drop_one_pct": round(100 * (without - with_g) / without, 1),
                    # % lower error adding only this group to season-only
                    "add_one_pct": round(100 * (m_base - m_add) / m_base, 1),
                }
            g["lift"] = lift
            g["experimental"] = gid in EXPERIMENTAL_GROUPS
            g["default_on"] = gid in DEFAULT_GROUPS
    return {
        "generated_at": GENERATED,
        "target": config.MAIN_TARGET,
        "metric": "MAE on held-out seasons 2024-25 and 2025-26 (lower is better)",
        "default_key": combo_key(DEFAULT_GROUPS),
        "lift_note": ("drop_one_pct: how much lower the error is with this group than without it, "
                      "given the default model's other groups. "
                      "add_one_pct: how much this group alone improves on season-only. "
                      "Positive = the group helps. Averaged over horizons and test seasons."),
        "groups": groups,
        "combinations": combos,
        "baselines": [{k: s[k] for k in ("scope", "season", "horizon", "model", "mae", "n")}
                      for s in baselines],
    }


def drivers_file() -> dict:
    out = {"generated_at": GENERATED, "groups": [g["id"] for g in FACTOR_GROUPS], "states": {},
           "units": {"resp_adm_per100k": "% change vs latest week",
                     "pct_inpt_occ": "percentage points", "pct_icu_occ": "percentage points"},
           "label": "estimated"}
    p = config.PROCESSED / "model_drivers.parquet"
    if not p.exists():
        return out
    d = pd.read_parquet(p)
    for (target, st), g in d.groupby(["target", "state"]):
        e = out["states"].setdefault(st, {})
        e[target] = {str(int(r.horizon)): {k: _r(getattr(r, k), 2) for k in ["baseline", *out["groups"]]}
                     for r in g.itertuples()}
    return out


def model_report() -> None:
    """reports/model_scores.md: full model vs baselines, and each group's lift."""
    from . import evaluate
    bt = pd.read_parquet(config.PROCESSED / "model_backtest.parquet")
    sc = evaluate.score(bt)
    sc = sc[~sc.reporting_gap]
    base = pd.DataFrame(json.loads((config.REPORTS / "baselines.json").read_text())["scores"])
    base = base[~base.reporting_gap]
    names = {"resp_adm_per100k": "Respiratory admissions per 100k (main target)",
             "pct_inpt_occ": "Inpatient bed occupancy, %", "pct_icu_occ": "ICU bed occupancy, %"}
    md = ["# Model scores\n", f"Generated {GENERATED} by `python -m pipeline.export`.\n",
          "Mean absolute error on the held-out seasons, using only data published by each forecast date, "
          "retrained monthly. \"Better baseline\" is the lower of carry-forward and same-week-last-year. "
          "Improvement = how much lower the model's error is.\n"]
    for t in config.TARGETS:
        md += [f"## {names[t]}\n", "| Scope | Season | Weeks ahead | Model | Better baseline | Improvement |",
               "|---|---|---|---|---|---|"]
        for scope in ["US (all states)", *config.POLISHED_STATES]:
            for season in config.TEST_SEASONS:
                for h in config.HORIZONS:
                    m = sc[(sc.target == t) & (sc.scope == scope) & (sc.season == season) & (sc.horizon == h)]
                    b = base[(base.target == t) & (base.scope == scope) & (base.season == season) & (base.horizon == h)]
                    if m.empty or b.empty:
                        continue
                    mm, bb = m.mae.iloc[0], b.mae.min()
                    md.append(f"| {scope} | {season} | {h} | {mm:.2f} | {bb:.2f} | {100 * (bb - mm) / bb:+.0f}% |")
        md.append("")
    s = scores()
    md += ["## What each factor group adds (main target)\n",
           "Gain: how much lower the error is with the group than without it, given the default model's "
           "other groups. Alone: the group added on its own to season-only. Averaged over horizons and both "
           "test seasons. The default model leaves out groups that did not lower the error.\n",
           "| Group | US gain | US alone | UT gain | CA gain | In default model? |", "|---|---|---|---|---|---|"]
    for g in s["groups"]:
        if "lift" not in g:
            continue
        L = g["lift"]
        md.append(f"| {g['name']} | {L['US (all states)']['drop_one_pct']:+.1f}% | {L['US (all states)']['add_one_pct']:+.1f}% | "
                  f"{L['UT']['drop_one_pct']:+.1f}% | {L['CA']['drop_one_pct']:+.1f}% | {'no (experimental)' if g['experimental'] else 'yes'} |")
    (config.REPORTS / "model_scores.md").write_text("\n".join(md) + "\n")
    print("  reports/model_scores.md written")


def staffing_defaults() -> dict:
    return {
        "generated_at": GENERATED,
        "label": "assumed",
        "note": ("Editable in the app. Ratios are California's legal minimum nurse staffing ratios (a "
                 "conservative default); pay rates are national averages. Real hospitals should enter their own."),
        "patients_per_rn": {"icu": 2, "med_surg": 5, "pediatrics": 4, "ed": 4},
        "shift_hours": 12,
        "hourly_rate_usd": {"staff_rn": 45.00, "overtime_rn": 67.50, "agency_rn": 90.54},
        # When a surge is caught late, extra shifts are covered by overtime and
        # last-minute agency staff instead of planned straight-time shifts.
        "late_mix": {"overtime_rn": 0.5, "agency_rn": 0.5},
        "sources": {
            "patients_per_rn": "California Code of Regulations, Title 22, Section 70217",
            "staff_rn": "BLS Occupational Outlook Handbook, registered nurses, 2024 median pay $45.00/hour "
                        "(https://www.bls.gov/ooh/healthcare/registered-nurses.htm)",
            "overtime_rn": "1.5x staff rate (Fair Labor Standards Act overtime)",
            "agency_rn": "SIA/NATHO Travel Nurse Benchmarking Survey 2026: 2025 aggregate bill rate $90.54/hour "
                         "(https://www.staffingindustry.com/research/research-reports/healthcare/"
                         "sia-natho-travel-nurse-benchmarking-survey-selected-findings-2026)",
            "late_mix": "Assumption: half overtime, half agency",
        },
    }


SOURCES = [
    # group, name, publisher, id/link, grain, used for
    ("Target", "Weekly Hospital Respiratory Data (final + preliminary)", "CDC NHSN", "https://data.cdc.gov/d/ua7e-t2fy", "State, weekly, 2020-08 on", "What we forecast: respiratory admissions, bed and ICU occupancy", "nhsn_final"),
    ("Local signal", "ED visit trajectories by Health Service Area", "CDC NSSP", "https://data.cdc.gov/d/rdmq-nq56", "~950 county-group areas, weekly, 2022-10 on", "Area forecasts; state ER signal", "nssp_hsa"),
    ("Viruses", "Wastewater viral activity: COVID, flu A, RSV", "CDC NWSS", "https://data.cdc.gov/d/atcp-73re", "~1,770 sites, weekly, 2022 on", "Lead signal", "wastewater"),
    ("Viruses", "Wastewater measles detections", "CDC NWSS", "https://data.cdc.gov/d/akvg-8vrb", "833 sites, 2024-04 on", "Lead signal", "measles_ww"),
    ("Weather", "Historical weather archive", "Open-Meteo", "https://open-meteo.com/en/docs/historical-weather-api", "61 population-weighted points, daily, 2022-06 on", "Snow, cold, heat", None),
    ("Air", "Daily AQI by county", "EPA AQS", "https://aqs.epa.gov/aqsweb/airdata/download_files.html", "County, daily, 2022 to 2026-06", "Air signal", None),
    ("Air", "Reporting-area AQI forecasts (reportingarea.dat)", "EPA AirNow", "https://files.airnowtech.org/", "~2,000 areas, next day", "Smoke and bad-air trigger", None),
    ("Protection", "Influenza vaccination coverage", "CDC", "https://data.cdc.gov/d/vh55-3he6", "State x age, monthly", "Experimental toggle; outreach reasons", "flu_vax"),
    ("Discharge pressure", "Payroll-Based Journal daily nurse staffing", "CMS", "https://data.cms.gov/quality-of-care/payroll-based-journal-daily-nurse-staffing", "Every nursing home, daily, 16 quarters", "Experimental toggle", None),
    ("Economy", "Weekly unemployment claims (ar539)", "US Department of Labor", "https://oui.doleta.gov/unemploy/csv/ar539.csv", "State, weekly", "Economy toggle", None),
    ("Community risk", "PLACES county estimates (2025 release)", "CDC", "https://data.cdc.gov/d/swc5-untb", "County", "Risk score: chronic disease", "places_county"),
    ("Community risk", "Social Vulnerability Index 2022", "CDC/ATSDR", "https://www.atsdr.cdc.gov/place-health/php/svi/", "County", "Risk score: age, poverty, uninsured, no car", None),
    ("Hospitals", "Hospital General Information", "CMS", "https://data.cms.gov/provider-data/dataset/xubh-q36u", "5,435 hospitals", "Claim your hospital", "cms_hospitals"),
    ("Hospitals", "Hospital Provider Cost Report 2024", "CMS", "https://data.cms.gov/provider-compliance/cost-report/hospital-provider-cost-report", "Hospital", "Beds; share of area", None),
    ("Hospitals", "Timely and Effective Care (ER volume, EDV)", "CMS", "https://data.cms.gov/provider-data/dataset/yv7e-xc69", "Hospital", "Respiratory ER visit estimate", "cms_timely_care"),
    ("Geography", "Batch geocoder; gazetteer; zip-county relationship file", "US Census Bureau", "https://geocoding.geo.census.gov/", "Address, county, zip", "Hospital locations; zips in outreach", None),
]


def sources_file() -> dict:
    man_path = config.RAW / "manifest.json"
    man = json.loads(man_path.read_text()) if man_path.exists() else {}
    rows = []
    for group, name, pub, url, grain, use, key in SOURCES:
        m = man.get(key or "", {})
        rows.append({"group": group, "name": name, "publisher": pub, "url": url, "coverage": grain,
                     "used_for": use, "rows": m.get("rows"), "downloaded": (m.get("downloaded_at") or "")[:10] or None,
                     "label": "observed"})
    return {"generated_at": GENERATED, "sources": rows}


def main() -> None:
    print("Writing app data:")
    _write("hospitals.json", {"generated_at": GENERATED, "hospitals": hospitals()})
    _write("forecast_state.json", forecast_state())
    _write("scores.json", scores())
    _write("drivers.json", drivers_file())
    _write("outreach.json", {"generated_at": GENERATED, "triggers": {"virus": [], "smoke": []},
                             "note": "Filled in Phase 3. Rows are places and groups, never people."})
    _write("staffing_defaults.json", staffing_defaults())
    _write("sources.json", sources_file())
    if _model_ready():
        model_report()


if __name__ == "__main__":
    main()
