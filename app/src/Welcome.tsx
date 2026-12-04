import { useState } from 'react'
import Logo from './Logo'
import HospitalPicker from './HospitalPicker'
import type { Hospital, Role } from './types'

const ROLES: { id: Role; title: string; sub: string }[] = [
  { id: 'staffing', title: 'Staffing or capacity', sub: 'Beds and nurses for the next 3 weeks' },
  { id: 'population', title: 'Population health', sub: 'Who to reach to prevent admissions' },
  { id: 'executive', title: 'Executive', sub: 'The coming surge in plain numbers' },
]
const EXAMPLES: { id: string; label: string }[] = [
  { id: '460010', label: 'Intermountain Medical Center' },
  { id: '050454', label: 'UCSF Medical Center' },
]

// Explorer start, one question per screen: your role, then your hospital. Same look as the demo login.
export default function Welcome({ hospitals, role, setRole, onPick, onExplore }: {
  hospitals: Hospital[]; role: Role; setRole: (r: Role) => void; onPick: (h: Hospital) => void; onExplore: () => void
}) {
  const [step, setStep] = useState<'role' | 'hospital'>('role')
  return (
    <div className="bc-login bc-overlay">
      <div className="bc-login-wrap">
        <div className="bc-login-box">
          <div className="bc-brand"><Logo size={22} />Upstream</div>

          {step === 'role' ? <>
            <h1>What's your role?</h1>
            <p className="mut">Any US hospital, from public data</p>
            <div className="bc-panel bc-choices">
              {ROLES.map((r) => (
                <button key={r.id} onClick={() => { setRole(r.id); setStep('hospital') }}>
                  <span className={`dotpick ${role === r.id ? 'on' : ''}`} />
                  <span><b>{r.title}</b><span className="mut">{r.sub}</span></span><span className="chev">›</span>
                </button>
              ))}
            </div>
          </> : <>
            <button className="bc-back" onClick={() => setStep('role')}>‹ Back</button>
            <h1>Find your hospital</h1>
            <p className="mut">{hospitals.length ? `${hospitals.length.toLocaleString()} US hospitals` : 'Loading hospitals…'}</p>
            <div className="bc-search"><HospitalPicker hospitals={hospitals} onPick={onPick} /></div>
            <p className="bc-try mut">
              Try{' '}
              {EXAMPLES.map((e, i) => {
                const h = hospitals.find((x) => x.id === e.id)
                return h ? <span key={e.id}>{i > 0 && ' or '}<a href="#" onClick={(ev) => { ev.preventDefault(); onPick(h) }}>{e.label}</a></span> : null
              })}
            </p>
          </>}

          <p className="bc-login-foot mut">
            <a href="#" onClick={(e) => { e.preventDefault(); onExplore() }}>Or browse the national map</a>
          </p>
        </div>
      </div>
    </div>
  )
}
