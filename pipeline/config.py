"""Shared settings for the Surge Watch pipeline.

Every path, dataset ID and modelling constant lives here so the rest of the
pipeline never hard-codes them. See docs/PLAN.md for why each value was chosen.
"""
from __future__ import annotations

from pathlib import Path

import pandas as pd

# --- Paths -----------------------------------------------------------------
ROOT = Path(__file__).resolve().parent.parent
DATA = ROOT / "data"
RAW = DATA / "raw"            # downloads, ignored by git
INTERIM = DATA / "interim"    # ignored by git
PROCESSED = DATA / "processed"  # ignored by git
REPORTS = ROOT / "reports"    # committed: baseline and model scores
APP_DATA = ROOT / "app" / "public" / "data"  # committed: files the app reads

for _p in (RAW, INTERIM, PROCESSED, REPORTS, APP_DATA):
    _p.mkdir(parents=True, exist_ok=True)

# --- Data sources (all free, no key) ---------------------------------------
CDC_DOMAIN = "data.cdc.gov"
CMS_PROVIDER_API = "https://data.cms.gov/provider-data/api/1/datastore/query"

DATASETS = {
    # NHSN Weekly Hospital Respiratory Data by jurisdiction
    "nhsn_final": "ua7e-t2fy",
    "nhsn_prelim": "mpgq-jmmr",
    # NSSP ER visit share by Health Service Area (weekly) and by state (daily)
    "nssp_hsa": "rdmq-nq56",
    "nssp_daily": "vjzj-u7u8",
    # NWSS wastewater viral activity; measles wastewater
    "wastewater": "atcp-73re",
    "measles_ww": "akvg-8vrb",
    # Flu vaccination coverage by state and age
    "flu_vax": "vh55-3he6",
}
CMS_DATASETS = {
    "hospital_general_info": "xubh-q36u",
}

# --- Geography --------------------------------------------------------------
STATE_NAMES = {
    "AL": "Alabama", "AK": "Alaska", "AZ": "Arizona", "AR": "Arkansas", "CA": "California",
    "CO": "Colorado", "CT": "Connecticut", "DE": "Delaware", "DC": "District of Columbia",
    "FL": "Florida", "GA": "Georgia", "HI": "Hawaii", "ID": "Idaho", "IL": "Illinois",
    "IN": "Indiana", "IA": "Iowa", "KS": "Kansas", "KY": "Kentucky", "LA": "Louisiana",
    "ME": "Maine", "MD": "Maryland", "MA": "Massachusetts", "MI": "Michigan", "MN": "Minnesota",
    "MS": "Mississippi", "MO": "Missouri", "MT": "Montana", "NE": "Nebraska", "NV": "Nevada",
    "NH": "New Hampshire", "NJ": "New Jersey", "NM": "New Mexico", "NY": "New York",
    "NC": "North Carolina", "ND": "North Dakota", "OH": "Ohio", "OK": "Oklahoma", "OR": "Oregon",
    "PA": "Pennsylvania", "RI": "Rhode Island", "SC": "South Carolina", "SD": "South Dakota",
    "TN": "Tennessee", "TX": "Texas", "UT": "Utah", "VT": "Vermont", "VA": "Virginia",
    "WA": "Washington", "WV": "West Virginia", "WI": "Wisconsin", "WY": "Wyoming",
}
STATE_ABBR = {v: k for k, v in STATE_NAMES.items()}
POLISHED_STATES = ["UT", "CA"]  # demo states (decided 2026-12-03)
# NHSN jurisdictions that are not one of the 50 states + DC; kept in the raw
# file, excluded from state-level modelling.
NON_STATE_JURISDICTIONS = {"USA", "Region 1", "Region 2", "Region 3", "Region 4",
                           "Region 5", "Region 6", "Region 7", "Region 8",
                           "Region 9", "Region 10", "AS", "GU", "MP", "PR", "VI"}

# --- Modelling window -------------------------------------------------------
TRAIN_START = pd.Timestamp("2022-10-01")  # ER + wastewater begin; 2020-22 dropped
HORIZONS = [1, 2, 3]                      # weeks ahead
# A respiratory season runs from week 40 to week 20 of the next year.
TEST_SEASONS = {
    "2024-25": (pd.Timestamp("2024-09-29"), pd.Timestamp("2025-05-24")),  # main test
    "2025-26": (pd.Timestamp("2025-09-28"), pd.Timestamp("2026-05-23")),  # second test + replay
}
# Hospital reporting to NHSN was voluntary here; counts collapse, so flag it.
REPORTING_GAP = (pd.Timestamp("2024-05-01"), pd.Timestamp("2024-10-31"))
RETRAIN_EVERY_WEEKS = 4  # monthly retraining in the backtest

# Publication lag in weeks: how long after a week ends its data is public.
# A forecast made at the end of week t can only use data from week t - lag.
PUBLICATION_LAG_WEEKS = {
    "nhsn": 1,
    "nssp": 1,
    "wastewater": 1,
}

# --- Targets ----------------------------------------------------------------
# Main target (toggles are scored on this one).
MAIN_TARGET = "resp_adm_per100k"
TARGETS = ["resp_adm_per100k", "pct_inpt_occ", "pct_icu_occ"]
