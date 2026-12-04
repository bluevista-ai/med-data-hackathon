"""Local ER signal from NSSP: % of ER visits for COVID, flu and RSV by area.

NSSP reports by Health Service Area (HSA, `hsa_nci_id`): about 950 groups of
whole counties. Rows are listed per county, but every county in an HSA carries
the same value, so we collapse to one row per HSA per week. These HSAs are the
"areas" used everywhere in the product (forecasts, map zones).

Outputs (data/processed/):
- county_hsa.parquet: county FIPS -> HSA id and name (from the newest week)
- er_hsa_week.parquet: HSA x week, ER % by pathogen (raw and smoothed)
- er_state_week.parquet: state x week, from the dataset's state-wide rows

Run: python -m pipeline.local
"""
from __future__ import annotations

import pandas as pd

from . import config, fetch

SELECT = [
    "week_end", "geography", "county", "fips", "hsa", "hsa_counties", "hsa_nci_id",
    "trend_source",
    "percent_visits_covid", "percent_visits_influenza", "percent_visits_rsv",
    "percent_visits_smoothed_covid", "percent_visits_smoothed_1", "percent_visits_smoothed_rsv",
]
RENAME = {
    "percent_visits_covid": "er_pct_covid",
    "percent_visits_influenza": "er_pct_flu",
    "percent_visits_rsv": "er_pct_rsv",
    "percent_visits_smoothed_covid": "er_pct_covid_smoothed",
    "percent_visits_smoothed_1": "er_pct_flu_smoothed",  # the dataset's name for smoothed flu
    "percent_visits_smoothed_rsv": "er_pct_rsv_smoothed",
}
VALUES = list(RENAME.values())


def load() -> pd.DataFrame:
    df = fetch.socrata(config.DATASETS["nssp_hsa"], name="nssp_hsa", select=SELECT)
    df["week"] = pd.to_datetime(df.pop("week_end"))
    df = df.rename(columns=RENAME)
    for c in VALUES:
        df[c] = pd.to_numeric(df[c], errors="coerce")
    df["er_pct_resp"] = df[["er_pct_covid", "er_pct_flu", "er_pct_rsv"]].sum(axis=1, min_count=1)
    return df


def build(df: pd.DataFrame) -> tuple[pd.DataFrame, pd.DataFrame, pd.DataFrame]:
    state_rows = df["county"].eq("All")
    states = (df[state_rows]
              .rename(columns={"geography": "state_name"})
              [["state_name", "week", *VALUES, "er_pct_resp"]]
              .groupby(["state_name", "week"], as_index=False).mean())

    counties = df[~state_rows & df["hsa_nci_id"].notna()].copy()
    # NSSP drops the leading zero (e.g. "6037" for Los Angeles); pad to 5 digits.
    counties["fips"] = counties["fips"].astype(str).str.split(".").str[0].str.zfill(5)
    latest = counties[counties.week == counties.week.max()]
    county_hsa = (latest[["fips", "county", "geography", "hsa_nci_id", "hsa", "hsa_counties"]]
                  .rename(columns={"geography": "state_name", "hsa": "hsa_name"})
                  .drop_duplicates("fips").sort_values("fips").reset_index(drop=True))

    # Values are identical within an HSA; the mean also absorbs any duplicates.
    hsa = (counties.groupby(["hsa_nci_id", "week"], as_index=False)[[*VALUES, "er_pct_resp"]].mean()
           .merge(county_hsa.drop_duplicates("hsa_nci_id")[["hsa_nci_id", "hsa_name", "state_name"]],
                  on="hsa_nci_id", how="left"))
    return county_hsa, hsa, states


def sanity_check(county_hsa: pd.DataFrame) -> None:
    ut = county_hsa[county_hsa.state_name == "Utah"]
    n = ut.hsa_nci_id.nunique()
    assert 8 <= n <= 14, f"Utah should have about 11 areas, got {n}"
    sj = ut[ut.county == "San Juan"]
    assert len(sj) == 1 and sj.hsa_counties.iloc[0] == "San Juan", "San Juan County should be its own area"
    total = county_hsa.hsa_nci_id.nunique()
    assert 900 <= total <= 1000, f"expected about 950 areas nationally, got {total}"


def main() -> None:
    county_hsa, hsa, states = build(load())
    sanity_check(county_hsa)
    county_hsa.to_parquet(config.PROCESSED / "county_hsa.parquet", index=False)
    hsa.to_parquet(config.PROCESSED / "er_hsa_week.parquet", index=False)
    states.to_parquet(config.PROCESSED / "er_state_week.parquet", index=False)
    ut = county_hsa[county_hsa.state_name == "Utah"].hsa_nci_id.nunique()
    print(f"local ER: {county_hsa.hsa_nci_id.nunique()} areas from {len(county_hsa):,} counties "
          f"({ut} in Utah); {hsa.week.min().date()} to {hsa.week.max().date()}; "
          f"{len(hsa):,} area-weeks. Sanity check passed.")


if __name__ == "__main__":
    main()
