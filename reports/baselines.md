# Baseline scores

Generated 2026-12-03T18:24:06+00:00 by `python -m pipeline.evaluate`.

Mean absolute error (lower is better) of the two simple baselines on the held-out seasons. Forecasts are issued at the end of a week using only data published by then (hospital data lags 1 week), so "1 week ahead" is 2 weeks past the newest data. Weeks in the 2024 reporting gap are excluded here. Every model is scored on this same test.

## Respiratory admissions per 100k (main target)

| Scope | Season | Weeks ahead | Carry forward | Same week last year | Better |
|---|---|---|---|---|---|
| US (all states) | 2024-25 | 1 | 3.70 | 4.85 | carry forward |
| US (all states) | 2024-25 | 2 | 4.99 | 4.85 | same week last year |
| US (all states) | 2024-25 | 3 | 6.07 | 4.85 | same week last year |
| US (all states) | 2025-26 | 1 | 2.22 | 4.18 | carry forward |
| US (all states) | 2025-26 | 2 | 2.97 | 4.18 | carry forward |
| US (all states) | 2025-26 | 3 | 3.55 | 4.18 | carry forward |
| UT | 2024-25 | 1 | 2.41 | 4.09 | carry forward |
| UT | 2024-25 | 2 | 3.24 | 4.09 | carry forward |
| UT | 2024-25 | 3 | 3.84 | 4.09 | carry forward |
| UT | 2025-26 | 1 | 1.17 | 3.84 | carry forward |
| UT | 2025-26 | 2 | 1.48 | 3.84 | carry forward |
| UT | 2025-26 | 3 | 1.72 | 3.84 | carry forward |
| CA | 2024-25 | 1 | 2.05 | 2.48 | carry forward |
| CA | 2024-25 | 2 | 2.75 | 2.48 | same week last year |
| CA | 2024-25 | 3 | 3.47 | 2.48 | same week last year |
| CA | 2025-26 | 1 | 0.94 | 3.17 | carry forward |
| CA | 2025-26 | 2 | 1.30 | 3.17 | carry forward |
| CA | 2025-26 | 3 | 1.68 | 3.17 | carry forward |

## Inpatient bed occupancy, %

| Scope | Season | Weeks ahead | Carry forward | Same week last year | Better |
|---|---|---|---|---|---|
| US (all states) | 2024-25 | 1 | 2.70 | 4.40 | carry forward |
| US (all states) | 2024-25 | 2 | 3.09 | 4.40 | carry forward |
| US (all states) | 2024-25 | 3 | 3.21 | 4.40 | carry forward |
| US (all states) | 2025-26 | 1 | 2.25 | 3.37 | carry forward |
| US (all states) | 2025-26 | 2 | 2.48 | 3.37 | carry forward |
| US (all states) | 2025-26 | 3 | 2.36 | 3.37 | carry forward |
| UT | 2024-25 | 1 | 3.00 | 2.57 | same week last year |
| UT | 2024-25 | 2 | 3.14 | 2.57 | same week last year |
| UT | 2024-25 | 3 | 2.75 | 2.57 | same week last year |
| UT | 2025-26 | 1 | 3.09 | 4.21 | carry forward |
| UT | 2025-26 | 2 | 3.98 | 4.21 | carry forward |
| UT | 2025-26 | 3 | 4.49 | 4.21 | same week last year |
| CA | 2024-25 | 1 | 1.65 | 1.52 | same week last year |
| CA | 2024-25 | 2 | 1.88 | 1.52 | same week last year |
| CA | 2024-25 | 3 | 1.89 | 1.52 | same week last year |
| CA | 2025-26 | 1 | 1.47 | 1.30 | same week last year |
| CA | 2025-26 | 2 | 1.75 | 1.30 | same week last year |
| CA | 2025-26 | 3 | 1.88 | 1.30 | same week last year |

## ICU bed occupancy, %

| Scope | Season | Weeks ahead | Carry forward | Same week last year | Better |
|---|---|---|---|---|---|
| US (all states) | 2024-25 | 1 | 3.29 | 6.16 | carry forward |
| US (all states) | 2024-25 | 2 | 3.80 | 6.16 | carry forward |
| US (all states) | 2024-25 | 3 | 4.12 | 6.16 | carry forward |
| US (all states) | 2025-26 | 1 | 2.75 | 5.03 | carry forward |
| US (all states) | 2025-26 | 2 | 2.94 | 5.03 | carry forward |
| US (all states) | 2025-26 | 3 | 2.89 | 5.03 | carry forward |
| UT | 2024-25 | 1 | 3.03 | 3.25 | carry forward |
| UT | 2024-25 | 2 | 3.62 | 3.25 | same week last year |
| UT | 2024-25 | 3 | 3.52 | 3.25 | same week last year |
| UT | 2025-26 | 1 | 3.07 | 6.13 | carry forward |
| UT | 2025-26 | 2 | 3.28 | 6.13 | carry forward |
| UT | 2025-26 | 3 | 3.83 | 6.13 | carry forward |
| CA | 2024-25 | 1 | 1.42 | 1.58 | carry forward |
| CA | 2024-25 | 2 | 1.76 | 1.58 | same week last year |
| CA | 2024-25 | 3 | 2.05 | 1.58 | same week last year |
| CA | 2025-26 | 1 | 1.14 | 2.20 | carry forward |
| CA | 2025-26 | 2 | 1.38 | 2.20 | carry forward |
| CA | 2025-26 | 3 | 1.38 | 2.20 | carry forward |
