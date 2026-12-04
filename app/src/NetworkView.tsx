import { useMemo, useState, type Dispatch, type SetStateAction } from 'react'
import type { NetworkFile } from './types'
import { areaChange, gaps, lateRateOf, openIn, planMoves, shortName, usd, type AllAssigned, type Move, type Rates } from './netmath'
import { heatClass } from './Overview'

// Real locations come with each hospital. The Wasatch Front hospitals sit within ~100 miles of each other,
// so their circles are fanned out (px) with a leader line back to the true spot.
const NUDGE: Record<string, { dx: number; dy: number }> = {
  '460015': { dx: 58, dy: -46 },  // Logan
  '460004': { dx: -62, dy: -36 }, // Ogden
  '460010': { dx: -58, dy: 28 },  // Murray
  '460001': { dx: 66, dy: -4 },   // Provo
  '060023': { dx: 24, dy: 58 },   // Grand Junction
}
export const GEO: Record<string, { lat: number; lon: number }> = {}
const where = (h: { id: string; lat?: number | null; lon?: number | null }) =>
  ({ lat: h.lat ?? GEO[h.id]?.lat ?? 40, lon: h.lon ?? GEO[h.id]?.lon ?? -110, ...(NUDGE[h.id] ?? { dx: 0, dy: 0 }) })
const W = 600, H = 430, LON0 = -116.5, LON1 = -101.5, LAT0 = 36.2, LAT1 = 47.2
const px = (lon: number) => ((lon - LON0) / (LON1 - LON0)) * W
const py = (lat: number) => ((LAT1 - lat) / (LAT1 - LAT0)) * H
const STATES: { id: string; pts: [number, number][]; at: [number, number] }[] = [
  { id: 'UT', pts: [[-114.05, 42], [-111.05, 42], [-111.05, 41], [-109.05, 41], [-109.05, 37], [-114.05, 37]], at: [-113.6, 37.5] },
  { id: 'CO', pts: [[-109.05, 41], [-102.05, 41], [-102.05, 37], [-109.05, 37]], at: [-102.6, 37.5] },
  { id: 'WY', pts: [[-111.05, 45], [-104.05, 45], [-104.05, 41], [-111.05, 41]], at: [-104.6, 41.5] },
  { id: 'MT', pts: [[-116.05, 49], [-104.04, 49], [-104.04, 45], [-111.05, 45], [-111.05, 44.5], [-113.4, 44.8], [-116.05, 47.6]], at: [-115.4, 46.9] },
  { id: 'ID', pts: [[-117.2, 49], [-116.05, 49], [-116.05, 47.6], [-113.4, 44.8], [-111.05, 44.5], [-111.05, 42], [-117.2, 42]], at: [-116.6, 42.5] },
  { id: 'NV', pts: [[-117.2, 42], [-114.05, 42], [-114.05, 36]], at: [-115.4, 39.5] },
  { id: 'AZ', pts: [[-114.05, 37], [-109.05, 37], [-109.05, 36]], at: [-111.6, 36.5] },
  { id: 'NM', pts: [[-109.05, 37], [-103, 37], [-103, 36]], at: [-106, 36.5] },
]

