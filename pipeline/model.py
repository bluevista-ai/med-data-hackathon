"""The forecast model, its fair backtest, the toggle versions and the live forecast.

Setup (see docs/PLAN.md):
- One row per state x forecast origin t (end of week t). The newest hospital
  data known at t is week k = t - 1 (publication lag).
- We predict the *change* from week k to the target week t + h:
  log change for respiratory admissions, point change for occupancy %.
- Always-on features ("season"): the target's own recent history, last year's
  change over the same weeks, the target week's calendar, and the state.
- Each factor group adds its signals, each shifted by its publication lag;
  nursing home data enters only after its quarter's real release date.
- LightGBM, one model per target x horizon. Backtest retrains every 4 weeks
  through the test seasons on outcomes published by then.
- Toggle versions: one model per combination of the 7 optional groups (128),
  main target, best guess only. The full model also gets a 10th-90th
  percentile range and all three targets.

Run: python -m pipeline.model         (backtest + live forecast, a few minutes)
"""
from __future__ import annotations

import json
import time
from datetime import datetime, timezone
from itertools import combinations

import lightgbm as lgb
import numpy as np
import pandas as pd
from joblib import Parallel, delayed

from . import config, evaluate, features

LAG = config.PUBLICATION_LAG_WEEKS["nhsn"]
OPTIONAL_GROUPS = ["viruses", "weather", "air", "protection", "discharge", "economy", "community"]
# The default (recommended) model leaves out groups that did not lower the
# held-out error (see reports/model_scores.md). They stay available as toggles.
EXPERIMENTAL_GROUPS = ["protection", "discharge"]
DEFAULT_GROUPS = [g for g in OPTIONAL_GROUPS if g not in EXPERIMENTAL_GROUPS]
LOG_TARGETS = {"resp_adm_per100k"}
# Shallow, heavily regularized trees: about 100 signals but only 2-3 seasons of
# training, so deep trees overfit (chosen by comparing settings on the backtest).
PARAMS = dict(n_estimators=400, learning_rate=0.03, num_leaves=4, min_child_samples=120,
              subsample=0.8, subsample_freq=1, colsample_bytree=0.4, reg_lambda=10.0,
              verbose=-1, n_jobs=1)
QUANTILES = {"p10": 0.1, "p90": 0.9}
FFILL_LIMIT = {"protection": 30}  # weeks; others 2


# --- building the design matrix ---------------------------------------------
def _tf(target: str, y):
    return np.log1p(np.clip(y, 0, None)) if target in LOG_TARGETS else y


def _inv(target: str, z):
    return np.expm1(z) if target in LOG_TARGETS else z


def _panel() -> tuple[pd.DataFrame, pd.DatetimeIndex]:
    t = pd.read_parquet(config.PROCESSED / "targets_state_week.parquet")
    # One week past the newest data: that is the live forecast's origin.
    weeks = pd.date_range(t.week.min(), t.week.max() + pd.Timedelta(weeks=LAG), freq="7D")
    idx = pd.MultiIndex.from_product([sorted(t.state.unique()), weeks], names=["state", "week"])
    p = t.set_index(["state", "week"]).reindex(idx)
    return p, weeks


def _shift(df: pd.DataFrame, cols: list[str], k: int) -> pd.DataFrame:
    """Value from k weeks earlier, within each state (k may be negative)."""
    return df.groupby(level="state")[cols].shift(k)


