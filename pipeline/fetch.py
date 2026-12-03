"""Download helpers for free public datasets (no keys).

- `socrata(dataset_id)` pages through any data.cdc.gov dataset.
- `cms_provider(dataset_id)` pages through a CMS Provider Data Catalog dataset.

Each download is cached in data/raw/<name>.parquet and skipped if less than
`max_age_hours` old. data/raw/manifest.json records when and how much.
"""
from __future__ import annotations

import json
import time
from datetime import datetime, timezone

import pandas as pd
import requests

from . import config

PAGE = 50_000
HEADERS = {"User-Agent": "surge-watch-hackathon/0.1"}
MANIFEST = config.RAW / "manifest.json"


def _fresh(path, max_age_hours: float) -> bool:
    return path.exists() and (time.time() - path.stat().st_mtime) < max_age_hours * 3600


def _record(name: str, source: str, rows: int) -> None:
    manifest = json.loads(MANIFEST.read_text()) if MANIFEST.exists() else {}
    manifest[name] = {
        "source": source,
        "rows": rows,
        "downloaded_at": datetime.now(timezone.utc).isoformat(timespec="seconds"),
    }
    MANIFEST.write_text(json.dumps(manifest, indent=2, sort_keys=True))


def _get(url: str, params: dict, tries: int = 4, headers: dict | None = HEADERS) -> requests.Response:
    for i in range(tries):
        try:
            r = requests.get(url, params=params, headers=headers, timeout=120)
            r.raise_for_status()
            return r
        except requests.RequestException:
            if i == tries - 1:
                raise
            time.sleep(2 ** i)
    raise RuntimeError("unreachable")


def socrata(dataset_id: str, name: str | None = None, select: list[str] | None = None,
            where: str | None = None, max_age_hours: float = 24) -> pd.DataFrame:
    """Download a whole data.cdc.gov dataset (optionally a subset of columns)."""
    name = name or dataset_id
    path = config.RAW / f"{name}.parquet"
    if _fresh(path, max_age_hours):
        return pd.read_parquet(path)

    url = f"https://{config.CDC_DOMAIN}/resource/{dataset_id}.json"
    frames, offset = [], 0
    while True:
        params = {"$limit": PAGE, "$offset": offset, "$order": ":id"}
        if select:
            params["$select"] = ",".join(select)
        if where:
            params["$where"] = where
        rows = _get(url, params).json()
        if not rows:
            break
        frames.append(pd.DataFrame(rows))
        offset += len(rows)
        if len(rows) < PAGE:
            break
    df = pd.concat(frames, ignore_index=True) if frames else pd.DataFrame()
    df.to_parquet(path, index=False)
    _record(name, f"{config.CDC_DOMAIN}/{dataset_id}", len(df))
    return df


def cms_provider(dataset_id: str, name: str | None = None,
                 max_age_hours: float = 24 * 7) -> pd.DataFrame:
    """Download a whole CMS Provider Data Catalog dataset."""
    name = name or dataset_id
    path = config.RAW / f"{name}.parquet"
    if _fresh(path, max_age_hours):
        return pd.read_parquet(path)

    url = f"{config.CMS_PROVIDER_API}/{dataset_id}/0"
    frames, offset, page = [], 0, 1500
    while True:
        # CMS rejects custom user agents (403), so send the library default.
        js = _get(url, {"limit": page, "offset": offset}, headers=None).json()
        rows = js.get("results", [])
        if not rows:
            break
        frames.append(pd.DataFrame(rows))
        offset += len(rows)
        if len(rows) < page:
            break
    df = pd.concat(frames, ignore_index=True) if frames else pd.DataFrame()
    df.to_parquet(path, index=False)
    _record(name, f"data.cms.gov/provider-data/{dataset_id}", len(df))
    return df
