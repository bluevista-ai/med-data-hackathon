"""Local forecasts, hospital numbers and the two outreach triggers (option B).

Everything here is an *estimate* built on the state model (pipeline/model.py):

- County risk multiplier: chronic disease (PLACES), age and access (SVI)
  combined into one number around 1.0 (higher = more vulnerable).
- Area forecast (CDC Health Service Areas): the state forecast scaled by the
  area's ER respiratory share relative to its state.
- Hospital numbers: area forecast x the hospital's share of the area's beds
  (CMS cost reports); extra occupied beds from the state occupancy forecast;
  respiratory ER visits from the hospital's CMS ER volume band.
- Virus trigger (weekly): expected respiratory admissions of adults 65+ and
  children under 5 over the next 3 weeks, by county, x risk multiplier, with
  the state's flu vaccination gap as a reason.
- Smoke and bad-air trigger (daily): AirNow's next-day AQI forecast; counties
  at "unhealthy for sensitive groups" or worse, ranked by asthma + COPD.

Rows are places and groups, never people.

Run: python -m pipeline.areas
"""
from __future__ import annotations

import io
import json
from datetime import datetime, timezone

import numpy as np
import pandas as pd
import requests

from . import config, fetch, weather

GENERATED = datetime.now(timezone.utc).isoformat(timespec="seconds")
COST_REPORT_2024 = ("https://data.cms.gov/sites/default/files/2026-10/46b1f5a0-a9dd-4431-beee-2ee7194b4135/"
                    "CostReport_2024_Final.csv")
ZCTA_COUNTY = "https://www2.census.gov/geo/docs/maps-data/data/rel2020/zcta520/tab20_zcta520_county20_natl.txt"
AIRNOW = "https://files.airnowtech.org/airnow/{y}/{ymd}/reportingarea.dat"
# CMS ER volume bands (visits per year) -> a representative midpoint (assumed).
EDV_VISITS = {"low": 10_000, "medium": 30_000, "high": 50_000, "very high": 75_000}
RISK_INPUTS = {  # column -> plain-language reason
    "copd": "High COPD rate", "asthma": "High asthma rate", "diabetes": "High diabetes rate",
    "heart_disease": "High heart disease rate", "pct_65plus": "Many older adults",
    "pct_poverty150": "High poverty", "pct_uninsured": "Many uninsured", "pct_no_vehicle": "Many households without a car",
}
UNDER5_SHARE_OF_UNDER18 = 5 / 18  # assumed: SVI gives under-18 counts only
TOP_PER_STATE = 25


def _r(v, nd=2):
    return None if v is None or pd.isna(v) else round(float(v), nd)


# --- county risk multiplier and zip codes ------------------------------------
def county_risk() -> pd.DataFrame:
    c = pd.read_parquet(config.PROCESSED / "community_county.parquet")
    svi = pd.read_parquet(config.RAW / "svi_county.parquet")[["FIPS", "E_AGE65", "E_AGE17"]].rename(columns={"FIPS": "fips"})
    c = c.merge(svi, on="fips", how="left")
    z = pd.DataFrame(index=c.index)
    for col in RISK_INPUTS:
        x = c[col]
        z[col] = ((x - x.mean()) / x.std()).clip(-3, 3)
    c["risk_score"] = z.mean(axis=1, skipna=True)
    # About 0.75 to 1.35: a gentle scaling, not a claim of causation.
    c["risk_multiplier"] = np.exp(0.15 * c["risk_score"]).clip(0.6, 1.6)
    c["risk_reasons"] = z.apply(lambda r: [RISK_INPUTS[k] for k in r.sort_values(ascending=False).index
                                           if r[k] >= 0.75][:3], axis=1)
    c["pop_65plus"] = c["E_AGE65"].replace(-999, np.nan)
    c["pop_under5"] = c["E_AGE17"].replace(-999, np.nan) * UNDER5_SHARE_OF_UNDER18
    return c


