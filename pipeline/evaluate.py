"""Backtest harness and the two baselines every model must beat.

Timing rule (the "fair backtest"): a forecast is issued at the end of week t.
Because hospital data is published about a week late, the newest week we know
is t - lag. We forecast weeks t + 1, t + 2, t + 3. So a "1 week ahead" forecast
is really 2 weeks past the latest data, which is what a hospital faces live.

Baselines:
- carry_forward: the latest known value, y(t - lag)
- same_week_last_year: y(target week - 52 weeks), always known in time

Scoring: mean absolute error (MAE) by target, horizon, test season and scope
(all states, Utah, California). Target weeks inside the 2024 reporting gap are
scored separately. Any model's predictions in the same long format can be
passed to `score()`, so Phase 2 models are compared on exactly this test.

Run: python -m pipeline.evaluate
"""
from __future__ import annotations

import json
from datetime import datetime, timezone

import numpy as np
import pandas as pd

from . import config

LAG = config.PUBLICATION_LAG_WEEKS["nhsn"]
BASELINES = ["carry_forward", "same_week_last_year"]


def load_targets() -> pd.DataFrame:
    return pd.read_parquet(config.PROCESSED / "targets_state_week.parquet")


def season_of(week: pd.Series) -> pd.Series:
    out = pd.Series(pd.NA, index=week.index, dtype="object")
    for name, (start, end) in config.TEST_SEASONS.items():
        out[week.between(start, end)] = name
    return out


def wide(df: pd.DataFrame, target: str) -> pd.DataFrame:
    """Week x state matrix on a regular weekly (Saturday) index."""
    w = df.pivot(index="week", columns="state", values=target).sort_index()
    full = pd.date_range(w.index.min(), w.index.max(), freq="7D")
    return w.reindex(full)


def baseline_predictions(df: pd.DataFrame, target: str) -> pd.DataFrame:
    """Long table: state, origin, horizon, target_week, y_true, model, y_pred."""
    w = wide(df, target)
    parts = []
    for h in config.HORIZONS:
        y_true = w.shift(-h)
        preds = {
            "carry_forward": w.shift(LAG),
            "same_week_last_year": w.shift(52 - h),
        }
        for model, p in preds.items():
            long = pd.DataFrame({
                "y_true": y_true.stack(future_stack=True),
                "y_pred": p.stack(future_stack=True),
            }).reset_index()
            long.columns = ["origin", "state", "y_true", "y_pred"]
            long["horizon"] = h
            long["model"] = model
            parts.append(long)
    out = pd.concat(parts, ignore_index=True)
    out["target"] = target
    out["target_week"] = out["origin"] + pd.to_timedelta(7 * out["horizon"], unit="D")
    return out


def tag(preds: pd.DataFrame) -> pd.DataFrame:
    preds = preds.copy()
    preds["season"] = season_of(preds["target_week"])
    g0, g1 = config.REPORTING_GAP
    preds["reporting_gap"] = preds["target_week"].between(g0, g1)
    return preds.dropna(subset=["season", "y_true", "y_pred"])


def score(preds: pd.DataFrame) -> pd.DataFrame:
    """MAE by target, horizon, season, scope and model (reporting-gap weeks apart)."""
    preds = tag(preds)
    scopes = {"US (all states)": preds,
              **{s: preds[preds.state == s] for s in config.POLISHED_STATES}}
    rows = []
    for scope, d in scopes.items():
        d = d.assign(err=(d.y_true - d.y_pred).abs())
        g = d.groupby(["target", "horizon", "season", "reporting_gap", "model"])
        res = g["err"].mean().rename("mae").to_frame()
        res["n"] = g.size()
        res["mean_actual"] = g["y_true"].mean()
        res = res.reset_index()
        res["scope"] = scope
        rows.append(res)
    return pd.concat(rows, ignore_index=True)


def _md_table(scores: pd.DataFrame, target: str) -> str:
    d = scores[(scores.target == target) & (~scores.reporting_gap)]
    piv = d.pivot_table(index=["scope", "season", "horizon"], columns="model",
                        values="mae").reset_index()
    piv["better baseline"] = piv[BASELINES].idxmin(axis=1).str.replace("_", " ")
    order = ["US (all states)"] + config.POLISHED_STATES
    piv["scope"] = pd.Categorical(piv["scope"], order, ordered=True)
    piv = piv.sort_values(["scope", "season", "horizon"])
    lines = ["| Scope | Season | Weeks ahead | Carry forward | Same week last year | Better |",
             "|---|---|---|---|---|---|"]
    for _, r in piv.iterrows():
        lines.append(f"| {r.scope} | {r.season} | {r.horizon} | {r.carry_forward:.2f} | "
                     f"{r.same_week_last_year:.2f} | {r['better baseline']} |")
    return "\n".join(lines)


def main() -> pd.DataFrame:
    df = load_targets()
    df = df[df.week >= config.TRAIN_START - pd.Timedelta(weeks=60)]  # keep a year of lookback
    preds = pd.concat([baseline_predictions(df, t) for t in config.TARGETS],
                      ignore_index=True)
    preds.to_parquet(config.PROCESSED / "baseline_predictions.parquet", index=False)
    scores = score(preds)

    generated = datetime.now(timezone.utc).isoformat(timespec="seconds")
    (config.REPORTS / "baselines.json").write_text(json.dumps({
        "generated_at": generated,
        "timing": f"forecast issued end of week t; latest data known is week t-{LAG}; "
                  "horizon h = target week t+h",
        "scores": scores.replace({np.nan: None}).to_dict(orient="records"),
    }, indent=1, default=str))

    names = {"resp_adm_per100k": "Respiratory admissions per 100k (main target)",
             "pct_inpt_occ": "Inpatient bed occupancy, %",
             "pct_icu_occ": "ICU bed occupancy, %"}
    md = [f"# Baseline scores\n",
          f"Generated {generated} by `python -m pipeline.evaluate`.\n",
          "Mean absolute error (lower is better) of the two simple baselines on the "
          "held-out seasons. Forecasts are issued at the end of a week using only "
          f"data published by then (hospital data lags {LAG} week), so \"1 week ahead\" "
          "is 2 weeks past the newest data. Weeks in the 2024 reporting gap are "
          "excluded here. Every model is scored on this same test.\n"]
    for t in config.TARGETS:
        md += [f"## {names[t]}\n", _md_table(scores, t), ""]
    (config.REPORTS / "baselines.md").write_text("\n".join(md))
    print(f"baselines: {len(preds):,} predictions scored -> reports/baselines.md")
    return scores


if __name__ == "__main__":
    main()
