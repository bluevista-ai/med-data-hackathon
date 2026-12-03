import HospitalPicker from './HospitalPicker'
import type { Hospital, Role } from './types'

const ROLE_CARDS: { id: Role; title: string; question: string }[] = [
  { id: 'staffing', title: 'Staffing or capacity lead', question: 'How many beds and nurses will we need in the next 3 weeks?' },
  { id: 'population', title: 'Population health', question: 'Which communities should we reach first to prevent admissions?' },
  { id: 'executive', title: 'Executive', question: 'What does the coming surge mean for us, in plain numbers?' },
]
const EXAMPLES: { id: string; label: string }[] = [
  { id: '460010', label: 'Intermountain Medical Center, Utah' },
  { id: '050454', label: 'UCSF Medical Center, California' },
]

// First screen: declare your role and your hospital; everything after is scoped to it.
export default function Welcome({ hospitals, role, setRole, onPick, onExplore }: {
  hospitals: Hospital[]; role: Role; setRole: (r: Role) => void; onPick: (h: Hospital) => void; onExplore: () => void
}) {
  return (
    <div className="welcome">
      <div className="welcome-card">
        <div className="brand big">Surge Watch</div>
        <p className="lead">See how busy your hospital will be 1–3 weeks from now, what it means for staffing and cost,
          and where outreach can prevent admissions. Built on free public data.</p>

        <div className="step"><span className="num">1</span> Your role</div>
        <div className="roles">
          {ROLE_CARDS.map((r) => (
            <button key={r.id} className={`rolecard ${role === r.id ? 'active' : ''}`} onClick={() => setRole(r.id)}>
              <b>{r.title}</b>
              <span>{r.question}</span>
            </button>
          ))}
        </div>

        <div className="step"><span className="num">2</span> Your hospital</div>
        <div className="welcome-picker">
          <HospitalPicker hospitals={hospitals} onPick={onPick} />
        </div>
        <div className="examples muted small">
          Or try:{' '}
          {EXAMPLES.map((e) => {
            const h = hospitals.find((x) => x.id === e.id)
            return h ? <button key={e.id} className="link-btn" onClick={() => onPick(h)}>{e.label}</button> : null
          })}
        </div>

        <div className="explore muted small">
          <button className="link-btn" onClick={onExplore}>Explore the national map instead</button>
        </div>
      </div>
    </div>
  )
}
