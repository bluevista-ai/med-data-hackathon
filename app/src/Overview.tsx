import { useState } from 'react'
import type { DriversFile, ForecastFile, NetHospital, ScoresFile } from './types'
import TrackRecord from './TrackRecord'
import { HALVES, UNITS, gaps } from './netmath'

const COND: Record<string, string> = { asthma: 'Asthma', copd: 'COPD', diabetes: 'Diabetes', heart_disease: 'Heart disease' }
export const heatClass = (v: number) => (v === 0 ? 'h0' : v === 1 ? 'h1' : v <= 3 ? 'h2' : 'h3')
const fmt = (v: number) => `${v >= 0 ? '+' : ''}${Math.round(v)}`

function Spark({ v, color }: { v: number[]; color: string }) {
  const lo = Math.min(...v), hi = Math.max(...v), r = hi - lo || 1
  const pts = v.map((y, i) => `${(i * 200) / Math.max(1, v.length - 1)},${24 - ((y - lo) / r) * 22}`).join(' ')
  return <svg viewBox="0 0 200 26" preserveAspectRatio="none" aria-hidden="true"><polyline points={pts} fill="none" stroke={color} strokeWidth="1.6" strokeLinejoin="round" /></svg>
}

// The hospital's front page (B+C soft console): four numbers, this week's open shifts, why, and who to reach.
export default function Overview({ h, days, assigned, forecast, drivers, scores, reach, go }: {
  h: NetHospital; days: string[]; assigned: Record<string, string[]>; forecast: ForecastFile | null; drivers: DriversFile | null
  scores: ScoresFile | null; reach: number; go: (tab: string) => void
}) {
  const [hz, setHz] = useState(2)
  const week = [0, 1, 2, 3, 4, 5, 6]
  const g = gaps(h, assigned, week)
  const open = g.reduce((s, x) => s + x.short, 0)
  const perDay = week.map((d) => g.filter((x) => x.day === d).reduce((s, x) => s + x.short, 0))
  const now = h.resp_adm_week_latest ?? 0
  const adm = h.resp_adm_week?.[hz - 1] ?? null
  const pct = adm !== null && now ? 100 * (adm / now - 1) : null
  const beds = h.extra_beds.map((x) => x ?? 0)
  const toReach = h.patients.filter((p) => p.flags.some((f) => f.type === 'virus')).sort((a, b) => b.priority - a.priority)

  const row = drivers?.states[h.state]?.resp_adm_per100k?.[String(hz)]
  const names = Object.fromEntries((scores?.groups ?? []).map((x) => [x.id, x.name]))
  const drv = Object.entries(row ?? {}).filter(([k, v]) => k !== 'baseline' && v !== null && Math.abs(v) >= 0.1)
    .map(([k, v]) => ({ k, name: names[k] ?? k, v: v as number })).sort((a, b) => Math.abs(b.v) - Math.abs(a.v)).slice(0, 5)
  const dmax = Math.max(1, ...drv.map((d) => Math.abs(d.v)))
  const replay = forecast?.states[h.state]?.replay?.resp_adm_per100k?.[String(hz)]
  const dow = (i: number) => new Date(days[i] + 'T12:00:00').toLocaleDateString('en-US', { weekday: 'short' })

  const kpis = [
    { l: 'Respiratory admits / wk', v: adm === null ? '–' : adm.toFixed(0), sub: pct === null ? '' : `${fmt(pct)}%`, subc: pct !== null && pct > 0 ? 'var(--bad)' : 'var(--ink3)', line: '#ea7a2a', spark: [now, ...(h.resp_adm_week ?? []).map((x) => x ?? now)].slice(0, hz + 1) },
    { l: 'Patients in beds vs now', v: fmt(beds[hz - 1] ?? 0), sub: `in ${hz} wk`, subc: 'var(--ink3)', line: '#9ca3af', spark: [0, ...beds] },
    { l: 'Open nurse shifts', v: String(open), sub: 'this wk', subc: open ? 'var(--bad)' : 'var(--good)', line: '#e05252', spark: perDay },
    { l: 'Patients to reach', v: String(reach), sub: `${toReach.length - reach} sent`, subc: 'var(--ink3)', line: 'var(--accent)', spark: [toReach.length - reach, toReach.length] },
  ]
  const worst = [...g].sort((a, b) => b.short - a.short)[0]

  return (
    <>
      <header className="bc-head">
        <div><div className="pre">{h.name} · {h.city}, {h.state}</div><h1>Overview</h1></div>
        <span className="bc-sp" />
        <div className="bc-seg" role="group" aria-label="Forecast horizon">
          {[1, 2, 3].map((x) => <button key={x} className={hz === x ? 'on' : ''} onClick={() => setHz(x)}>{x} wk</button>)}
        </div>
      </header>

      <section className="bc-kpis" aria-label="Key numbers">
        {kpis.map((k) => (
          <div key={k.l} className="bc-panel bc-pad bc-kpi">
            <div className="l">{k.l}</div>
            <div className="v"><b className="mono">{k.v}</b><span className="mono" style={{ color: k.subc }}>{k.sub}</span></div>
            <Spark v={k.spark.length > 1 ? k.spark : [0, 0]} color={k.line} />
          </div>
        ))}
      </section>

      <div className="bc-grid5">
        <section className="bc-panel bc-pad s3">
          <div className="bc-h2"><h2>Open shifts this week</h2>
            <span className="mut">{open}{worst && worst.short > 0 ? ` · most on ${worst.unit} ${worst.half}s` : ''}</span>
            <span className="bc-sp" /><a href="#" onClick={(e) => { e.preventDefault(); go('staffing') }}>Fill shifts</a></div>
          <table className="bc-heat mono" style={{ marginTop: 10 }}>
            <thead><tr><th />{week.map((d) => <th key={d}>{dow(d)}</th>)}</tr></thead>
            <tbody>
              {UNITS.map((u) => HALVES.map((hf) => (
                <tr key={u + hf}><td className="rh">{u} {hf}</td>
                  {week.map((d) => {
                    const v = g.find((x) => x.unit === u && x.half === hf && x.day === d)?.short ?? 0
                    return <td key={d} className={`c ${heatClass(v)}`}>{v ? `−${v}` : '·'}</td>
                  })}
                </tr>
              )))}
            </tbody>
          </table>
        </section>

        <section className="bc-panel bc-pad s2" style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
          <div className="bc-h2"><h2>Why it's {pct !== null && pct < 0 ? 'falling' : 'rising'}</h2><span className="mut">{h.state}, {hz} wk ahead</span></div>
          {drv.map((d, i) => (
            <div key={d.k} style={{ display: 'grid', gridTemplateColumns: '110px 1fr 56px', gap: 10, alignItems: 'center' }}>
              <span style={{ color: 'var(--ink2)' }}>{d.name.replace(' and calendar', '')}</span>
              <span className="bc-bar"><span style={{ width: `${Math.max(2, (Math.abs(d.v) / dmax) * 100)}%`, background: d.v < 0 ? '#9fd3b0' : i === 0 ? 'var(--accent)' : '#c3c7ce' }} /></span>
              <span className="mono" style={{ textAlign: 'right' }}>{d.v > 0 ? '+' : ''}{d.v.toFixed(1)}%</span>
            </div>
          ))}
          <p className="bc-note" style={{ margin: '6px 0 0' }}>{drv[0] ? `${drv[0].name} push${drv[0].name.endsWith('s') ? '' : 'es'} it most. ` : ''}{h.why}.</p>
        </section>
      </div>

      <section className="bc-panel">
        <div className="bc-ph">
          <h2>Reach before the peak</h2><span className="mut">{reach} high-risk patients not contacted yet</span>
          <span className="bc-sp" />
          <button className="bc-btn sm" onClick={() => go('patients')}>Preview text</button>
          <button className="bc-btn pri" onClick={() => go('patients')}>Send to {reach}</button>
        </div>
        {toReach.slice(0, 4).map((p) => (
          <div key={p.id} className="bc-row" style={{ gridTemplateColumns: '1.4fr .5fr .7fr 1.6fr .7fr' }}>
            <span style={{ fontWeight: 500 }}>{p.name}</span>
            <span className="mono" style={{ color: 'var(--ink2)' }}>{p.age}</span>
            <span className="mono mut">{p.zip}</span>
            <span style={{ color: 'var(--ink2)' }}>{p.conditions.map((c) => COND[c] ?? c).join(', ')}</span>
            <span className="mono mut" style={{ textAlign: 'right' }}>last visit {Math.round(p.last_visit_days / 30)} mo</span>
          </div>
        ))}
      </section>

      {replay && (
        <section className="bc-panel bc-pad bc-grid5" style={{ alignItems: 'center' }}>
          <div className="s3"><TrackRecord r={replay} unit="per 100k" horizon={hz} /></div>
          <div className="s2 bc-note">
            <b style={{ color: 'var(--ink)' }}>How sure are we?</b><br />
            This is what the model forecast {hz} week{hz > 1 ? 's' : ''} ahead for {h.state}, against what happened, on two flu seasons it never trained on.{' '}
            <a href="#" onClick={(e) => { e.preventDefault(); go('explore') }}>See all the data and accuracy</a>
          </div>
        </section>
      )}
    </>
  )
}