def zips_by_county() -> dict[str, list[str]]:
    path = config.RAW / "zcta_county.parquet"
    if not path.exists():
        df = pd.read_csv(ZCTA_COUNTY, sep="|", dtype=str,
                         usecols=["GEOID_ZCTA5_20", "GEOID_COUNTY_20", "AREALAND_PART"])
        df.to_parquet(path, index=False)
    df = pd.read_parquet(path).dropna()
    df["area"] = pd.to_numeric(df.AREALAND_PART)
    # Each zip goes to the county holding most of its land.
    best = df.sort_values("area").drop_duplicates("GEOID_ZCTA5_20", keep="last")
    return best.groupby("GEOID_COUNTY_20").GEOID_ZCTA5_20.apply(sorted).to_dict()


# --- area forecasts ------------------------------------------------------------
def area_forecasts(risk: pd.DataFrame) -> tuple[pd.DataFrame, pd.DataFrame]:
    live = pd.read_parquet(config.PROCESSED / "model_live.parquet")
    ch = pd.read_parquet(config.PROCESSED / "county_hsa.parquet")
    ch["state"] = ch.state_name.map(config.STATE_ABBR)
    er = pd.read_parquet(config.PROCESSED / "er_hsa_week.parquet")
    ers = pd.read_parquet(config.PROCESSED / "er_state_week.parquet")
    ers["state"] = ers.state_name.map(config.STATE_ABBR)
    latest = er.week.max()
    recent = [latest - pd.Timedelta(weeks=k) for k in (0, 1)]
    a_er = er[er.week.isin(recent)].groupby("hsa_nci_id").er_pct_resp.mean()
    s_er = ers[ers.week.isin(recent)].groupby("state").er_pct_resp.mean()

    cr = risk.merge(ch[["fips", "hsa_nci_id"]], on="fips", how="inner")
    w = cr.assign(wm=cr.risk_multiplier * cr["pop"])
    areas = (w.groupby("hsa_nci_id").agg(pop=("pop", "sum"), wm=("wm", "sum"),
                                         pop_65plus=("pop_65plus", "sum"), pop_under5=("pop_under5", "sum"),
                                         counties=("fips", list)).reset_index())
    areas["risk_multiplier"] = areas.wm / areas["pop"]
    meta = ch.drop_duplicates("hsa_nci_id")[["hsa_nci_id", "hsa_name", "state"]]
    areas = areas.merge(meta, on="hsa_nci_id", how="left")
    areas["er_resp"] = areas.hsa_nci_id.map(a_er)
    areas["er_resp_state"] = areas.state.map(s_er)
    # Local factor: the area's ER respiratory share vs its state's (1 = same as state).
    areas["local_factor"] = (areas.er_resp / areas.er_resp_state).clip(0.5, 2.0).fillna(1.0)
    resp = live[live.target == config.MAIN_TARGET].pivot(index="state", columns="horizon", values="y_pred")
    lo = live[live.target == config.MAIN_TARGET].pivot(index="state", columns="horizon", values="y_p10")
    hi = live[live.target == config.MAIN_TARGET].pivot(index="state", columns="horizon", values="y_p90")
    for h in config.HORIZONS:
        for name, src in (("f", resp), ("p10_", lo), ("p90_", hi)):
            areas[f"{name}{h}"] = areas.state.map(src[h]) * areas.local_factor
    areas["latest_state"] = areas.state.map(live[live.target == config.MAIN_TARGET].groupby("state").y_last.first())
    areas["latest"] = areas.latest_state * areas.local_factor
    return areas, cr


