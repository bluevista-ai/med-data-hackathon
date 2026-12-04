# Model scores

Generated 2026-12-03T19:32:30+00:00 by `python -m pipeline.export`.

Mean absolute error on the held-out seasons, using only data published by each forecast date, retrained monthly. "Better baseline" is the lower of carry-forward and same-week-last-year. Improvement = how much lower the model's error is.

## Respiratory admissions per 100k (main target)

| Scope | Season | Weeks ahead | Model | Better baseline | Improvement |
|---|---|---|---|---|---|
| US (all states) | 2024-25 | 1 | 2.58 | 3.70 | +30% |
| US (all states) | 2024-25 | 2 | 3.38 | 4.85 | +30% |
| US (all states) | 2024-25 | 3 | 4.05 | 4.85 | +16% |
| US (all states) | 2025-26 | 1 | 1.37 | 2.22 | +38% |
| US (all states) | 2025-26 | 2 | 1.73 | 2.97 | +42% |
| US (all states) | 2025-26 | 3 | 2.07 | 3.55 | +42% |
| UT | 2024-25 | 1 | 1.56 | 2.41 | +35% |
| UT | 2024-25 | 2 | 2.10 | 3.24 | +35% |
| UT | 2024-25 | 3 | 2.63 | 3.84 | +32% |
| UT | 2025-26 | 1 | 0.82 | 1.17 | +30% |
| UT | 2025-26 | 2 | 1.04 | 1.48 | +30% |
| UT | 2025-26 | 3 | 1.16 | 1.72 | +33% |
| CA | 2024-25 | 1 | 1.30 | 2.05 | +37% |
| CA | 2024-25 | 2 | 1.72 | 2.48 | +31% |
| CA | 2024-25 | 3 | 2.01 | 2.48 | +19% |
| CA | 2025-26 | 1 | 0.46 | 0.94 | +51% |
| CA | 2025-26 | 2 | 0.65 | 1.30 | +50% |
| CA | 2025-26 | 3 | 0.98 | 1.68 | +42% |

## Inpatient bed occupancy, %

| Scope | Season | Weeks ahead | Model | Better baseline | Improvement |
|---|---|---|---|---|---|
| US (all states) | 2024-25 | 1 | 2.18 | 2.70 | +19% |
| US (all states) | 2024-25 | 2 | 2.64 | 3.09 | +15% |
| US (all states) | 2024-25 | 3 | 3.15 | 3.21 | +2% |
| US (all states) | 2025-26 | 1 | 1.65 | 2.25 | +26% |
| US (all states) | 2025-26 | 2 | 1.81 | 2.48 | +27% |
| US (all states) | 2025-26 | 3 | 1.94 | 2.36 | +18% |
| UT | 2024-25 | 1 | 2.29 | 2.57 | +11% |
| UT | 2024-25 | 2 | 2.34 | 2.57 | +9% |
| UT | 2024-25 | 3 | 2.43 | 2.57 | +5% |
| UT | 2025-26 | 1 | 2.90 | 3.09 | +6% |
| UT | 2025-26 | 2 | 3.45 | 3.98 | +13% |
| UT | 2025-26 | 3 | 4.08 | 4.21 | +3% |
| CA | 2024-25 | 1 | 1.06 | 1.52 | +30% |
| CA | 2024-25 | 2 | 1.45 | 1.52 | +4% |
| CA | 2024-25 | 3 | 1.78 | 1.52 | -18% |
| CA | 2025-26 | 1 | 1.18 | 1.30 | +9% |
| CA | 2025-26 | 2 | 1.31 | 1.30 | -1% |
| CA | 2025-26 | 3 | 1.29 | 1.30 | +1% |

## ICU bed occupancy, %

| Scope | Season | Weeks ahead | Model | Better baseline | Improvement |
|---|---|---|---|---|---|
| US (all states) | 2024-25 | 1 | 2.80 | 3.29 | +15% |
| US (all states) | 2024-25 | 2 | 3.36 | 3.80 | +12% |
| US (all states) | 2024-25 | 3 | 3.86 | 4.12 | +6% |
| US (all states) | 2025-26 | 1 | 2.15 | 2.75 | +22% |
| US (all states) | 2025-26 | 2 | 2.30 | 2.94 | +22% |
| US (all states) | 2025-26 | 3 | 2.45 | 2.89 | +15% |
| UT | 2024-25 | 1 | 2.51 | 3.03 | +17% |
| UT | 2024-25 | 2 | 2.92 | 3.25 | +10% |
| UT | 2024-25 | 3 | 2.76 | 3.25 | +15% |
| UT | 2025-26 | 1 | 2.69 | 3.07 | +12% |
| UT | 2025-26 | 2 | 3.16 | 3.28 | +4% |
| UT | 2025-26 | 3 | 3.49 | 3.83 | +9% |
| CA | 2024-25 | 1 | 1.20 | 1.42 | +16% |
| CA | 2024-25 | 2 | 1.43 | 1.58 | +10% |
| CA | 2024-25 | 3 | 1.65 | 1.58 | -4% |
| CA | 2025-26 | 1 | 0.90 | 1.14 | +21% |
| CA | 2025-26 | 2 | 1.09 | 1.38 | +21% |
| CA | 2025-26 | 3 | 1.07 | 1.38 | +23% |

## What each factor group adds (main target)

Gain: how much lower the error is with the group than without it, given the default model's other groups. Alone: the group added on its own to season-only. Averaged over horizons and both test seasons. The default model leaves out groups that did not lower the error.

| Group | US gain | US alone | UT gain | CA gain | In default model? |
|---|---|---|---|---|---|
| Viruses | +6.5% | +3.2% | +4.7% | -1.9% | yes |
| Weather | +1.6% | -1.1% | +2.6% | +0.9% | yes |
| Air | -0.9% | -1.4% | -2.2% | -0.9% | yes |
| Protection | -2.1% | -10.0% | -3.5% | -2.2% | no (experimental) |
| Discharge pressure | -1.3% | -3.9% | +1.5% | -4.9% | no (experimental) |
| Economy | -0.7% | -1.5% | -1.6% | -0.7% | yes |
| Community risk multiplier | -1.0% | -1.3% | -1.9% | -1.3% | yes |