// Network admin: where the pressure is (map), the clicked hospital, and suggested moves across hospitals.
export default function NetworkView({ net, all, rates, setAll, onOpen }: {
  net: NetworkFile; all: AllAssigned; rates: Rates
  setAll: Dispatch<SetStateAction<AllAssigned>>; onOpen: (id: string, tab?: string) => void
}) {
  const hs = net.hospitals
  const week = [0, 1, 2, 3, 4, 5, 6]
  const rows = hs.map((h) => ({ h, open: openIn(h, all[h.id] ?? {}, week), extra: h.extra_beds[0] ?? 0, pct: areaChange(h, 2) }))
  const [sel, setSel] = useState(() => [...rows].sort((a, b) => b.open - a.open)[0].h.id)
  const [msg, setMsg] = useState<string | null>(null)
  const [showAll, setShowAll] = useState(false)
  const late = lateRateOf(rates)
  const moves = useMemo(() => planMoves(hs, all, net.days, week, late).sort((a, b) => b.save - a.save), [hs, all, net.days, late]) // eslint-disable-line react-hooks/exhaustive-deps
  const totalOpen = rows.reduce((s, r) => s + r.open, 0)
  const totalExtra = rows.reduce((s, r) => s + Math.max(0, r.extra), 0)
  const coverable = moves.reduce((s, m) => s + m.adds.length, 0)
  const save = moves.reduce((s, m) => s + m.save, 0)

  const apply = (ms: Move[]) => {
    setAll((prev) => {
      const next = { ...prev }
      for (const m of ms) {
        const cells = { ...(next[m.to] ?? {}) }
        for (const a of m.adds) cells[a.k] = [...(cells[a.k] ?? []), a.id]
        next[m.to] = cells
      }
      return next
    })
    const n = ms.reduce((s, m) => s + m.adds.length, 0)
    setMsg(`Booked ${n} shift${n === 1 ? '' : 's'}. The float nurses get a text with the shift details (simulated).`)
  }

  const s = rows.find((r) => r.h.id === sel)!
  const sg = gaps(s.h, all[s.h.id] ?? {}, week)
  const perDay = week.map((d) => sg.filter((x) => x.day === d).reduce((t, x) => t + x.short, 0))
  const worst = [...sg].sort((a, b) => b.short - a.short)[0]
  const dow = (i: number) => new Date(net.days[i] + 'T12:00:00').toLocaleDateString('en-US', { weekday: 'short' })
  const wkOf = new Date(net.days[0] + 'T12:00:00').toLocaleDateString('en-US', { month: 'short', day: 'numeric' })

  return (
    <>
      <header className="bc-head">
        <div><div className="pre">{net.network} · {hs.length} hospitals · week of {wkOf}</div><h1>Network</h1></div>
        <span className="bc-sp" />
        <span className="mono" style={{ color: 'var(--ink2)' }}>+{Math.round(totalExtra)} beds next wk · {totalOpen} open shifts</span>
      </header>

      <div className="bc-grid5">
        <section className="bc-panel bc-pad s3" aria-label="Hospitals by location">
          <div className="bc-h2"><h2>Where the pressure is</h2><span className="mut">circle size = open shifts this week · click a hospital</span></div>
          <div className="bc-map">
            <svg viewBox={`0 0 ${W} ${H}`} preserveAspectRatio="none" aria-hidden="true">
              {STATES.map((st) => (
                <g key={st.id}>
                  <polygon points={st.pts.map(([lo, la]) => `${px(lo)},${py(la)}`).join(' ')} fill="#ffffff" stroke="#e3e6ea" strokeWidth="1.2" />
                  <text x={px(st.at[0])} y={py(st.at[1])} fontFamily="Inter" fontSize="11" fill="#9aa1ab">{st.id}</text>
                </g>
              ))}
              {rows.map(({ h }) => {
                const g = where(h)
                if (!g.dx && !g.dy) return null
                return <line key={h.id} x1={px(g.lon)} y1={py(g.lat)} x2={px(g.lon) + g.dx} y2={py(g.lat) + g.dy} stroke="#c3c7ce" />
              })}
              {rows.map(({ h }) => { const g = where(h); return <circle key={h.id} cx={px(g.lon)} cy={py(g.lat)} r="2.5" fill="#9aa1ab" /> })}
            </svg>
            {rows.map(({ h, open }) => {
              const g = where(h)
              const hot = open >= 15, on = h.id === sel
              const size = Math.min(64, Math.round(24 + open * 1.0))
              return (
                <button key={h.id} className={`bc-pin ${on ? 'on' : ''}`} onClick={() => setSel(h.id)}
                  style={{ left: `${((px(g.lon) + g.dx) / W) * 100}%`, top: `${((py(g.lat) + g.dy) / H) * 100}%` }}>
                  <span className="c mono" style={{
                    width: size, height: size, background: hot ? '#fde3cc' : '#eef2f6', color: hot ? '#7c2d12' : 'var(--ink2)',
                    borderColor: on ? 'var(--accent)' : hot ? '#f08a4b' : '#c3c7ce', boxShadow: on ? '0 0 0 4px rgba(59,155,245,.2)' : 'none',
                  }}>{open}</span>
                  <span className="t">{shortName(h.name)}</span>
                </button>
              )
            })}
          </div>
        </section>

        <section className="bc-panel bc-pad s2 focus" aria-label="Selected hospital" style={{ display: 'flex', flexDirection: 'column', gap: 12 }}>
          <div>
            <div className="mut" style={{ fontSize: 12 }}>{s.h.city}, {s.h.state} · {s.h.beds} beds</div>
            <div style={{ fontSize: 16, fontWeight: 600, marginTop: 2 }}>{s.h.name}</div>
          </div>
          <div className="mono" style={{ display: 'grid', gridTemplateColumns: 'repeat(3, minmax(0, 1fr))', gap: 8 }}>
            {[
              { l: 'Admits in 2 wk', v: s.pct === null ? '–' : `${s.pct >= 0 ? '+' : ''}${s.pct.toFixed(0)}%`, c: s.pct !== null && s.pct > 0 ? 'var(--bad)' : 'var(--ink)' },
              { l: 'Beds next wk', v: `${s.extra >= 0 ? '+' : ''}${Math.round(s.extra)}`, c: 'var(--ink)' },
              { l: 'Open shifts', v: String(s.open), c: s.open ? 'var(--bad)' : 'var(--good)' },
            ].map((k) => (
              <div key={k.l}><div className="mut" style={{ fontSize: 11, fontFamily: 'Inter, sans-serif' }}>{k.l}</div><div style={{ fontSize: 20, marginTop: 2, color: k.c }}>{k.v}</div></div>
            ))}
          </div>
          <div>
            <div className="mut" style={{ fontSize: 12 }}>Open shifts, next 7 days</div>
            <div className="bc-week7 mono">
              {week.map((d) => <div key={d}><div className="d">{dow(d)}</div><div className={`x ${heatClass(perDay[d] > 5 ? 4 : perDay[d] > 2 ? 2 : perDay[d])}`}>{perDay[d] || '·'}</div></div>)}
            </div>
          </div>
          <div style={{ color: 'var(--ink2)', lineHeight: 1.5 }}>{s.h.why}.{worst && worst.short > 0 ? ` Most gaps: ${worst.unit} ${worst.half}s.` : ' Fully staffed this week.'}</div>
          <div style={{ display: 'flex', gap: 8, marginTop: 'auto' }}>
            <button className="bc-btn pri" style={{ flex: 1 }} onClick={() => onOpen(s.h.id)}>Open hospital</button>
            <button className="bc-btn" style={{ flex: 1 }} onClick={() => onOpen(s.h.id, 'staffing')}>Fill its shifts</button>
          </div>
        </section>
      </div>

      {msg && <div className="bc-toast" onClick={() => setMsg(null)}>{msg}</div>}

      <section className="bc-panel">
        <div className="bc-ph">
          <h2>Suggested moves</h2>
          <span className="mut">{moves.length ? `covers ${coverable} of ${totalOpen} open shifts · saves about ${usd(save)} vs last-minute cover` : `nothing left the float pools can cover · ${totalOpen} shifts need overtime or agency`}</span>
          <span className="bc-sp" />
          {moves.length > 0 && <button className="bc-btn pri" onClick={() => apply(moves)}>Apply all {moves.length}</button>}
        </div>
        {(showAll ? moves : moves.slice(0, 6)).map((m, i) => (
          <div key={m.id} className="bc-row" style={{ gridTemplateColumns: '28px 1fr 110px 90px', padding: '12px 16px' }}>
            <span className="mono mut">{i + 1}</span>
            <div><div style={{ fontWeight: 500 }}>{m.title}</div><div className="mut" style={{ fontSize: 12, marginTop: 2 }}>{m.why}</div></div>
            <span className="mono" style={{ textAlign: 'right', color: 'var(--good)' }}>−{usd(m.save)}</span>
            <button className="bc-btn sm" onClick={() => apply([m])}>{m.kind === 'own' ? 'Fill' : 'Assign'}</button>
          </div>
        ))}
        {moves.length > 6 && (
          <div className="bc-row" style={{ display: 'block' }}>
            <a href="#" onClick={(e) => { e.preventDefault(); setShowAll(!showAll) }}>{showAll ? 'Show the top 6' : `Show all ${moves.length} moves`}</a>
          </div>
        )}
        <div className="bc-row bc-note" style={{ display: 'block' }}>Each hospital fills from its own float pool first, cheapest nurse first; then hospitals in the same state lend float nurses they can't use. Savings compare to covering the same shifts last minute (half overtime, half agency). Rosters are simulated.</div>
      </section>
    </>
  )
}
