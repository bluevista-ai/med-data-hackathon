"""Signals for each factor group, as state x week tables.

Each builder returns a DataFrame with columns state, week (week ending Saturday)
and its signal columns. `PUBLICATION_LAG` says how many weeks after a week ends
its value is public; model.py shifts every signal by that lag, so a forecast
only sees what had been published (the fair backtest). Nursing home data uses
each quarter's real release date instead (see nursing_homes.py).

Groups (ids match the app):
- season:     week of year, holidays (always on, together with the target's own history)
- viruses:    wastewater COVID / flu A / RSV, measles detections, ER visit share
- weather:    past temperature, snow, cold and heat days (weather.py)
- air:        EPA daily AQI by county -> state
- protection: flu vaccination coverage, 65+ and 6 months-4 years
- discharge:  nursing home staffing, agency share, census (nursing_homes.py)
- economy:    weekly unemployment claims
- community:  chronic disease, age, poverty, uninsured, no car (static by state)

Run: python -m pipeline.features
"""
from __future__ import annotations

import io
import zipfile

import holidays
import numpy as np
import pandas as pd
import requests

from . import config, fetch

PUBLICATION_LAG = {  # weeks
    "viruses": 1,
    "weather": 0,     # observed weather is available within days
    "air": 0,         # EPA history stands in for the live AirNow feed
    "protection": 4,  # monthly estimates, published about a month later
    "economy": 1,
    "community": 0,   # static
}
SVI_COUNTY = "https://svi.cdc.gov/Documents/Data/2022/csv/states_counties/SVI_2022_US_county.csv"
AQI_YEARS = [2022, 2023, 2024, 2025, 2026]
CLAIMS = "https://oui.doleta.gov/unemploy/csv/ar539.csv"


def to_week(d: pd.Series) -> pd.Series:
    """Map dates to the week-ending Saturday."""
    d = pd.to_datetime(d)
    return d + pd.to_timedelta((5 - d.dt.day_of_week) % 7, unit="D")


# --- season ------------------------------------------------------------------
def season_features(weeks: pd.DatetimeIndex) -> pd.DataFrame:
    """Calendar facts about a week; known in advance, so usable for the target week."""
    us = holidays.US(years=range(weeks.min().year - 1, weeks.max().year + 2))
    hol = {pd.Timestamp(d) for d in us}
    out = pd.DataFrame({"week": weeks})
    woy = out.week.dt.isocalendar().week.astype(float)
    out["woy_sin"] = np.sin(2 * np.pi * woy / 52.18)
    out["woy_cos"] = np.cos(2 * np.pi * woy / 52.18)
    out["holiday_week"] = out.week.map(lambda w: any((w - pd.Timedelta(days=i)) in hol for i in range(7))).astype(float)
    out["winter_holidays"] = out.week.map(lambda w: (w.month == 12 and w.day >= 18) or (w.month == 1 and w.day <= 8)).astype(float)
    return out


# --- viruses -----------------------------------------------------------------
def wastewater() -> pd.DataFrame:
    df = fetch.socrata(config.DATASETS["wastewater"], name="wastewater",
                       select=["state_territory", "site", "population_served", "site_wval",
                               "week_end", "pathogen_target"])
    df["state"] = df.state_territory.map(config.STATE_ABBR)
    df["week"] = pd.to_datetime(df.week_end)
    df["wval"] = pd.to_numeric(df.site_wval, errors="coerce")
    df["pop"] = pd.to_numeric(df.population_served, errors="coerce").fillna(0).clip(lower=1)
    df = df.dropna(subset=["state", "wval"])
    df["w"] = df.wval * df["pop"]
    g = df.groupby(["state", "week", "pathogen_target"])[["w", "pop"]].sum()
    g["ww"] = g.w / g["pop"]
    out = g["ww"].unstack("pathogen_target")
    names = {"SARS-CoV-2": "ww_covid", "Influenza A virus": "ww_flu", "RSV": "ww_rsv"}
    out = out.rename(columns=names)[[c for c in names.values() if c in out.rename(columns=names)]]
    return out.reset_index()


def measles() -> pd.DataFrame:
    df = fetch.socrata(config.DATASETS["measles_ww"], name="measles_ww",
                       select=["state_territory", "sample_collect_date", "pcr_target_detect"])
    df["state"] = df.state_territory.str.upper()
    df["week"] = to_week(df.sample_collect_date)
    df["det"] = (df.pcr_target_detect == "yes").astype(float)
    st = df.groupby(["state", "week"]).det.agg(measles_detect_share="mean").reset_index()
    nat = df.groupby("week").det.sum().rename("measles_detections_us").reset_index()
    return st.merge(nat, on="week", how="left")


