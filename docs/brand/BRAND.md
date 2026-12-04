# Upstream brand

**Name:** Upstream (chosen by Boston, 2026-12-03; replaced "Surge Watch").
**Why:** "upstream" is public health's word for acting before people get sick. The product sees a respiratory surge coming 1–3 weeks early so hospitals can staff for it and reach patients first.
**Tagline:** Hospital demand, three weeks ahead.

## Logo
| File | Use |
|---|---|
| [upstream-mark.svg](upstream-mark.svg) | **The mark (U1 "River U").** A U whose right arm turns into an arrow pointing up: going against the current. App sidebar, sign-in, favicon (`app/public/favicon.svg`), React component `app/src/Logo.tsx`. |
| [upstream-lockup.svg](upstream-lockup.svg) | Mark + wordmark, for slides, the memo and the Loom title card. |
| `upstream-mark-alt-*.svg` | The other three directions we considered (U2 against the current, U3 headwaters, U4 rising chevrons). Not in use. |

Keep the mark on a plain background with at least a quarter of its width as clear space. At 16px use the mark alone, no wordmark.

## Colors
| Role | Hex |
|---|---|
| Mark gradient | `#2f80ed` → `#7cc0ff` |
| Accent (buttons, links, focus) | `#3b9bf5` (links `#1d6fd6`) |
| Ink | `#15171a` (secondary `#4b5563`, muted `#6b7280`) |
| Background / panels | `#f4f5f7` / `#ffffff` |
| Warning scale (open shifts, surge) | `#fdeedd` → `#fbd0a7` → `#f08a4b`; strong text `#c2410c` |
| Good | `#15803d` |

## Type
- **Inter** for all text (600–700 for headings, tight letter spacing on the wordmark).
- **IBM Plex Mono** for numbers so columns line up.

## Look
The "soft console": a gray canvas, white panels with 12px corners and a hairline shadow, a sidebar on the left (sections, then the network's hospitals with their open-shift counts). Light mode only. Plain words over badges and pills.

## Design source
The explorations live in Boston's Claude Design canvas "Upstream UI explorations" (private until shared from claude.ai). A copy of every board is in [../design/](../design/).
