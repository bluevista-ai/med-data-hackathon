import { useState } from 'react'
import type { NetworkFile } from './types'

// Demo login, one question per screen: who are you, then (hospital admins only) which hospital.
export default function Login({ net, onNetwork, onHospital, onExplore }: {
  net: NetworkFile | null; onNetwork: () => void; onHospital: (id: string) => void; onExplore: () => void
}) {
  const [step, setStep] = useState<'role' | 'hospital'>('role')
  const network = net?.network ?? 'Intermountain Health'
  const hs = net?.hospitals ?? []

  return (
    <div className="bc-login">
      <div className="bc-login-box">
        <div className="bc-brand"><i />Surge Watch</div>

        {step === 'role' ? <>
          <h1>Sign in</h1>
          <p className="mut">{network} demo</p>
          <div className="bc-panel bc-choices">
            <button onClick={onNetwork}>
              <span><b>Network admin</b><span className="mut">All {hs.length || 5} hospitals</span></span><span className="chev">›</span>
            </button>
            <button onClick={() => setStep('hospital')}>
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
  )
}
