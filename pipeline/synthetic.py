"""Synthetic hospital data for the Intermountain demo network (clearly labeled simulated).

What a hospital would supply from its own systems, which we don't have, is
simulated here: patients (as from an EHR) and nurse rosters (as from a
staffing system). Everything else stays real: each hospital's forecast, beds,
ER volume band, area health rates and zip codes come from the public-data
pipeline.

- Patients: 150 per hospital. Age mix typical of hospital patients; conditions
  drawn from the hospital area's real PLACES rates (CDC), adjusted for age;
  zip codes from the area; last visit and preferred contact. Names, phones and
  emails are made up (555 numbers, example.com).
- Nurses: ER, ICU and medical-surgical units, sized from the hospital's real
  bed count and ER volume, on a 14-day schedule of 12-hour day and night shifts.
- Staffing need per shift = base staffing + the forecast's extra occupied beds
  divided by patients per nurse (California Title 22 ratios), so red gaps come
  from the real forecast.
- A float and travel pool to fill gaps.

Seeded, so every run gives the same data. Output: app/public/data/network.json
Run: python -m pipeline.synthetic   (after pipeline.areas)
"""
from __future__ import annotations

import json
import math
import random
from datetime import date, timedelta

import numpy as np
import pandas as pd

from . import areas, config

NETWORK = "Intermountain Health"
HOSPITALS = {  # CMS ID -> short label and why it's in the demo
    "460010": ("Intermountain Medical Center", "Murray, UT: Salt Lake valley, winter inversions"),
    "460001": ("Utah Valley Hospital", "Provo, UT: Utah County"),
    "460021": ("St. George Regional Hospital", "St. George, UT: southern Utah desert"),
    "060009": ("Lutheran Hospital", "Wheat Ridge, CO: Denver metro"),
    "270049": ("St. Vincent Regional Hospital", "Billings, MT: northern plains, cold and snow"),
    # Added later; kept after the first five so the shared random stream leaves those five unchanged.
    "460004": ("McKay-Dee Hospital", "Ogden, UT: northern Wasatch Front"),
    "460015": ("Logan Regional Hospital", "Logan, UT: Cache Valley, deep winter inversions"),
    "060023": ("St. Mary's Regional Hospital", "Grand Junction, CO: Western Slope"),
}
STATE_ORDER = {"UT": 0, "CO": 1, "MT": 2}  # sidebar order: by state, then north to south
N_PATIENTS = 150
START = date(2026, 12, 6)   # Sunday; first day of the 14-day schedule
DAYS = 14
RATIO = {"ER": 4, "ICU": 2, "Med-Surg": 5}   # patients per RN (California Title 22)
SEED = 2026

FIRST = ("James Mary Robert Patricia John Jennifer Michael Linda David Elizabeth William Barbara Richard Susan "
         "Joseph Jessica Thomas Sarah Christopher Karen Daniel Lisa Matthew Nancy Anthony Betty Mark Sandra Donald "
         "Ashley Steven Kimberly Andrew Emily Joshua Donna Kenneth Michelle Kevin Carol Brian Amanda George Melissa "
         "Timothy Deborah Ronald Stephanie Jason Rebecca Edward Sharon Jeffrey Laura Ryan Cynthia Jacob Amy Gary "
         "Kathleen Nicholas Angela Eric Shirley Jonathan Brenda Stephen Emma Larry Anna Justin Pamela Scott Nicole "
         "Brandon Samantha Benjamin Katherine Samuel Christine Gregory Helen Alexander Debra Patrick Rachel Frank "
         "Carolyn Raymond Janet Jack Maria Dennis Olivia Jerry Heather Tyler Diane Aaron Julie Jose Joyce Adam "
         "Victoria Nathan Ruth Henry Virginia Zachary Lauren Douglas Kelly Peter Christina Kyle Joan Noah Evelyn "
         "Ethan Judith Jeremy Andrea Walter Hannah Christian Megan Keith Cheryl Roger Jacqueline Terry Martha "
         "Austin Madison Sean Teresa Gerald Gloria Carl Sara Harold Janice Dylan Ann Arthur Kathryn Lawrence Abigail "
         "Jordan Sophia Jesse Frances Bryan Jean Billy Alice Bruce Judy Gabriel Isabella Joe Julia Logan Grace").split()
