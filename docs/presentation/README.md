# Upstream presentation

The demo-day deck, built in Claude Design from Ben's first draft (`PresentationSlides.pptx` in the repo root).

- **Live deck:** https://claude.ai/artifact/QwV4jRqjjFCmAFhyCZeWuQ (Boston's Claude account; share it from claude.ai to give others access)
- **PowerPoint:** [Upstream_Presentation.pptx](Upstream_Presentation.pptx) (exported 2026-12-05; open this to present or edit offline)
- **Export again:** open the live deck, then Share › Export to download PowerPoint or PDF.
- **Live demo:** https://bluevista-ai.github.io/med-data-hackathon/

## Slides
| # | Slide | What it says |
|---|---|---|
| 1 | Cover | Upstream: hospital demand forecasts and timely community follow-up |
| 2 | Two operational gaps | Reactive staffing; limited follow-up capacity. Public data already sees the surge coming |
| 3 | Data behind the forecast | Hospital and virus signals, context signals, the model; what's driving Utah's forecast |
| 4 | Where the data comes from | The main sources: CDC NHSN, wastewater, ER trends; CMS; PLACES and SVI; weather, air, smoke |
| 5 | Which signals earned their place | Each feature group's US effect and whether it's in the model |
| 6 | How the forecast is built | Areas and counties, not zips; state → area → hospital; a fair test; best guess and range |
| 7 | Backtest results | 42% lower error two weeks ahead (2025–26, all US states); MAE table; Utah accuracy chart |
| 8 | What the demo does and doesn't show | Simulated people; a tested forecast; the goal |
| 9 | Staffing | See the gap before the shift (screenshot) |
| 10 | Outreach | Reach the highest-risk patients first (screenshot), with the live demo link |

Speaker notes are in each slide's `<aside>`.

## Files
These are the deck's source files from Claude Design. They render only inside the Slides viewer; read them as a record of the content.
- `deck.json` (order, sections, fonts), `deck.css` (shared styles), `slides/*.html` (one per slide)
- `images/`: the screenshots and logo the slides use. In the slide files they're referenced by upload id:

| In the slides | File |
|---|---|
| `/_blob/dd556f457dc6e9a774394f6db8248945` | `images/accuracy.png` |
| `/_blob/82997d891de100438227f2e24f26a10d` | `images/drivers.png` |
| `/_blob/60c3cc6e3d036b8ae2d19ac32b3e298d` | `images/staffing.png` |
| `/_blob/4bf25f3c962099dec54a8edf182a18aa` | `images/outreach.png` |
| `/_blob/53d973e8bcabae500471a39fd7bbe821` | `images/upstream-mark.svg` |

Numbers on slides 5 and 7 come from [reports/model_scores.md](../../reports/model_scores.md).