# --- hospital numbers ----------------------------------------------------------
def hospital_numbers(areas: pd.DataFrame) -> pd.DataFrame:
    cpath = config.RAW / "cost_report_2024.parquet"
    if not cpath.exists():
        cr = pd.read_csv(COST_REPORT_2024, usecols=["Provider CCN", "Number of Beds"], dtype={"Provider CCN": str})
        cr.to_parquet(cpath, index=False)
    beds = pd.read_parquet(cpath).rename(columns={"Provider CCN": "id", "Number of Beds": "beds"})
    beds["id"] = beds["id"].str.zfill(6)
    beds = beds.dropna().sort_values("beds").drop_duplicates("id", keep="last")
    edv = fetch.cms_provider("yv7e-xc69", name="cms_timely_care")
    edv = edv[edv.measure_id == "EDV"][["facility_id", "score"]].rename(columns={"facility_id": "id", "score": "ed_volume_band"})
    h = pd.DataFrame(json.loads((config.APP_DATA / "hospitals.json").read_text())["hospitals"])[["id", "state", "hsa_id"]]
    h = h.merge(beds, on="id", how="left").merge(edv, on="id", how="left")
    h["ed_volume_band"] = h.ed_volume_band.str.lower().where(h.ed_volume_band.str.lower().isin(EDV_VISITS))
    area_beds = h.groupby("hsa_id").beds.sum()
    h["share_of_area_beds"] = h.beds / h.hsa_id.map(area_beds)

    a = areas.set_index("hsa_nci_id")
    live = pd.read_parquet(config.PROCESSED / "model_live.parquet")
    occ = live[live.target == "pct_inpt_occ"].pivot(index="state", columns="horizon", values="y_pred")
    occ_last = live[live.target == "pct_inpt_occ"].groupby("state").y_last.first()
    out = {}
    for r in h.itertuples():
        rec = {"beds": _r(r.beds, 0), "share_of_area_beds": _r(r.share_of_area_beds, 3),
               "ed_volume_band": r.ed_volume_band if isinstance(r.ed_volume_band, str) else None}
        if r.hsa_id in a.index and pd.notna(r.share_of_area_beds):
            ar = a.loc[r.hsa_id]
            scale = ar["pop"] / 1e5 * r.share_of_area_beds
            rec["resp_adm_week"] = [_r(ar[f"f{k}"] * scale, 1) for k in config.HORIZONS]
            rec["resp_adm_week_latest"] = _r(ar["latest"] * scale, 1)
        if pd.notna(r.beds) and r.state in occ.index:
            rec["occ_pct"] = [_r(occ.loc[r.state, k], 1) for k in config.HORIZONS]
            rec["occ_pct_latest"] = _r(occ_last.get(r.state), 1)
            # Extra occupied beds vs the latest week, if this hospital moves with its state.
            rec["extra_beds"] = [_r((occ.loc[r.state, k] - occ_last.get(r.state)) / 100 * r.beds, 1)
                                 for k in config.HORIZONS]
        if rec["ed_volume_band"] and r.hsa_id in a.index and pd.notna(a.loc[r.hsa_id, "er_resp"]):
            rec["resp_er_visits_week"] = _r(EDV_VISITS[rec["ed_volume_band"]] / 52 * a.loc[r.hsa_id, "er_resp"] / 100, 0)
        out[r.id] = rec
    return out