LAST = ("Smith Johnson Williams Brown Jones Garcia Miller Davis Rodriguez Martinez Hernandez Lopez Gonzalez Wilson "
        "Anderson Thomas Taylor Moore Jackson Martin Lee Perez Thompson White Harris Sanchez Clark Ramirez Lewis "
        "Robinson Walker Young Allen King Wright Scott Torres Nguyen Hill Flores Green Adams Nelson Baker Hall "
        "Rivera Campbell Mitchell Carter Roberts Gomez Phillips Evans Turner Diaz Parker Cruz Edwards Collins Reyes "
        "Stewart Morris Morales Murphy Cook Rogers Gutierrez Ortiz Morgan Cooper Peterson Bailey Reed Kelly Howard "
        "Ramos Kim Cox Ward Richardson Watson Brooks Chavez Wood James Bennett Gray Mendoza Ruiz Hughes Price "
        "Alvarez Castillo Sanders Patel Myers Long Ross Foster Jimenez Powell Jenkins Perry Russell Sullivan Bell "
        "Coleman Butler Henderson Barnes Fisher Vasquez Simmons Romero Jordan Patterson Alexander Hamilton Graham "
        "Reynolds Griffin Wallace Moreno West Cole Hayes Bryant Herrera Gibson Ellis Tran Medina Aguilar Stevens "
        "Murray Ford Castro Marshall Owens Harrison Fernandez McDonald Woods Washington Kennedy Wells Vargas Henry "
        "Chen Freeman Webb Tucker Guzman Burns Crawford Olson Simpson Porter Hunter Gordon Mendez Silva Shaw Snyder "
        "Mason Dixon Munoz Hunt Hicks Holmes Palmer Wagner Black Robertson Boyd Rose Stone Salazar Fox Warren Mills "
        "Meyer Rice Schmidt Garza Daniels Ferguson Nichols Stephens Soto Weaver Ryan Gardner Payne Grant Dunn").split()

# Age mix of hospital patients (bands: label, low, high, share).
AGE_BANDS = [("0-4", 0, 4, 0.07), ("5-17", 5, 17, 0.07), ("18-49", 18, 49, 0.24),
             ("50-64", 50, 64, 0.22), ("65-74", 65, 74, 0.19), ("75+", 75, 95, 0.21)]
# How each condition's rate scales with age vs the adult average (assumed).
AGE_MULT = {
    "asthma": {"0-4": 0.8, "5-17": 1.1, "18-49": 1.0, "50-64": 1.0, "65-74": 0.9, "75+": 0.9},
    "copd": {"0-4": 0.0, "5-17": 0.0, "18-49": 0.3, "50-64": 1.3, "65-74": 2.0, "75+": 2.4},
    "diabetes": {"0-4": 0.0, "5-17": 0.05, "18-49": 0.4, "50-64": 1.5, "65-74": 2.1, "75+": 2.1},
    "heart_disease": {"0-4": 0.0, "5-17": 0.0, "18-49": 0.2, "50-64": 1.1, "65-74": 2.4, "75+": 3.5},
}
HOSPITAL_PATIENT_UPLIFT = 1.4  # people who use a hospital are sicker than the average resident (assumed)


def _area_rates(hsa_id: str) -> tuple[dict, list[str], list[float], str]:
    ch = pd.read_parquet(config.PROCESSED / "county_hsa.parquet")
    counties = ch[ch.hsa_nci_id == hsa_id]
    cc = pd.read_parquet(config.PROCESSED / "community_county.parquet")
    cc = cc[cc.fips.isin(counties.fips)]
    w = cc["pop"] / cc["pop"].sum()
    rates = {k: float((cc[k] * w).sum()) / 100 for k in ("asthma", "copd", "diabetes", "heart_disease")}
    zbc = areas.zips_by_county()
    zips, weights = [], []
    for r in cc.itertuples():
        z = zbc.get(r.fips, [])
        zips += z
        weights += [r.pop / max(1, len(z))] * len(z)
    return rates, zips, weights, counties.hsa_name.iloc[0] if len(counties) else ""


def _patients(rng: random.Random, hid: str, rates: dict, zips: list[str], weights: list[float]) -> list[dict]:
    out = []
    shares = [b[3] for b in AGE_BANDS]
    for i in range(N_PATIENTS):
        band = rng.choices(AGE_BANDS, weights=shares)[0]
        age = rng.randint(band[1], band[2])
        conds = [c for c, base in rates.items()
                 if rng.random() < min(0.9, base * AGE_MULT[c][band[0]] * HOSPITAL_PATIENT_UPLIFT)]
        first, last = rng.choice(FIRST), rng.choice(LAST)
        contact = rng.choices(["SMS", "Email"], weights=[0.65, 0.35])[0]
        out.append({
            "id": f"{hid}-{i + 1:03d}",
            "name": f"{first} {last}",
            "age": age, "age_band": band[0], "sex": rng.choice(["F", "M"]),
            "zip": rng.choices(zips, weights=weights)[0] if zips else None,
            "conditions": conds,
            "last_visit_days": rng.randint(7, 540),
            "contact": contact,
            "phone": f"(555) 01{rng.randint(0, 99):02d}-{rng.randint(1000, 9999)}",
            "email": f"{first.lower()}.{last.lower()}{rng.randint(1, 99)}@example.com",
        })
    return out