def _group_frame(name: str, idx: pd.MultiIndex) -> pd.DataFrame:
    """Group signals aligned so row t holds what was published by the end of week t."""
    if name == "community":
        c = pd.read_parquet(config.PROCESSED / "feat_community.parquet").set_index("state")
        return c.reindex(idx.get_level_values("state")).set_index(idx)
    if name == "discharge":
        nh = features.discharge()
        origins = pd.DataFrame({"state": idx.get_level_values(0), "t": idx.get_level_values(1)})
        origins = origins.sort_values("t")
        nh = nh.sort_values(["released", "week"]).rename(columns={"week": "nh_week"})
        m = pd.merge_asof(origins, nh, left_on="t", right_on="released", by="state", direction="backward")
        m["nh_age_weeks"] = (m.t - m.nh_week).dt.days / 7
        cols = ["nurse_hrs_per_resident_day", "agency_share", "residents_per_day", "nh_residents_yoy", "nh_age_weeks"]
        return m.set_index(["state", "t"])[cols].rename_axis(["state", "week"]).reindex(idx)
    if name == "weather":
        df = features.weather()
    else:
        df = pd.read_parquet(config.PROCESSED / f"feat_{name}.parquet")
    df = df.groupby(["state", "week"]).mean(numeric_only=True)
    df = df.reindex(idx)
    cols = list(df.columns)
    # Carry the newest value forward over short gaps (monthly vaccination
    # estimates until the next one). Uses only past values, so it stays fair.
    df = df.groupby(level="state").ffill(limit=FFILL_LIMIT.get(name, 2))
    lag = features.PUBLICATION_LAG.get(name, 0)
    now = _shift(df, cols, lag)
    out = now.copy()
    # Recent change, for the signals that move week to week.
    if name in ("viruses", "weather", "air", "economy"):
        for k in (1, 2):
            prev = _shift(df, cols, lag + k)
            out = out.join((now - prev).add_suffix(f"_d{k}"))
    if name == "weather":  # last 2-3 weeks of cold/snow matter more than one week
        for c in ("snow_cm", "cold_days", "snow_days", "hot_days"):
            out[f"{c}_3wk"] = now[c] + _shift(df, [c], lag + 1)[c] + _shift(df, [c], lag + 2)[c]
    return out


def build_design(target: str) -> tuple[pd.DataFrame, dict[str, list[str]]]:
    p, weeks = _panel()
    idx = p.index
    y = p[target]
    z = _tf(target, y)
    zk = z.groupby(level="state").shift(LAG)  # newest known value at origin t
    base = pd.DataFrame(index=idx)
    base["state_code"] = pd.Categorical(idx.get_level_values("state")).codes
    base["z_last"] = zk
    for k in (1, 2, 4):
        base[f"z_chg{k}"] = zk - z.groupby(level="state").shift(LAG + k)
    groups = {"season": []}
    for g in OPTIONAL_GROUPS:
        gf = _group_frame(g, idx).add_prefix(f"{g}__")
        base = base.join(gf)
        groups[g] = list(gf.columns)
    gap0, gap1 = config.REPORTING_GAP
    rows = []
    for h in config.HORIZONS:
        d = base.copy()
        d["horizon"] = h
        tw = idx.get_level_values("week") + pd.Timedelta(weeks=h)
        d["target_week"] = tw
        # Last year: level at the target week, and its change over the same span.
        z_ly_target = z.groupby(level="state").shift(52 - h)
        z_ly_known = z.groupby(level="state").shift(52 + LAG)
        d["z_ly_target_vs_last"] = z_ly_target - zk
        d["z_ly_change"] = z_ly_target - z_ly_known
        cal = features.season_features(pd.DatetimeIndex(tw)).drop(columns="week")
        for c in cal.columns:
            d[f"tw_{c}"] = cal[c].to_numpy()
        d["y_true"] = y.groupby(level="state").shift(-h)
        d["y_last"] = _inv(target, zk)
        d["label"] = z.groupby(level="state").shift(-h) - zk
        d["in_gap"] = (pd.Series(tw, index=idx).between(gap0, gap1)
                       | pd.Series(idx.get_level_values("week") - pd.Timedelta(weeks=LAG), index=idx).between(gap0, gap1))
        rows.append(d)
    X = pd.concat(rows)
    groups["season"] = [c for c in X.columns if c.startswith(("state_code", "z_", "tw_"))] + ["horizon"]
    X = X.reset_index().rename(columns={"week": "origin"})
    X = X[X.origin >= config.TRAIN_START - pd.Timedelta(weeks=LAG)]
    return X, groups