def er_state() -> pd.DataFrame:
    df = pd.read_parquet(config.PROCESSED / "er_state_week.parquet")
    df["state"] = df.state_name.map(config.STATE_ABBR)
    return (df.dropna(subset=["state"])
              .rename(columns={"er_pct_covid": "er_covid", "er_pct_flu": "er_flu",
                               "er_pct_rsv": "er_rsv", "er_pct_resp": "er_resp"})
              [["state", "week", "er_covid", "er_flu", "er_rsv", "er_resp"]])


def viruses() -> pd.DataFrame:
    v = wastewater().merge(er_state(), on=["state", "week"], how="outer")
    m = measles()
    v = v.merge(m[["state", "week", "measles_detect_share"]], on=["state", "week"], how="left")
    v = v.merge(m[["week", "measles_detections_us"]].drop_duplicates("week"), on="week", how="left")
    # Before measles monitoring began (2024-04) there were no detections to see.
    return v


# --- air ---------------------------------------------------------------------
def county_pop() -> pd.DataFrame:
    path = config.RAW / "svi_county.parquet"
    if not path.exists():
        pd.read_csv(SVI_COUNTY, dtype={"FIPS": str}).to_parquet(path, index=False)
    return pd.read_parquet(path)


def air() -> pd.DataFrame:
    path = config.RAW / "aqi_daily.parquet"
    if path.exists():
        df = pd.read_parquet(path)
    else:
        frames = []
        for y in AQI_YEARS:
            url = f"https://aqs.epa.gov/aqsweb/airdata/daily_aqi_by_county_{y}.zip"
            r = requests.get(url, timeout=300)
            r.raise_for_status()
            with zipfile.ZipFile(io.BytesIO(r.content)) as z:
                frames.append(pd.read_csv(z.open(z.namelist()[0]), dtype={"State Code": str, "County Code": str}))
        df = pd.concat(frames, ignore_index=True)
        df.to_parquet(path, index=False)
    df["fips"] = df["State Code"].str.zfill(2) + df["County Code"].str.zfill(3)
    pop = county_pop()[["FIPS", "ST_ABBR", "E_TOTPOP"]].rename(columns={"FIPS": "fips", "ST_ABBR": "state", "E_TOTPOP": "pop"})
    df = df.merge(pop, on="fips", how="inner")
    df["week"] = to_week(df["Date"])
    df["unhealthy"] = (df["AQI"] > 100).astype(float)
    df["wa"] = df["AQI"] * df["pop"]
    df["wu"] = df["unhealthy"] * df["pop"]
    g = df.groupby(["state", "week"])[["wa", "wu", "pop"]].sum()
    out = pd.DataFrame({"aqi_mean": g.wa / g["pop"], "aqi_unhealthy_share": g.wu / g["pop"]})
    out["aqi_max"] = df.groupby(["state", "week"])["AQI"].max()
    return out.reset_index()


# --- protection --------------------------------------------------------------
def protection() -> pd.DataFrame:
    dims = {">=65 Years": "vax_65plus", "6 Months - 4 Years": "vax_0_4", ">=6 Months": "vax_all"}
    where = ("vaccine='Seasonal Influenza' AND geography_type='States/Local Areas' "
             "AND dimension_type='Age' AND dimension in ('" + "','".join(dims) + "')")
    df = fetch.socrata(config.DATASETS["flu_vax"], name="flu_vax",
                       select=["geography", "year_season", "month", "dimension", "coverage_estimate"],
                       where=where)
    df["state"] = df.geography.map(config.STATE_ABBR)
    df = df.dropna(subset=["state"])
    df["cov"] = pd.to_numeric(df.coverage_estimate, errors="coerce")
    df["month"] = pd.to_numeric(df.month)
    y0 = df.year_season.str[:4].astype(int)
    df["year"] = np.where(df.month >= 7, y0, y0 + 1)
    df["date"] = pd.to_datetime(dict(year=df.year, month=df.month, day=1)) + pd.offsets.MonthEnd(0)
    df["week"] = to_week(df.date)
    df["season_start"] = y0
    df["col"] = df.dimension.map(dims)
    wide = df.pivot_table(index=["state", "week", "season_start", "month"], columns="col", values="cov").reset_index()
    # Gap vs the same month last season (negative = fewer people protected).
    prev = wide.copy()
    prev["season_start"] += 1
    wide = wide.merge(prev.drop(columns="week"), on=["state", "season_start", "month"], how="left", suffixes=("", "_ly"))
    for c in dims.values():
        if c in wide:
            wide[f"{c}_gap"] = wide[c] - wide[f"{c}_ly"]
    keep = ["state", "week"] + [c for c in wide.columns if c.startswith("vax_") and not c.endswith("_ly")]
    return wide[keep]


