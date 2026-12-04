"""Geocode every CMS hospital with the free Census Bureau batch geocoder.

Uses the "geographies" batch endpoint, which returns coordinates *and* the
county FIPS code, so each hospital can be linked to its NSSP Health Service
Area. Addresses the geocoder cannot match fall back to the zip code's center
(handled in export.py). No key needed; up to 10,000 addresses per request, sent
here in chunks of 1,000 in parallel.

Output: data/raw/hospital_geocodes.parquet (cached; delete to redo)
Run: python -m pipeline.geocode
"""
from __future__ import annotations

import csv
import io
from concurrent.futures import ThreadPoolExecutor

import pandas as pd
import requests

from . import config, fetch

URL = "https://geocoding.geo.census.gov/geocoder/geographies/addressbatch"
CHUNK = 1000
OUT = config.RAW / "hospital_geocodes.parquet"
COLS = ["id", "input_address", "match", "match_type", "matched_address", "coords",
        "tiger_line_id", "side", "state_fips", "county_fips", "tract", "block"]


def _batch(rows: pd.DataFrame) -> pd.DataFrame:
    buf = io.StringIO()
    w = csv.writer(buf)
    for r in rows.itertuples():
        w.writerow([r.facility_id, r.address, r.citytown, r.state, r.zip])
    for attempt in range(3):
        try:
            resp = requests.post(
                URL,
                files={"addressFile": ("hospitals.csv", buf.getvalue(), "text/csv")},
                data={"benchmark": "Public_AR_Current", "vintage": "Current_Current"},
                timeout=600,
            )
            resp.raise_for_status()
            break
        except requests.RequestException:
            if attempt == 2:
                raise
    out = pd.read_csv(io.StringIO(resp.text), header=None, names=COLS, dtype=str)
    return out


def main() -> pd.DataFrame:
    if OUT.exists():
        df = pd.read_parquet(OUT)
        print(f"geocodes: cached ({(df.match == 'Match').sum():,} matched) -> {OUT.name}")
        return df
    h = fetch.cms_provider(config.CMS_DATASETS["hospital_general_info"], name="cms_hospitals")
    h["zip"] = h["zip_code"].astype(str).str[:5].str.zfill(5)
    chunks = [h.iloc[i:i + CHUNK] for i in range(0, len(h), CHUNK)]
    with ThreadPoolExecutor(max_workers=len(chunks)) as ex:
        parts = list(ex.map(_batch, chunks))
    df = pd.concat(parts, ignore_index=True)
    lonlat = df["coords"].str.split(",", expand=True)
    df["lon"] = pd.to_numeric(lonlat[0], errors="coerce")
    df["lat"] = pd.to_numeric(lonlat[1], errors="coerce")
    df["county_geoid"] = df["state_fips"].fillna("") + df["county_fips"].fillna("")
    df.loc[df["county_geoid"].str.len() != 5, "county_geoid"] = pd.NA
    df = df[["id", "match", "match_type", "lat", "lon", "county_geoid"]]
    df.to_parquet(OUT, index=False)
    n = (df.match == "Match").sum()
    print(f"geocodes: {n:,} of {len(df):,} hospitals matched ({n / len(df):.0%}) -> {OUT.name}")
    return df


if __name__ == "__main__":
    main()
