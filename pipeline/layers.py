"""Map layers precomputed for the app: NOAA smoke plumes and AirNow air quality.

- smoke_latest.geojson: the newest NOAA HMS smoke polygons (satellite analysts'
  daily outlines, with density Light / Medium / Heavy)
- smoke_<date>.geojson: the smoke on each past demo day (pipeline.areas.SMOKE_EXAMPLES)
- air.json: AirNow's next-day AQI forecast per reporting area (points)

Radar (RainViewer) and weather warnings (NWS) load live in the browser.

Run: python -m pipeline.layers
"""
from __future__ import annotations

import io
import json
import zipfile
from datetime import datetime, timezone

import geopandas as gpd
import pandas as pd
import requests

from . import areas, config

HMS = "https://satepsanone.nesdis.noaa.gov/pub/FIRE/web/HMS/Smoke_Polygons/Shapefile/{y}/{m}/hms_smoke{ymd}.zip"


def smoke_day(day: pd.Timestamp) -> dict | None:
    r = requests.get(HMS.format(y=day.year, m=f"{day.month:02d}", ymd=day.strftime("%Y%m%d")), timeout=120)
    if r.status_code != 200:
        return None
    tmp = config.RAW / "hms_tmp.zip"
    tmp.write_bytes(r.content)
    g = gpd.read_file(f"zip://{tmp}")
    tmp.unlink()
    if g.empty:
        return {"type": "FeatureCollection", "features": [], "date": day.date().isoformat()}
    g = g.to_crs(4326)
    g["density"] = g.get("Density", "Light")
    g["geometry"] = g.geometry.simplify(0.02, preserve_topology=True)
    gj = json.loads(g[["density", "geometry"]].to_json(drop_id=True))
    gj["date"] = day.date().isoformat()
    return gj


def main() -> None:
    out = config.APP_DATA
    today = pd.Timestamp.now(tz="UTC").normalize().tz_localize(None)
    for back in range(0, 4):
        gj = smoke_day(today - pd.Timedelta(days=back))
        if gj is not None:
            (out / "smoke_latest.geojson").write_text(json.dumps(gj, separators=(",", ":")))
            print(f"layers: smoke {gj['date']}: {len(gj['features'])} plumes")
            break
    for st, (day, _) in areas.SMOKE_EXAMPLES.items():
        gj = smoke_day(pd.Timestamp(day))
        if gj is not None:
            (out / f"smoke_{day}.geojson").write_text(json.dumps(gj, separators=(",", ":")))
            print(f"layers: smoke {day} ({st} example): {len(gj['features'])} plumes")
    fc, url = areas.airnow_forecast()
    pts = [{"name": f"{r.area}, {r.state}", "lat": round(r.lat, 4), "lon": round(r.lon, 4), "aqi": int(r.aqi),
            "valid": r.valid, "param": r.param} for r in fc.itertuples()]
    (out / "air.json").write_text(json.dumps({
        "generated_at": datetime.now(timezone.utc).isoformat(timespec="seconds"), "source": url,
        "label": "observed", "note": "AirNow next-day AQI forecast by reporting area.", "points": pts},
        separators=(",", ":")))
    print(f"layers: air quality forecast for {len(pts):,} reporting areas")


if __name__ == "__main__":
    main()