# --- virus trigger --------------------------------------------------------------
def virus_trigger(areas: pd.DataFrame, cr: pd.DataFrame, zips: dict) -> list[dict]:
    t = pd.read_parquet(config.PROCESSED / "targets_state_week.parquet")
    t = t[t.week >= t.week.max() - pd.Timedelta(weeks=3)]
    g = t.groupby("state")[["resp_adm_per100k", "resp_adm_65_74_per100k", "resp_adm_75plus_per100k",
                            "resp_adm_0_4_per100k"]].mean()
    # Age-group rate relative to the all-ages rate, from the last 4 weeks (observed).
    ratio65 = ((g.resp_adm_65_74_per100k + g.resp_adm_75plus_per100k) / 2 / g.resp_adm_per100k).clip(0, 20)
    ratio04 = (g.resp_adm_0_4_per100k / g.resp_adm_per100k).clip(0, 20)
    vax = pd.read_parquet(config.PROCESSED / "feat_protection.parquet").sort_values("week").groupby("state").last()
    vir = pd.read_parquet(config.PROCESSED / "feat_viruses.parquet").sort_values("week")
    vir = vir.dropna(subset=["ww_flu"]).groupby("state").tail(3).groupby("state")
    ww_rise = (vir.ww_flu.last() - vir.ww_flu.first()) + (vir.ww_rsv.last() - vir.ww_rsv.first())

    a = areas.set_index("hsa_nci_id")
    rows = []
    for r in cr.itertuples():
        if r.hsa_nci_id not in a.index:
            continue
        ar = a.loc[r.hsa_nci_id]
        st = ar.state
        if st not in g.index or pd.isna(ar["f1"]):
            continue
        rate3 = sum(ar[f"f{k}"] for k in config.HORIZONS)  # per 100k, next 3 weeks, all ages
        exp65 = rate3 * ratio65.get(st, np.nan) * (r.pop_65plus or 0) / 1e5
        exp04 = rate3 * ratio04.get(st, np.nan) * (r.pop_under5 or 0) / 1e5
        if not np.isfinite(exp65 + exp04):
            continue
        gap = vax.vax_65plus_gap.get(st, np.nan) if "vax_65plus_gap" in vax else np.nan
        gap_factor = 1 + max(0.0, -gap) / 20 if pd.notna(gap) else 1.0
        rising = ar["f2"] > ar["latest"] * 1.15
        reasons = list(r.risk_reasons)
        if pd.notna(gap) and gap <= -2:
            reasons.append(f"Flu vaccination 65+ down {abs(gap):.0f} pts vs last year ({st})")
        if ww_rise.get(st, 0) > 0:
            reasons.append(f"Flu/RSV rising in {st} wastewater")
        rows.append({
            "hsa_id": r.hsa_nci_id, "area": ar.hsa_name, "state": st, "county": f"{r.county}, {st}",
            "fips": r.fips, "zips": zips.get(r.fips, []),
            "groups": {"Adults 65+": _r(exp65, 1), "Children under 5": _r(exp04, 1)},
            "expected_admissions_3wk": _r(exp65 + exp04, 1),
            # Per 1,000 people in the two groups: highlights smaller, higher-risk places.
            "per_1000": _r(1000 * (exp65 + exp04) / max(1.0, (r.pop_65plus or 0) + (r.pop_under5 or 0)) * r.risk_multiplier, 2),
            "risk_multiplier": _r(r.risk_multiplier, 2),
            "reasons": reasons,
            "trigger": ("Surge expected: area forecast up "
                        f"{100 * (ar['f2'] / ar['latest'] - 1):.0f}% in 2 weeks") if rising else "Watch: no surge expected yet",
            "active": bool(rising),
            "score": (exp65 + exp04) * r.risk_multiplier * gap_factor,
            "label": "estimated",
        })
    df = pd.DataFrame(rows).sort_values("score", ascending=False)
    keep = df[df.state.isin(config.POLISHED_STATES)]
    other = df[~df.state.isin(config.POLISHED_STATES)].groupby("state").head(TOP_PER_STATE)
    df = pd.concat([keep, other])
    df["rank"] = df.groupby("state").score.rank(ascending=False, method="first").astype(int)
    df["score"] = df.score.round(2)
    return df.sort_values(["state", "rank"]).to_dict(orient="records")


# --- smoke and bad-air trigger ----------------------------------------------------
def airnow_forecast() -> tuple[pd.DataFrame, str | None]:
    for back in range(0, 3):
        d = pd.Timestamp.now(tz="UTC") - pd.Timedelta(days=back)
        url = AIRNOW.format(y=d.year, ymd=d.strftime("%Y%m%d"))
        r = requests.get(url, timeout=60)
        if r.status_code == 200 and r.text.strip():
            cols = ["issue", "valid", "time", "tz", "day", "type", "primary", "area", "state", "lat", "lon",
                    "param", "aqi", "category", "action_day", "discussion", "agency"]
            df = pd.read_csv(io.StringIO(r.text), sep="|", names=cols, dtype=str)
            df = df[(df.type == "F") & df.day.isin(["0", "1"])].copy()
            for c in ("lat", "lon", "aqi"):
                df[c] = pd.to_numeric(df[c], errors="coerce")
            df = df.dropna(subset=["aqi"])
            return df.groupby(["area", "state", "lat", "lon", "valid"], as_index=False).agg(
                aqi=("aqi", "max"), param=("param", "first"), action_day=("action_day", "first")), url
    return pd.DataFrame(), None


