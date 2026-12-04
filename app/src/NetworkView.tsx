import type { NetworkFile } from './types'
import { areaChange, gaps, trendOf } from './netmath'

// Network admin: one card per hospital, worst first.
export default function NetworkView({ net, onOpen, assignedFor }: {
  net: NetworkFile; onOpen: (id: string) => void; assignedFor: (id: string) => Record<string, string[]>
}) {
  const week1 = [0, 1, 2, 3, 4, 5, 6]
  const rows = net.hospitals.map((h) => {
    const pct = areaChange(h, 2)
    const open = gaps(h, assignedFor(h.id), week1).reduce((s, g) => s + g.short, 0)
    const reach = h.patients.filter((p) => p.flags.some((f) => f.type === 'virus')).length
    return { h, pct, trend: trendOf(pct), open, reach, extra: h.extra_beds[0] ?? 0 }
  }).sort((a, b) => b.open - a.open)
  const totalOpen = rows.reduce((s, r) => s + r.open, 0)
  const totalExtra = rows.reduce((s, r) => s + Math.max(0, r.extra), 0)
  return (
    <div className="page">
      <h1>{net.network}: next 2 weeks</h1>
      <p className="lead small2">Across {rows.length} hospitals: about <b>{Math.round(totalExtra)}</b> more patients in beds next week
        than now, and <b>{totalOpen}</b> nurse shifts still open in the next 7 days. Worst first.</p>
      <div className="cards">
        {rows.map(({ h, pct, trend, open, reach, extra }) => (
          <button key={h.id} className={`hcard ${trend}`} onClick={() => onOpen(h.id)}>
            <div className="hcard-top"><b>{h.name}</b><span className={`trend ${trend}`}>{trend}</span></div>
            <div className="muted small">{h.city}, {h.state} · {h.beds} beds</div>
            <div className="kpis">
              <div><span className="k">{pct === null ? '–' : `${pct >= 0 ? '+' : ''}${pct.toFixed(0)}%`}</span><span className="l">respiratory admissions in 2 wk (area)</span></div>
              <div><span className="k">{extra >= 0 ? '+' : ''}{Math.round(extra)}</span><span className="l">patients in beds next week</span></div>
              <div><span className={`k ${open > 0 ? 'bad' : 'ok'}`}>{open}</span><span className="l">open nurse shifts (7 days)</span></div>
              <div><span className="k">{reach}</span><span className="l">patients to reach before the surge</span></div>
            </div>
            <div className="open-link">Open {h.name} →</div>
          </button>
        ))}
      </div>
      <p className="muted small">Forecasts: real public data, tested on the 2024–25 and 2025–26 flu seasons. Staff rosters and patients: simulated.</p>
    </div>
  )
}
