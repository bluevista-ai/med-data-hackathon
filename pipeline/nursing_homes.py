"""Discharge pressure: CMS Payroll-Based Journal daily nurse staffing.

Every US nursing home reports daily resident census and nurse hours, with
agency (contract) hours split out. Low staffing or heavy agency use means
nursing homes accept fewer hospital discharges, so beds stay full.

Each quarterly CSV (~1.3M rows) is streamed, summed to state x week, and then
deleted. The CMS catalog tells us when each quarter was *released*; features
use a quarter only from its release date, so the backtest stays fair.

Output: data/processed/nursing_home_state_week.parquet
Run: python -m pipeline.nursing_homes   (downloads ~16 files; run in background)
"""
from __future__ import annotations

import re

import pandas as pd
import requests

from . import config

CATALOG = "https://data.cms.gov/data.json"
TITLE = "Payroll Based Journal Daily Nurse Staffing"
FIRST_QUARTER = "2022-07-01"  # covers the Oct 2022 training start with a lookback
OUT = config.PROCESSED / "nursing_home_state_week.parquet"
PARTS = config.INTERIM / "pbj"
USE = ["STATE", "WorkDate", "MDScensus",
       "Hrs_RN", "Hrs_RN_ctr", "Hrs_LPN", "Hrs_LPN_ctr", "Hrs_CNA", "Hrs_CNA_ctr"]


def quarters() -> pd.DataFrame:
    cat = requests.get(CATALOG, timeout=120).json()
    rows = []
    for ds in cat["dataset"]:
        if not ds["title"].startswith(TITLE):
            continue
        for d in ds["distribution"]:
            url = d.get("downloadURL") or ""
            m = re.search(r"CY(\d{4})Q(\d)\.csv$", url)
            r = re.search(r"/files/(\d{4})-(\d{2})/", url)
            if m and r:
                q_start = pd.Timestamp(int(m.group(1)), 3 * int(m.group(2)) - 2, 1)
                # Files sit in a YYYY-MM folder when published; treat the end of
                # that month as the date the quarter became public.
                released = pd.Timestamp(int(r.group(1)), int(r.group(2)), 1) + pd.offsets.MonthEnd(0)
                rows.append({"quarter": f"{m.group(1)}Q{m.group(2)}", "start": q_start,
                             "released": released, "url": url})
    q = pd.DataFrame(rows).drop_duplicates("quarter").sort_values("start")
    return q[q.start >= FIRST_QUARTER].reset_index(drop=True)


def summarize(url: str) -> pd.DataFrame:
    parts = []
    with requests.get(url, stream=True, timeout=600) as r:
        r.raise_for_status()
        r.raw.decode_content = True
        for chunk in pd.read_csv(r.raw, usecols=USE, chunksize=400_000,
                                 dtype={"STATE": str, "WorkDate": str}, encoding="latin-1"):
            chunk["date"] = pd.to_datetime(chunk["WorkDate"], format="%Y%m%d")
            parts.append(chunk.drop(columns="WorkDate").groupby(["STATE", "date"]).sum())
    day = pd.concat(parts).groupby(level=[0, 1]).sum().reset_index()
    # Week ending Saturday, to match the hospital data.
    day["week"] = day["date"] + pd.to_timedelta((5 - day["date"].dt.day_of_week) % 7, unit="D")
    wk = day.groupby(["STATE", "week"]).agg(
        census=("MDScensus", "mean"),  # average residents per day
        **{c: (c, "sum") for c in USE[3:]},
        resident_days=("MDScensus", "sum"),
    ).reset_index().rename(columns={"STATE": "state"})
    return wk


def main() -> None:
    PARTS.mkdir(parents=True, exist_ok=True)
    q = quarters()
    print(f"nursing homes: {len(q)} quarters, {q.quarter.iloc[0]} to {q.quarter.iloc[-1]}")
    frames = []
    for row in q.itertuples():
        part = PARTS / f"{row.quarter}.parquet"
        if not part.exists():
            wk = summarize(row.url)
            wk["quarter"], wk["released"] = row.quarter, row.released
            wk.to_parquet(part, index=False)
            print(f"  {row.quarter}: {len(wk):,} state-weeks (released {row.released.date()})", flush=True)
        frames.append(pd.read_parquet(part))
    df = pd.concat(frames, ignore_index=True)
    # A week split across two quarters: combine its parts.
    hrs = [c for c in USE[3:]]
    df = (df.groupby(["state", "week"])
            .agg(resident_days=("resident_days", "sum"), released=("released", "max"),
                 **{c: (c, "sum") for c in hrs}).reset_index())
    df["nurse_hrs_per_resident_day"] = (df.Hrs_RN + df.Hrs_LPN + df.Hrs_CNA) / df.resident_days
    df["agency_share"] = (df.Hrs_RN_ctr + df.Hrs_LPN_ctr + df.Hrs_CNA_ctr) / (df.Hrs_RN + df.Hrs_LPN + df.Hrs_CNA)
    df["residents_per_day"] = df.resident_days / 7
    df.to_parquet(OUT, index=False)
    print(f"nursing homes: {len(df):,} state-weeks -> {OUT.name}")


if __name__ == "__main__":
    main()
