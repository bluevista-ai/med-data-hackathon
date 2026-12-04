"""Build the forecast targets from NHSN Weekly Hospital Respiratory Data.

One row per state per week (50 states + DC) with:
- resp_adm_per100k: new flu + COVID + RSV admissions per 100k (main target)
- pct_inpt_occ, pct_icu_occ: inpatient and ICU bed occupancy, %
- age-band respiratory admissions per 100k (for the preventable surge alert)
- hospitals reporting, and a reporting_gap flag (May-Oct 2024)

Final data (ua7e-t2fy) is used for history; preliminary data (mpgq-jmmr) only
for weeks the final file does not have yet.

Run: python -m pipeline.targets
"""
from __future__ import annotations

import pandas as pd

from . import config, fetch

PATHOGENS = {"c19": "covid", "flu": "flu", "rsv": "rsv"}
AGE_BANDS = {  # NHSN column fragment -> our name
    "ped0to4": "0_4",
    "ped5to17": "5_17",
    "adult18to49": "18_49",
    "adult50to64": "50_64",
    "adult65to74": "65_74",
    "adult75plus": "75plus",
}

BASE_COLS = [
    "weekendingdate", "jurisdiction",
    "numinptbeds", "numinptbedsocc", "numicubeds", "numicubedsocc",
    "pctinptbedsocc", "pcticubedsocc", "numinptbedshosprep",
]
COUNT_COLS = [f"totalconf{p}newadm" for p in PATHOGENS]
RATE_COLS = [f"totalconf{p}newadmper100k" for p in PATHOGENS]
AGE_COLS = [f"numconf{p}newadm{a}per100k" for p in PATHOGENS for a in AGE_BANDS]
SELECT = BASE_COLS + COUNT_COLS + RATE_COLS + AGE_COLS


def _load(kind: str) -> pd.DataFrame:
    df = fetch.socrata(config.DATASETS[kind], name=kind, select=SELECT)
    df["weekendingdate"] = pd.to_datetime(df["weekendingdate"])
    for c in df.columns:
        if c not in ("weekendingdate", "jurisdiction"):
            df[c] = pd.to_numeric(df[c], errors="coerce")
    return df


def _sum(df: pd.DataFrame, cols: list[str]) -> pd.Series:
    # NaN only if every part is missing; otherwise treat missing parts as 0.
    return df[cols].sum(axis=1, min_count=1)


def build() -> pd.DataFrame:
    final = _load("nhsn_final")
    prelim = _load("nhsn_prelim")
    newer = prelim[prelim["weekendingdate"] > final["weekendingdate"].max()]
    raw = pd.concat([final.assign(source="final"), newer.assign(source="preliminary")],
                    ignore_index=True)

    states = raw[~raw["jurisdiction"].isin(config.NON_STATE_JURISDICTIONS)].copy()

    out = pd.DataFrame({
        "state": states["jurisdiction"],
        "week": states["weekendingdate"],
        "source": states["source"],
        "pct_inpt_occ": states["pctinptbedsocc"],
        "pct_icu_occ": states["pcticubedsocc"],
        "inpt_beds": states["numinptbeds"],
        "inpt_beds_occ": states["numinptbedsocc"],
        "icu_beds": states["numicubeds"],
        "icu_beds_occ": states["numicubedsocc"],
        "hospitals_reporting": states["numinptbedshosprep"],
        "resp_adm": _sum(states, COUNT_COLS),
        "resp_adm_per100k": _sum(states, RATE_COLS),
    })
    for p, pname in PATHOGENS.items():
        out[f"{pname}_adm_per100k"] = states[f"totalconf{p}newadmper100k"]
    for a, aname in AGE_BANDS.items():
        out[f"resp_adm_{aname}_per100k"] = _sum(
            states, [f"numconf{p}newadm{a}per100k" for p in PATHOGENS])

    gap_start, gap_end = config.REPORTING_GAP
    out["reporting_gap"] = out["week"].between(gap_start, gap_end)
    out["in_training_window"] = out["week"] >= config.TRAIN_START
    out = out.sort_values(["state", "week"]).reset_index(drop=True)
    return out


def sanity_check(df: pd.DataFrame) -> None:
    """Utah, week ending 2026-11-21, checked by hand on 2026-12-02."""
    row = df[(df.state == "UT") & (df.week == "2026-11-21")]
    assert len(row) == 1, "Utah 2026-11-21 missing"
    r = row.iloc[0]
    expected = {"inpt_beds": 6170, "inpt_beds_occ": 4210, "icu_beds_occ": 850}
    for col, val in expected.items():
        assert abs(r[col] - val) / val < 0.02, f"Utah {col}: {r[col]} vs expected {val}"
    n_states = df["state"].nunique()
    assert n_states == 51, f"expected 50 states + DC, got {n_states}: {sorted(df.state.unique())}"


def main() -> pd.DataFrame:
    df = build()
    sanity_check(df)
    path = config.PROCESSED / "targets_state_week.parquet"
    df.to_parquet(path, index=False)
    win = df[df.in_training_window]
    print(f"targets: {len(df):,} rows, {df.state.nunique()} states, "
          f"{df.week.min().date()} to {df.week.max().date()} "
          f"({win.week.nunique()} weeks in the training window) -> {path.name}")
    print("Utah sanity check passed.")
    return df


if __name__ == "__main__":
    main()
