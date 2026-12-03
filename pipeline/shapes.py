"""County shapes for the map: Census 1:20m cartographic boundaries.

Each county carries its CDC Health Service Area id and its risk multiplier, so
the app can outline a claimed hospital's area and shade community risk.

Output: app/public/data/counties.geojson
Run: python -m pipeline.shapes   (after pipeline.areas)
"""
from __future__ import annotations

import json

import geopandas as gpd
import pandas as pd

from . import config

URL = "https://www2.census.gov/geo/tiger/GENZ2023/shp/cb_2023_us_county_20m.zip"


def main() -> None:
    raw = config.RAW / "cb_2023_us_county_20m.zip"
    if not raw.exists():
        import requests
        r = requests.get(URL, timeout=300)
        r.raise_for_status()
        raw.write_bytes(r.content)
    g = gpd.read_file(f"zip://{raw}")[["GEOID", "NAME", "STUSPS", "geometry"]].rename(
        columns={"GEOID": "fips", "NAME": "name", "STUSPS": "state"})
    g = g[g.state.isin(config.STATE_NAMES)].to_crs(4326)
    ch = pd.read_parquet(config.PROCESSED / "county_hsa.parquet")[["fips", "hsa_nci_id"]]
    risk = pd.read_parquet(config.PROCESSED / "county_risk.parquet")[["fips", "risk_multiplier"]]
    g = g.merge(ch, on="fips", how="left").merge(risk, on="fips", how="left")
    g["geometry"] = g.geometry.simplify(0.01, preserve_topology=True)
    g["risk_multiplier"] = g.risk_multiplier.round(2)
    gj = json.loads(g.rename(columns={"hsa_nci_id": "hsa"}).to_json(drop_id=True))
    # Round coordinates to ~100 m to keep the file small.
    def rnd(c):
        return [rnd(x) for x in c] if isinstance(c[0], list) else [round(c[0], 3), round(c[1], 3)]
    for f in gj["features"]:
        f["geometry"]["coordinates"] = rnd(f["geometry"]["coordinates"])
        f["properties"] = {k: v for k, v in f["properties"].items() if v is not None}
    path = config.APP_DATA / "counties.geojson"
    path.write_text(json.dumps(gj, separators=(",", ":")))
    print(f"shapes: {len(gj['features']):,} counties -> {path.name} ({path.stat().st_size / 1024:,.0f} KB)")


if __name__ == "__main__":
    main()
