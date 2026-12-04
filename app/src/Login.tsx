import type { NetworkFile } from './types'

// Demo login: the network admin sees every hospital; a hospital admin sees one.
export default function Login({ net, onNetwork, onHospital, onExplore }: {
  net: NetworkFile | null; onNetwork: () => void; onHospital: (id: string) => void; onExplore: () => void
}) {
  return (
    <div className="welcome">
      <div className="welcome-card">
        <div className="brand big">Surge Watch</div>
        <p className="lead">Know how busy your hospitals will be in the next 1–3 weeks, staff for it before it hits,
          and reach the patients most likely to need you. Forecasts from free public data, tested on past flu seasons.</p>
        <div className="demo-banner">Demo login for {net?.network ?? 'Intermountain Health'}. No password. Patients and staff
          rosters are simulated; forecasts, beds and areas are real public data.</div>

        <div className="step"><span className="num">1</span> Network admin</div>
        <button className="rolecard wide" onClick={onNetwork}>
          <b>{net?.network ?? 'Intermountain Health'}: all {net?.hospitals.length ?? 5} hospitals</b>
          <span>See which hospitals are heading into a surge, where nurse shifts are open, and who to reach.</span>
        </button>

        <div className="step"><span className="num">2</span> Or sign in as one hospital's admin</div>
        <div className="hosp-list">
          {(net?.hospitals ?? []).map((h) => (
            <button key={h.id} className="rolecard" onClick={() => onHospital(h.id)}>
              <b>{h.name}</b>
              <span>{h.why}</span>
            </button>
          ))}
        </div>

        <div className="explore muted small">
          <button className="link-btn" onClick={onExplore}>Not with Intermountain? Explore any of 5,435 US hospitals</button>
        </div>
      </div>
    </div>
  )
}
