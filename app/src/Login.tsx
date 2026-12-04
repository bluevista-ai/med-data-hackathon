import { useState } from 'react'
import type { NetworkFile } from './types'
import { areaChange, gaps, shortName } from './netmath'

const NetIcon = () => (
  <svg viewBox="0 0 20 20" width="18" height="18" aria-hidden="true" fill="none" stroke="currentColor" strokeWidth="1.6">
    <circle cx="10" cy="4.5" r="2.2" /><circle cx="4.5" cy="15" r="2.2" /><circle cx="15.5" cy="15" r="2.2" />
    <path d="M8.9 6.4 5.6 13M11.1 6.4l3.3 6.6M6.7 15h6.6" />
  </svg>
)
const HospIcon = () => (
  <svg viewBox="0 0 20 20" width="18" height="18" aria-hidden="true" fill="none" stroke="currentColor" strokeWidth="1.6">
    <rect x="3.5" y="3.5" width="13" height="13" rx="3" /><path d="M10 7v6M7 10h6" />
  </svg>
)
const heat = (v: number) => (v === 0 ? 'h0' : v <= 2 ? 'h1' : v <= 5 ? 'h2' : 'h3')

// Demo login, one question per screen: who are you, then (hospital admins only) which hospital.
// Beside it, a live peek at this week across the network, so the first screen shows what the product does.
export default function Login({ net, onNetwork, onHospital, onExplore }: {
  net: NetworkFile | null; onNetwork: () => void; onHospital: (id: string) => void; onExplore: () => void
}) {
  const [step, setStep] = useState<'role' | 'hospital'>('role')
  const network = net?.network ?? 'Intermountain Health'
  const hs = net?.hospitals ?? []
  const week = [0, 1, 2, 3, 4, 5, 6]
  const peek = hs.map((h) => {
    const g = gaps(h, {}, week)
    return { h, days: week.map((d) => g.filter((x) => x.day === d).reduce((s, x) => s + x.short, 0)), pct: areaChange(h, 2) }
  })
  const dow = (i: number) => (net ? new Date(net.days[i] + 'T12:00:00').toLocaleDateString('en-US', { weekday: 'narrow' }) : '')

  return (
    <div className="bc-login">
      <div className="bc-login-wrap">
        <div className="bc-login-box">
          <div className="bc-brand"><i />Surge Watch</div>

          {step === 'role' ? <>
            <h1>Sign in</h1>
            <p className="mut">{network} demo</p>
            <div className="bc-panel bc-choices">
              <button onClick={onNetwork}>
                <span className="ico"><NetIcon /></span>
                <span><b>Network admin</b><span className="mut">All {hs.length || 5} hospitals</span></span><span className="chev">›</span>
              </button>
              <button onClick={() => setStep('hospital')}>
                <span className="ico"><HospIcon /></span>
                <span><b>Hospital admin</b><span className="mut">One hospital</span></span><span className="chev">›</span>
              </button>
            </div>
          </> : <>
            <button className="bc-back" onClick={() => setStep('role')}>‹ Back</button>
            <h1>Which hospital?</h1>
            <p className="mut">{network}</p>
            <div className="bc-panel bc-choices">
              {hs.map((h) => (
                <button key={h.id} onClick={() => onHospital(h.id)}>
                  <span className="ico sm">{h.state}</span>
                  <span><b>{h.name}</b><span className="mut">{h.city}, {h.state}</span></span><span className="chev">›</span>
                </button>
              ))}
            </div>
          </>}

          <p className="bc-login-foot mut">
            Demo, no password. Patients and staff are simulated.<br />
            <a href="#" onClick={(e) => { e.preventDefault(); onExplore() }}>Explore any US hospital</a>
          </p>
        </div>

        {peek.length > 0 && (
          <aside className="bc-peek" aria-label="This week across the network">
            <div className="bc-peek-head"><span className="live" />This week · open nurse shifts</div>
            <div className="bc-peek-days mono"><span />{week.map((d) => <span key={d}>{dow(d)}</span>)}<span /></div>
            {peek.map(({ h, days, pct }) => (
              <div key={h.id} className="bc-peek-row">
                <span className="nm">{shortName(h.name)}</span>
                {days.map((v, i) => <span key={i} className={`cell ${heat(v)}`} />)}
                <span className="mono pct" style={{ color: pct !== null && pct >= 15 ? '#c2410c' : '#6b7280' }}>
                  {pct === null ? '' : `${pct >= 0 ? '↑' : '↓'}${Math.abs(pct).toFixed(0)}%`}
                </span>
              </div>
            ))}
            <div className="bc-peek-foot">Arrows: respiratory admissions forecast for the next 2 weeks, from public data.</div>
          </aside>
        )}
      </div>
    </div>
  )
}