# --- fitting -------------------------------------------------------------------
def _fit(X: pd.DataFrame, cols: list[str], objective: str = "regression", alpha: float | None = None):
    params = dict(PARAMS, objective=objective)
    if alpha is not None:
        params["alpha"] = alpha
    m = lgb.LGBMRegressor(**params)
    m.fit(X[cols], X["label"], categorical_feature=["state_code"])
    return m


def _trainable(X: pd.DataFrame) -> pd.DataFrame:
    return X[X.label.notna() & X.z_last.notna() & ~X.in_gap]


def retrain_points() -> list[tuple[pd.Timestamp, pd.Timestamp]]:
    """(retrain date R, next retrain) pairs covering every origin whose target is in a test season."""
    pts = []
    for start, end in config.TEST_SEASONS.values():
        r = start - pd.Timedelta(weeks=max(config.HORIZONS))
        while r <= end:
            nxt = r + pd.Timedelta(weeks=config.RETRAIN_EVERY_WEEKS)
            pts.append((r, nxt))
            r = nxt
    return pts


def backtest(X: pd.DataFrame, cols: list[str], quantiles: bool = False) -> pd.DataFrame:
    """Fair rolling-origin backtest with monthly retraining."""
    out = []
    in_test = evaluate.season_of(X.target_week).notna()
    for r, nxt in retrain_points():
        train = _trainable(X[X.target_week + pd.Timedelta(weeks=LAG) <= r])
        test = X[(X.origin >= r) & (X.origin < nxt) & in_test & X.z_last.notna()]
        if test.empty or len(train) < 500:
            continue
        pred = test[["state", "origin", "horizon", "target_week", "y_true", "y_last"]].copy()
        for h in config.HORIZONS:
            tr, te = train[train.horizon == h], test.horizon == h
            if not te.any():
                continue
            m = _fit(tr, cols)
            pred.loc[te, "z_pred"] = m.predict(test.loc[te, cols])
            if quantiles:
                for name, a in QUANTILES.items():
                    pred.loc[te, f"z_{name}"] = _fit(tr, cols, "quantile", a).predict(test.loc[te, cols])
        out.append(pred)
    return pd.concat(out, ignore_index=True)


def _to_level(target: str, pred: pd.DataFrame, col: str) -> pd.Series:
    v = _inv(target, _tf(target, pred["y_last"]) + pred[col])
    return v.clip(lower=0, upper=100 if target not in LOG_TARGETS else None)


def combo_key(groups: list[str]) -> str:
    return "+".join(["season", *[g for g in OPTIONAL_GROUPS if g in groups]])


def run_combo(X: pd.DataFrame, groups: dict[str, list[str]], combo: tuple[str, ...], target: str,
              live: pd.DataFrame) -> tuple[pd.DataFrame, pd.DataFrame]:
    cols = groups["season"] + [c for g in combo for c in groups[g]]
    bt = backtest(X, cols)
    bt["y_pred"] = _to_level(target, bt, "z_pred")
    bt["model"] = combo_key(list(combo))
    bt["target"] = target
    # Live best guess for this combination (trained on everything published).
    lv = live[["state", "origin", "horizon", "target_week", "y_last"]].copy()
    allx = _trainable(X)
    for h in config.HORIZONS:
        sel = lv.horizon == h
        lv.loc[sel, "z_pred"] = _fit(allx[allx.horizon == h], cols).predict(live.loc[sel, cols])
    lv["y_pred"] = _to_level(target, lv, "z_pred")
    lv["model"] = bt["model"].iloc[0]
    return bt[["state", "origin", "horizon", "target_week", "y_true", "y_pred", "model", "target"]], lv


def live_rows(X: pd.DataFrame) -> pd.DataFrame:
    """Forecast rows for the newest origin: the week after the newest published data."""
    latest_known = X.loc[X.z_last.notna(), "origin"].max()
    return X[(X.origin == latest_known) & X.z_last.notna()].copy()


