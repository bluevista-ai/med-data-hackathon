import { useState } from 'react'
import Logo from './Logo'
import type { NetworkFile } from './types'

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

// Demo login, one question per screen: who are you, then (hospital admins only) which hospital.
export default function Login({ net, onNetwork, onHospital, onExplore }: {
  net: NetworkFile | null; onNetwork: () => void; onHospital: (id: string) => void; onExplore: () => void
}) {
  const [step, setStep] = useState<'role' | 'hospital'>('role')
  const network = net?.network ?? 'Intermountain Health'
  const hs = net?.hospitals ?? []

  return (
    <div className="bc-login">
      <div className="bc-login-wrap">
        <div className="bc-login-box">
          <div className="bc-brand"><Logo size={22} />Upstream</div>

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

      </div>
    </div>
  )
}
