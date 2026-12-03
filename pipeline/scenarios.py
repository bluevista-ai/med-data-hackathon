"""What-if scenarios for the live forecast (main target: respiratory admissions per 100k).

- high_end: plan for the top of the likely range (the default model's 90th
  percentile). We tried rerunning the model with stronger virus signals (or the
  signals from the 2022-23 season), but a tree model pushed past what it has seen
  reads very high levels as a peak about to turn, so those runs were not
  believable and are not shipped.
- snowstorm: the default model rerun with a heavy-snow, very cold week added to the
  weather signals (+30 cm snow, 3 snow days, 3 very cold nights, 8 C colder).
  Weather earns only a small gain in the backtest, so expect a small effect.
- vaccinate_seniors: arithmetic, not the model (vaccination isn't in the default
  model): 10 more percentage points of adults 65+ vaccinated x an assumed 40%
  vaccine effectiveness x expected 65+ flu admissions among the unvaccinated.

Output: app/public/data/scenarios.json
Run: python -m pipeline.scenarios   (after pipeline.model and pipeline.areas)
"""
from __future__ import annotations

import json
from datetime import datetime, timezone

import numpy as np
import pandas as pd

from . import config, model

VE = 0.40          # assumed flu vaccine effectiveness against hospitalization
EXTRA_COVERAGE = 0.10


def _r(v, nd=2):
    return None if v is None or pd.isna(v) else round(float(v), nd)


def main() -> None:
    target = config.MAIN_TARGET
    X, groups = model.build_design(target)
    cols = [c for g in ["season", *model.DEFAULT_GROUPS] for c in groups[g]]
    live = model.live_rows(X)
    allx = model._trainable(X)
    out = {"default": {}, "snowstorm": {}, "high_end": {}}
    live_q = pd.read_parquet(config.PROCESSED / "model_live.parquet")
    live_q = live_q[live_q.target == target]
    for r in live_q.itertuples():
        out["high_end"].setdefault(r.state, [None] * len(config.HORIZONS))[int(r.horizon) - 1] = _r(max(r.y_p90, r.y_pred))
    for h in config.HORIZONS:
        m = model._fit(allx[allx.horizon == h], cols)
        L = live[live.horizon == h].copy()
        base = model._to_level(target, L.assign(z_pred=m.predict(L[cols])), "z_pred")
        # Snowstorm next week.
        S = L.copy()
        for c, add in {"weather__snow_cm": 30, "weather__snow_days": 3, "weather__cold_days": 3,
                       "weather__tmin": -8, "weather__tmax": -8, "weather__snow_cm_3wk": 30,
                       "weather__snow_days_3wk": 3, "weather__cold_days_3wk": 3}.items():
            if c in S:
                S[c] = S[c] + add
        snow = model._to_level(target, S.assign(z_pred=m.predict(S[cols])), "z_pred")
        for name, v in (("default", base), ("snowstorm", snow)):
            for st, val in zip(L.state, v):
                out[name].setdefault(st, [None] * len(config.HORIZONS))[h - 1] = _r(val)

    # Vaccinate 10% more seniors (arithmetic on the outreach estimates).
    t = pd.read_parquet(config.PROCESSED / "targets_state_week.parquet")
    t = t[t.week >= t.week.max() - pd.Timedelta(weeks=3)]
    flu_share = (t.groupby("state").flu_adm_per100k.mean() / t.groupby("state").resp_adm_per100k.mean()).clip(0, 1)
    vax = pd.read_parquet(config.PROCESSED / "feat_protection.parquet").sort_values("week").groupby("state").last()
    cov = (vax.vax_65plus / 100).clip(0.05, 0.95)
    outreach = json.loads((config.APP_DATA / "outreach.json").read_text())["triggers"]["virus"]
    o = pd.DataFrame([{"state": r["state"], "hsa_id": r["hsa_id"], "exp65": r["groups"].get("Adults 65+") or 0}
                      for r in outreach])
    o["flu65"] = o.exp65 * o.state.map(flu_share).fillna(0.5)
    c = o.state.map(cov).fillna(0.45)
    u = 1 - c
    unvax_share = u / (u + c * (1 - VE))           # admissions among the unvaccinated
    o["averted"] = o.flu65 * unvax_share * np.minimum(1, EXTRA_COVERAGE / u) * VE
    vacc = {"assumptions": {"extra_coverage_pts": 10, "vaccine_effectiveness": VE,
                            "note": ("Averted = expected 65+ flu admissions (3 weeks) among the unvaccinated x the share "
                                     "of them newly vaccinated x 40% effectiveness (assumed; CDC estimates vary by season). "
                                     "Counts only listed counties; ignores the 2 weeks vaccines take to work.")},
            "states": {st: {"averted_3wk": _r(g.averted.sum(), 1), "flu65_3wk": _r(g.flu65.sum(), 1),
                            "coverage_65plus": _r(cov.get(st, np.nan) * 100, 1)} for st, g in o.groupby("state")},
            "areas": {str(a): {"averted_3wk": _r(g.averted.sum(), 1), "flu65_3wk": _r(g.flu65.sum(), 1)}
                      for a, g in o.groupby("hsa_id")}}
    res = {"generated_at": datetime.now(timezone.utc).isoformat(timespec="seconds"), "target": target,
           "label": "estimated",
           "notes": {"high_end": "The top of the likely range (90th percentile): plan for a bad version of this season.",
                     "snowstorm": "Heavy snow and a very cold week added to the weather signals.",
                     "vaccinate_seniors": vacc["assumptions"]["note"]},
           "forecast": out, "vaccinate_seniors": vacc}
    (config.APP_DATA / "scenarios.json").write_text(json.dumps(res, separators=(",", ":")))
    for st in config.POLISHED_STATES:
        print(f"scenarios {st}: default {out['default'][st]}, high end {out['high_end'][st]}, "
              f"snowstorm {out['snowstorm'][st]}, vaccinate +10%: {vacc['states'].get(st)}")


if __name__ == "__main__":
    main()