# --- economy -----------------------------------------------------------------
def economy() -> pd.DataFrame:
    path = config.RAW / "claims.parquet"
    if not path.exists():
        pd.read_csv(CLAIMS).to_parquet(path, index=False)
    df = pd.read_parquet(path)
    df = df[df.st.isin(config.STATE_NAMES)].copy()
    df["week"] = pd.to_datetime(df.rptdate)
    df = df[df.week >= "2021-01-01"]
    emp = pd.to_numeric(df.c18, errors="coerce").replace(0, np.nan)  # covered employment
    df["claims_initial_rate"] = pd.to_numeric(df.c3, errors="coerce") / emp * 1000
    df["claims_continued_rate"] = pd.to_numeric(df.c8, errors="coerce") / emp * 100
    out = df.rename(columns={"st": "state"})[["state", "week", "claims_initial_rate", "claims_continued_rate"]]
    out = out.sort_values(["state", "week"])
    for c in ["claims_initial_rate", "claims_continued_rate"]:
        out[f"{c}_yoy"] = out[c] - out.groupby("state")[c].shift(52)
    return out


# --- community (static) ------------------------------------------------------
PLACES_MEASURES = {"COPD": "copd", "CASTHMA": "asthma", "DIABETES": "diabetes",
                   "CHD": "heart_disease", "OBESITY": "obesity"}


def community_county() -> pd.DataFrame:
    """County table reused by the Phase 3 risk multiplier."""
    where = "datavaluetypeid='CrdPrv' AND measureid in ('" + "','".join(PLACES_MEASURES) + "')"
    p = fetch.socrata("swc5-untb", name="places_county", select=["locationid", "measureid", "data_value"],
                      where=where, max_age_hours=24 * 30)
    p["v"] = pd.to_numeric(p.data_value, errors="coerce")
    p = p.pivot_table(index="locationid", columns="measureid", values="v").rename(columns=PLACES_MEASURES)
    p.index.name = "fips"
    svi = county_pop()
    s = svi[["FIPS", "ST_ABBR", "COUNTY", "E_TOTPOP", "EP_AGE65", "EP_POV150", "EP_UNINSUR", "EP_NOVEH", "RPL_THEMES"]].rename(
        columns={"FIPS": "fips", "ST_ABBR": "state", "COUNTY": "county", "E_TOTPOP": "pop", "EP_AGE65": "pct_65plus",
                 "EP_POV150": "pct_poverty150", "EP_UNINSUR": "pct_uninsured", "EP_NOVEH": "pct_no_vehicle",
                 "RPL_THEMES": "svi_overall"})
    s = s.replace(-999, np.nan)
    out = s.merge(p.reset_index(), on="fips", how="left")
    out.to_parquet(config.PROCESSED / "community_county.parquet", index=False)
    return out


def community() -> pd.DataFrame:
    c = community_county()
    vals = ["pct_65plus", "pct_poverty150", "pct_uninsured", "pct_no_vehicle", *PLACES_MEASURES.values()]
    w = c[vals].mul(c["pop"], axis=0)
    w["state"], w["pop"] = c.state, c["pop"]
    g = w.groupby("state").sum(min_count=1)
    return g[vals].div(g["pop"], axis=0).add_prefix("comm_").reset_index()


# --- optional groups built by their own scripts --------------------------------
def weather() -> pd.DataFrame | None:
    p = config.PROCESSED / "weather_state_week.parquet"
    return pd.read_parquet(p) if p.exists() else None


def discharge() -> pd.DataFrame | None:
    p = config.PROCESSED / "nursing_home_state_week.parquet"
    if not p.exists():
        return None
    df = pd.read_parquet(p)
    df = df.sort_values(["state", "week"])
    df["nh_residents_yoy"] = df.residents_per_day / df.groupby("state").residents_per_day.shift(52) - 1
    return df[["state", "week", "released", "nurse_hrs_per_resident_day", "agency_share",
               "residents_per_day", "nh_residents_yoy"]]


BUILDERS = {"viruses": viruses, "air": air, "protection": protection, "economy": economy}


def main() -> None:
    for name, fn in BUILDERS.items():
        df = fn()
        df.to_parquet(config.PROCESSED / f"feat_{name}.parquet", index=False)
        cols = [c for c in df.columns if c not in ("state", "week")]
        print(f"features {name}: {len(df):,} rows, {df.state.nunique()} states, "
              f"{df.week.min().date()} to {df.week.max().date()}; {cols}")
    c = community()
    c.to_parquet(config.PROCESSED / "feat_community.parquet", index=False)
    print(f"features community: {len(c)} states (static); {[x for x in c.columns if x != 'state']}")


if __name__ == "__main__":
    main()
