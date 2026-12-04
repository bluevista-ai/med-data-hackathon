"""Past weather per state from Open-Meteo's historical archive (free, no key).

One point per state (its most populous county), plus extra points for the
polished states (Utah, California), weighted by county population. Daily max
and min temperature, snowfall and precipitation, summed or averaged to weeks
ending Saturday.

Only *past* weather enters the model. Open-Meteo's archive of past forecasts
covers 7 days ahead from 2024 only, too short for our 1-3 week horizons and our
Oct 2022 training start, so forecast weather is used for the daily alerts and
scenarios instead (see docs/PLAN.md).

Output: data/processed/weather_state_week.parquet
Run: python -m pipeline.weather   (paced for Open-Meteo's rate limit, ~5 min)
"""
from __future__ import annotations

import io
import time
import zipfile

import pandas as pd
import requests

from . import config

ARCHIVE = "https://archive-api.open-meteo.com/v1/archive"
GAZ_COUNTIES = ("https://www2.census.gov/geo/docs/maps-data/data/gazetteer/"
                "2024_Gazetteer/2024_Gaz_counties_national.zip")
SVI_COUNTY = "https://svi.cdc.gov/Documents/Data/2022/csv/states_counties/SVI_2022_US_county.csv"
START = "2022-06-01"
DAILY = ["temperature_2m_max", "temperature_2m_min", "snowfall_sum", "precipitation_sum"]
EXTRA_POINTS = {"UT": 4, "CA": 6}  # more points where the demo zooms in
MUST_INCLUDE = ["06075", "49037"]  # San Francisco; San Juan County, UT
OUT = config.PROCESSED / "weather_state_week.parquet"


def county_points() -> pd.DataFrame:
    """County centroids with population (Census gazetteer + SVI 2022)."""
    path = config.RAW / "county_points.parquet"
    if path.exists():
        return pd.read_parquet(path)
    r = requests.get(GAZ_COUNTIES, timeout=120)
    r.raise_for_status()
    with zipfile.ZipFile(io.BytesIO(r.content)) as z:
        g = pd.read_csv(z.open([n for n in z.namelist() if n.endswith(".txt")][0]), sep="\t",
                        dtype={"GEOID": str})
    g.columns = [c.strip() for c in g.columns]
    svi = pd.read_csv(SVI_COUNTY, dtype={"FIPS": str}, usecols=["FIPS", "ST_ABBR", "E_TOTPOP"])
    df = g.rename(columns={"GEOID": "fips", "INTPTLAT": "lat", "INTPTLONG": "lon"})[["fips", "lat", "lon"]]
    df = df.merge(svi.rename(columns={"FIPS": "fips", "ST_ABBR": "state", "E_TOTPOP": "pop"}), on="fips")
    df.to_parquet(path, index=False)
    return df


def pick_points() -> pd.DataFrame:
    c = county_points().sort_values("pop", ascending=False)
    c = c[c.state.isin(set(config.POLISHED_STATES) | set(c.state))]
    n = c.state.map(lambda s: EXTRA_POINTS.get(s, 1))
    c["rank"] = c.groupby("state").cumcount()
    return c[(c["rank"] < n) | c.fips.isin(MUST_INCLUDE)].reset_index(drop=True)


def fetch_points(points: pd.DataFrame, end: str) -> pd.DataFrame:
    frames = []
    for i in range(0, len(points), 8):
        chunk = points.iloc[i:i + 8]
        params = {
            "latitude": ",".join(f"{x:.4f}" for x in chunk.lat),
            "longitude": ",".join(f"{x:.4f}" for x in chunk.lon),
            "start_date": START, "end_date": end,
            "daily": ",".join(DAILY), "timezone": "auto",
        }
        for attempt in range(6):
            r = requests.get(ARCHIVE, params=params, timeout=300)
            if r.status_code == 429:  # rate limited: wait for the minute window
                time.sleep(65)
                continue
            r.raise_for_status()
            break
        js = r.json()
        js = js if isinstance(js, list) else [js]
        for (_, p), j in zip(chunk.iterrows(), js):
            d = pd.DataFrame(j["daily"])
            d["state"], d["fips"], d["pop"] = p.state, p.fips, p["pop"]
            frames.append(d)
        print(f"  weather: {min(i + 8, len(points))}/{len(points)} points", flush=True)
        time.sleep(60)  # stay under the per-minute limit
    return pd.concat(frames, ignore_index=True)


def main() -> None:
    end = (pd.Timestamp.today() - pd.Timedelta(days=6)).date().isoformat()  # archive lags ~5 days
    pts = pick_points()
    raw = config.RAW / "weather_daily.parquet"
    daily = pd.read_parquet(raw) if raw.exists() else fetch_points(pts, end)
    daily.to_parquet(raw, index=False)
    d = daily.rename(columns={"time": "date"})
    d["date"] = pd.to_datetime(d["date"])
    d["week"] = d["date"] + pd.to_timedelta((5 - d["date"].dt.day_of_week) % 7, unit="D")
    d["cold_day"] = (d.temperature_2m_min <= -10).astype(float)   # very cold night
    d["hot_day"] = (d.temperature_2m_max >= 35).astype(float)     # hot day
    d["snow_day"] = (d.snowfall_sum >= 2.5).astype(float)         # 1 inch or more
    wk = d.groupby(["state", "fips", "week"]).agg(
        tmax=("temperature_2m_max", "mean"), tmin=("temperature_2m_min", "mean"),
        snow_cm=("snowfall_sum", "sum"), precip_mm=("precipitation_sum", "sum"),
        cold_days=("cold_day", "sum"), hot_days=("hot_day", "sum"), snow_days=("snow_day", "sum"),
        pop=("pop", "first"), n_days=("date", "count")).reset_index()
    wk = wk[wk.n_days == 7]  # complete weeks only
    vals = ["tmax", "tmin", "snow_cm", "precip_mm", "cold_days", "hot_days", "snow_days"]
    w = wk[vals].mul(wk["pop"], axis=0)
    w[["state", "week"]] = wk[["state", "week"]]
    w["pop"] = wk["pop"]
    agg = w.groupby(["state", "week"]).sum()
    out = agg[vals].div(agg["pop"], axis=0).reset_index()
    out.to_parquet(OUT, index=False)
    print(f"weather: {len(out):,} state-weeks, {out.week.min().date()} to {out.week.max().date()} -> {OUT.name}")


if __name__ == "__main__":
    main()