def smoke_trigger(cr: pd.DataFrame, zips: dict, areas: pd.DataFrame) -> tuple[list[dict], dict]:
    fc, url = airnow_forecast()
    meta = {"source": url, "areas_forecast": int(len(fc)), "threshold_aqi": 101,
            "note": "AirNow next-day AQI forecast (no key). Not yet validated against outcomes: experimental."}
    if fc.empty:
        return [], meta
    pts = weather.county_points()[["fips", "lat", "lon"]]
    c = cr.merge(pts, on="fips", how="inner")
    # Nearest forecast area within ~80 km for each county.
    la, lo = np.radians(c.lat.to_numpy())[:, None], np.radians(c.lon.to_numpy())[:, None]
    fla, flo = np.radians(fc.lat.to_numpy())[None, :], np.radians(fc.lon.to_numpy())[None, :]
    dist = 6371 * np.arccos(np.clip(np.sin(la) * np.sin(fla) + np.cos(la) * np.cos(fla) * np.cos(lo - flo), -1, 1))
    j = dist.argmin(axis=1)
    near = dist[np.arange(len(c)), j] <= 80
    c = c[near].copy()
    f = fc.iloc[j[near]].reset_index(drop=True)
    c = c.reset_index(drop=True)
    c["aqi"], c["aqi_area"], c["valid"], c["param"] = f.aqi, f.area + ", " + f.state, f.valid, f.param
    meta["max_aqi"] = int(fc.aqi.max())
    hit = c[c.aqi >= 101].copy()
    if hit.empty:
        return [], meta
    area_name = areas.set_index("hsa_nci_id").hsa_name
    hit["resp_burden"] = (hit.asthma.fillna(0) + hit.copd.fillna(0)) / 100 * hit["pop"]
    hit["score"] = hit.resp_burden * hit.risk_multiplier * (hit.aqi - 100) / 50
    hit = hit.sort_values("score", ascending=False)
    rows = []
    for r in hit.itertuples():
        rows.append({
            "hsa_id": r.hsa_nci_id, "area": area_name.get(r.hsa_nci_id), "state": r.state,
            "county": f"{r.county}, {r.state}", "fips": r.fips, "zips": zips.get(r.fips, []),
            "groups": {"People with asthma or COPD (est.)": _r(r.resp_burden, 0)},
            "reasons": [f"AQI forecast {int(r.aqi)} ({r.param}) for {r.valid}", *r.risk_reasons],
            "trigger": f"Unhealthy air forecast near {r.aqi_area}",
            "active": True, "score": _r(r.score, 2), "risk_multiplier": _r(r.risk_multiplier, 2),
            "label": "estimated",
        })
    df = pd.DataFrame(rows)
    df["rank"] = df.groupby("state").score.rank(ascending=False, method="first").astype(int)
    return df.sort_values(["state", "rank"]).to_dict(orient="records"), meta


# Past bad-air days for the demo (observed AQI, EPA AQS), since the live trigger
# may not fire on demo day. Labeled as historical examples in the app.
SMOKE_EXAMPLES = {
    "UT": ("2023-02-03", "Winter inversion along the Wasatch Front (fine particles, PM2.5)"),
    "CA": ("2023-09-20", "Wildfire smoke across Northern California and the Bay Area (PM2.5)"),
}