def _flags(p: dict, surge: bool) -> list[dict]:
    """Why a patient might need outreach now. Plain language, non-invasive."""
    f = []
    chronic = set(p["conditions"])
    high_risk = (p["age"] >= 75 or p["age"] < 2 or (p["age"] >= 65 and chronic)
                 or (len(chronic) >= 2 and p["age"] >= 50) or ("copd" in chronic))
    if surge and high_risk:
        f.append({"type": "virus", "label": "Flu/RSV surge coming", "detail": "Offer a flu shot or a check-in visit"})
    if chronic & {"asthma", "copd"}:
        f.append({"type": "air", "label": "Breathing condition", "detail": "Reach out if air quality turns bad"})
    if chronic and p["last_visit_days"] > 270:
        f.append({"type": "followup", "label": "Follow-up overdue", "detail": f"Last visit {p['last_visit_days']} days ago"})
    return f


def _roster(rng: random.Random, hid: str, beds: float, occ: float, er_visits_day: float) -> tuple[dict, list[dict]]:
    """Base nurses per shift by unit, and staff nurses with 14-day schedules covering that base."""
    icu_beds = max(4, round(beds * 0.12))
    ms_beds = max(10, beds - icu_beds)
    base = {
        # ER: visits per 12-hour shift / ~4 patients per nurse at a time, with turnover (assumed).
        "ER": max(3, round(er_visits_day / 2 / 4)),
        "ICU": max(2, math.ceil(icu_beds * occ / RATIO["ICU"])),
        "Med-Surg": max(3, math.ceil(ms_beds * occ / RATIO["Med-Surg"])),
    }
    nurses = []
    for unit, need in base.items():
        for half in ("day", "night"):
            # Real schedules carry some buffer: 0-3 extra nurses on a shift, more on weekdays.
            target = [need + rng.choice([0, 1, 1, 2, 2, 3]) + (1 if d % 7 in (1, 2) and need > 10 else 0)
                      for d in range(DAYS)]
            n = math.ceil(max(target) * DAYS / 6) + 2  # each nurse works 3 shifts a week
            group = []
            for k in range(n):
                first, last = rng.choice(FIRST), rng.choice(LAST)
                group.append({"id": f"{hid}-{unit[:2].upper()}{half[0].upper()}{k + 1:02d}", "name": f"{first} {last}",
                              "unit": unit, "shift": half, "shifts": []})
            # Greedy: each day, pick the nurses with the fewest shifts that week.
            for d in range(DAYS):
                week = d // 7
                free = [x for x in group if sum(1 for s_ in x["shifts"] if s_ // 7 == week) < 3]
                free.sort(key=lambda x: (sum(1 for s_ in x["shifts"] if s_ // 7 == week), rng.random()))
                for x in free[:target[d]]:
                    x["shifts"].append(d)
            nurses += group
    # Real-life slippage: a few shifts dropped (sick calls, vacations).
    for nurse in nurses:
        if nurse["shifts"] and rng.random() < 0.04:
            nurse["shifts"].remove(rng.choice(nurse["shifts"]))
    return base, nurses


def _pool(rng: random.Random, hid: str, rates: dict) -> list[dict]:
    pool = []
    for k in range(12):
        first, last = rng.choice(FIRST), rng.choice(LAST)
        kind = "Float (internal)" if k < 6 else "Travel (agency)"
        pool.append({"id": f"{hid}-P{k + 1:02d}", "name": f"{first} {last}", "kind": kind,
                     "units": rng.sample(["ER", "ICU", "Med-Surg"], k=rng.choice([1, 2, 3])),
                     "rate": rates["staff_rn"] * (1.15 if k < 6 else 1) if k < 6 else rates["agency_rn"],
                     "available": sorted(rng.sample(range(DAYS), k=rng.randint(5, 10)))})
    return pool


def main() -> None:
    rng = random.Random(SEED)
    hf = json.loads((config.APP_DATA / "hospital_forecast.json").read_text())["hospitals"]
    hosp = {h["id"]: h for h in json.loads((config.APP_DATA / "hospitals.json").read_text())["hospitals"]}
    area_fc = json.loads((config.APP_DATA / "forecast_area.json").read_text())["areas"]
    staff = json.loads((config.APP_DATA / "staffing_defaults.json").read_text())
    rates = staff["hourly_rate_usd"]
    days = [(START + timedelta(days=d)).isoformat() for d in range(DAYS)]
    out = {"generated_at": pd.Timestamp.now(tz="UTC").isoformat(timespec="seconds"), "network": NETWORK,
           "label": "simulated",
           "note": ("Patients and nurse rosters are simulated (made-up names, 555 phone numbers, example.com "
                    "emails), standing in for what a hospital's own EHR and staffing system would supply. Their "
                    "conditions follow each area's real CDC PLACES rates. Forecasts, beds, ER volume and areas are "
                    "real public data."),
           "days": days, "ratio": RATIO, "hospitals": []}
    for hid, (short, why) in HOSPITALS.items():
        h, n = hosp[hid], hf.get(hid, {})
        beds = n.get("beds") or 200
        occ = (n.get("occ_pct_latest") or 70) / 100
        area = area_fc.get(str(h["hsa_id"]), {})
        rates_area, zips, weights, hsa_name = _area_rates(str(h["hsa_id"]))
        er_day = areas.EDV_VISITS.get(n.get("ed_volume_band") or "medium", 30_000) / 365
        base, nurses = _roster(rng, hid, beds, occ, er_day)
        pool = _pool(rng, hid, {k: v or 0 for k, v in rates.items()})
        # Need per shift: base + forecast extra beds split across units, + ER growth with the area forecast.
        extra = n.get("extra_beds") or [0, 0, 0]
        growth = [(area.get("forecast") or [None] * 3)[k] / area["latest"] if area.get("latest") and (area.get("forecast") or [None])[k] else 1
                  for k in range(3)]
        resp_share = min(0.3, (n.get("resp_er_visits_week") or 0) / max(1.0, er_day * 7)) or 0.05
        need = {}
        for unit in base:
            need[unit] = []
            for d in range(DAYS):
                k = min(2, d // 7)  # week 1 uses the 1-week forecast, week 2 the 2-week forecast
                eb = max(0.0, extra[k] or 0)
                add = {"Med-Surg": eb * 0.85 / RATIO["Med-Surg"], "ICU": eb * 0.15 / RATIO["ICU"],
                       # Respiratory visits are a small share of all ER visits, so scale by it.
                       "ER": base["ER"] * resp_share * max(0.0, growth[k] - 1)}[unit]
                need[unit].append(int(base[unit] + math.ceil(add - 0.25)))
        patients = _patients(rng, hid, rates_area, zips, weights)
        surge = bool(area.get("latest") and area.get("forecast") and area["forecast"][1]
                     and area["forecast"][1] / area["latest"] > 1.15)
        for p in patients:
            p["flags"] = _flags(p, surge)
            p["priority"] = (2 * any(f["type"] == "virus" for f in p["flags"]) + any(f["type"] == "followup" for f in p["flags"])
                             + len(p["conditions"]) * 0.5 + (p["age"] >= 75) + (p["age"] < 5))
        patients.sort(key=lambda p: -p["priority"])
        out["hospitals"].append({
            "id": hid, "name": short, "full_name": h["name"], "city": h["city"], "state": h["state"], "why": why,
            "lat": h.get("lat"), "lon": h.get("lon"),
            "hsa_id": h["hsa_id"], "area": hsa_name, "beds": beds, "ed_volume_band": n.get("ed_volume_band"),
            "occ_pct_latest": n.get("occ_pct_latest"), "occ_pct": n.get("occ_pct"), "extra_beds": extra,
            "resp_adm_week": n.get("resp_adm_week"), "resp_adm_week_latest": n.get("resp_adm_week_latest"),
            "area_latest": area.get("latest"), "area_forecast": area.get("forecast"), "surge": surge,
            "area_rates": {k: round(v * 100, 1) for k, v in rates_area.items()},
            "base_per_shift": base, "need_per_shift": need, "nurses": nurses, "pool": pool, "patients": patients,
        })
        gaps = sum(max(0, need[u][d] - sum(1 for x in nurses if x["unit"] == u and x["shift"] == s and d in x["shifts"]))
                   for u in base for d in range(DAYS) for s in ("day", "night"))
        print(f"synthetic {short}: {len(patients)} patients ({sum(bool(p['flags']) for p in patients)} flagged), "
              f"{len(nurses)} nurses, base/shift {base}, open shift slots over 14 days: {gaps}, surge={surge}")
    out["hospitals"].sort(key=lambda x: (STATE_ORDER.get(x["state"], 9), -(x["lat"] or 0)))
    path = config.APP_DATA / "network.json"
    path.write_text(json.dumps(out, separators=(",", ":")))
    print(f"synthetic: -> {path.name} ({path.stat().st_size / 1024:,.0f} KB)")


if __name__ == "__main__":
    main()