def drivers(m, X_live: pd.DataFrame, cols: list[str], groups: dict[str, list[str]], target: str) -> pd.DataFrame:
    """Each group's push on the forecast (SHAP contributions summed by group)."""
    contrib = m.predict(X_live[cols], pred_contrib=True)
    cdf = pd.DataFrame(contrib[:, :-1], columns=cols, index=X_live.index)
    out = pd.DataFrame({"baseline": contrib[:, -1]}, index=X_live.index)
    for g, gc in groups.items():
        keep = [c for c in gc if c in cols]
        out[g] = cdf[keep].sum(axis=1)
    if target in LOG_TARGETS:  # log change -> % change
        out = (np.expm1(out) * 100)
    return out


SKIP_COMBOS = False


def main() -> None:
    t0 = time.time()
    generated = datetime.now(timezone.utc).isoformat(timespec="seconds")
    results, live_out, drv = {}, [], {}
    full = tuple(DEFAULT_GROUPS)
    for target in config.TARGETS:
        X, groups = build_design(target)
        live = live_rows(X)
        cols = [c for g in ["season", *full] for c in groups[g]]
        # Full model: backtest with a range, then the live forecast and drivers.
        bt = backtest(X, cols, quantiles=True)
        for c in ("z_pred", "z_p10", "z_p90"):
            bt[c.replace("z_", "y_").replace("y_pred", "y_pred")] = _to_level(target, bt, c)
        bt["model"], bt["target"] = "full", target
        results[target] = bt
        allx = _trainable(X)
        for h in config.HORIZONS:
            sel = live.horizon == h
            tr = allx[allx.horizon == h]
            m = _fit(tr, cols)
            live.loc[sel, "z_pred"] = m.predict(live.loc[sel, cols])
            for name, a in QUANTILES.items():
                live.loc[sel, f"z_{name}"] = _fit(tr, cols, "quantile", a).predict(live.loc[sel, cols])
            d = drivers(m, live.loc[sel], cols, groups, target)
            d[["state", "horizon"]] = live.loc[sel, ["state", "horizon"]]
            drv.setdefault(target, []).append(d)
        for c in ("z_pred", "z_p10", "z_p90"):
            live[c.replace("z_", "y_")] = _to_level(target, live, c)
        live["target"] = target
        live_out.append(live[["state", "origin", "horizon", "target_week", "y_last", "y_pred", "y_p10", "y_p90", "target"]])
        print(f"model {target}: full-model backtest {len(bt):,} predictions ({time.time() - t0:.0f}s)", flush=True)

        if target == config.MAIN_TARGET and not (SKIP_COMBOS and (config.PROCESSED / "combo_live.parquet").exists()):
            combos = [c for k in range(len(OPTIONAL_GROUPS) + 1) for c in combinations(OPTIONAL_GROUPS, k)]
            print(f"model: training {len(combos)} toggle versions in parallel…", flush=True)
            res = Parallel(n_jobs=-1)(delayed(run_combo)(X, groups, c, target, live) for c in combos)
            pd.concat([r[0] for r in res]).to_parquet(config.PROCESSED / "combo_backtest.parquet", index=False)
            pd.concat([r[1] for r in res]).to_parquet(config.PROCESSED / "combo_live.parquet", index=False)
            print(f"model: toggle versions done ({time.time() - t0:.0f}s)", flush=True)

    pd.concat(results.values()).to_parquet(config.PROCESSED / "model_backtest.parquet", index=False)
    pd.concat(live_out).to_parquet(config.PROCESSED / "model_live.parquet", index=False)
    pd.concat([d.assign(target=t) for t, ds in drv.items() for d in ds]).to_parquet(
        config.PROCESSED / "model_drivers.parquet", index=False)
    (config.PROCESSED / "model_meta.json").write_text(json.dumps({"generated_at": generated}))
    print(f"model: done in {time.time() - t0:.0f}s")


if __name__ == "__main__":
    import sys
    SKIP_COMBOS = "--skip-combos" in sys.argv  # reuse the saved 128 toggle versions
    main()