def smoke_examples(cr: pd.DataFrame, zips: dict, areas: pd.DataFrame) -> dict:
    aqi = pd.read_parquet(config.RAW / "aqi_daily.parquet")
    aqi["fips"] = aqi["State Code"].str.zfill(2) + aqi["County Code"].str.zfill(3)
    area_name = areas.set_index("hsa_nci_id").hsa_name
    out = {}
    for st, (day, note) in SMOKE_EXAMPLES.items():
        d = (aqi[(aqi["Date"] == day) & (aqi.AQI >= 101)][["fips", "AQI", "Defining Parameter"]]
             .rename(columns={"Defining Parameter": "param"}))
        hit = cr.merge(d, on="fips", how="inner")
        hit = hit[hit.state == st].copy()
        hit["resp_burden"] = (hit.asthma.fillna(0) + hit.copd.fillna(0)) / 100 * hit["pop"]
        hit["score"] = hit.resp_burden * hit.risk_multiplier * (hit.AQI - 100) / 50
        rows = []
        for i, r in enumerate(hit.sort_values("score", ascending=False).itertuples(), 1):
            rows.append({
                "rank": i, "hsa_id": r.hsa_nci_id, "area": area_name.get(r.hsa_nci_id), "state": st,
                "county": f"{r.county}, {st}", "fips": r.fips, "zips": zips.get(r.fips, []),
                "groups": {"People with asthma or COPD (est.)": _r(r.resp_burden, 0)},
                "reasons": [f"Observed AQI {int(r.AQI)} ({r.param}) on {day}", *r.risk_reasons],
                "trigger": note, "active": True, "score": _r(r.score, 2),
                "risk_multiplier": _r(r.risk_multiplier, 2), "label": "observed",
            })
        out[st] = {"date": day, "note": note, "rows": rows,
                   "label": "Historical example: observed AQI (EPA), shown as if it had been forecast"}
    return out


def main() -> None:
    risk = county_risk()
    zips = zips_by_county()
    areas, cr = area_forecasts(risk)
    hosp = hospital_numbers(areas)
    virus = virus_trigger(areas, cr, zips)
    smoke, smoke_meta = smoke_trigger(cr, zips, areas)
    examples = smoke_examples(cr, zips, areas)

    area_out = {"generated_at": GENERATED, "target": config.MAIN_TARGET, "horizons": config.HORIZONS,
                "note": "State forecast x the area's ER respiratory share vs its state. Estimated.",
                "areas": {}}
    for r in areas.itertuples():
        area_out["areas"][str(r.hsa_nci_id)] = {
            "name": r.hsa_name, "state": r.state, "counties": r.counties, "pop": _r(r.pop, 0),
            "risk_multiplier": _r(r.risk_multiplier, 2), "local_factor": _r(r.local_factor, 2),
            # False where the CDC has no area-level ER data (e.g. all of California): area = state.
            "local_data": bool(pd.notna(r.er_resp)),
            "latest": _r(r.latest), "forecast": [_r(getattr(r, f"f{h}")) for h in config.HORIZONS],
            "p10": [_r(getattr(r, f"p10_{h}")) for h in config.HORIZONS],
            "p90": [_r(getattr(r, f"p90_{h}")) for h in config.HORIZONS], "label": "estimated"}
    (config.APP_DATA / "forecast_area.json").write_text(json.dumps(area_out, separators=(",", ":")))
    (config.APP_DATA / "hospital_forecast.json").write_text(json.dumps(
        {"generated_at": GENERATED, "label": "estimated", "horizons": config.HORIZONS,
         "note": ("Area forecast x the hospital's share of the area's beds (CMS 2024 cost reports). "
                  "Extra beds assume the hospital moves with its state's occupancy forecast. "
                  "ER visits use the midpoint of the hospital's CMS ER volume band."),
         "hospitals": hosp}, separators=(",", ":")))
    (config.APP_DATA / "outreach.json").write_text(json.dumps(
        {"generated_at": GENERATED, "note": "Rows are places and groups, never people.",
         "virus_note": ("Expected respiratory admissions over the next 3 weeks for adults 65+ and children "
                        "under 5 (under-5 population approximated as 5/18 of under-18). Ranked by expected "
                        "admissions x county risk multiplier x the state's vaccination gap."),
         "smoke": smoke_meta, "triggers": {"virus": virus, "smoke": smoke}, "smoke_examples": examples},
        separators=(",", ":"), default=str))
    pd.DataFrame(risk[["fips", "state", "county", "risk_multiplier", "risk_score"]]).to_parquet(
        config.PROCESSED / "county_risk.parquet", index=False)
    n_beds = sum(1 for v in hosp.values() if v.get("beds"))
    print(f"areas: {len(areas)} area forecasts; hospitals with beds {n_beds:,}; "
          f"virus rows {len(virus):,} (active {sum(r['active'] for r in virus):,}); "
          f"smoke rows {len(smoke)} (max AQI forecast {smoke_meta.get('max_aqi')})")


if __name__ == "__main__":
    main()
