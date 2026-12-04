import { useEffect, useState } from 'react'
import App from './App'
import Login from './Login'
import NetworkView from './NetworkView'
import Overview from './Overview'
import StaffingBoard from './StaffingBoard'
import OutreachBoard from './OutreachBoard'
import { useJson } from './data'
import type { DriversFile, ForecastFile, NetworkFile, ScoresFile, StaffingDefaults } from './types'

type Session = { kind: 'login' } | { kind: 'network' } | { kind: 'hospital'; id: string; viaNetwork: boolean } | { kind: 'explore' }
const TABS = [
  { id: 'overview', label: 'Overview' },
  { id: 'staffing', label: 'Staffing' },
  { id: 'patients', label: 'Patients and outreach' },
  { id: 'explore', label: 'Forecast and data' },
] as const

function load<T>(key: string, fallback: T): T {
  try { return JSON.parse(localStorage.getItem(key) ?? '') as T } catch { return fallback }
}

// The address keeps the view, so links are shareable: ?view=network, ?hospital=460010&tab=staffing, ?view=explore
function fromUrl(): { s: Session; tab: string } {
  const q = new URLSearchParams(window.location.search)
  if (q.get('hospital')) return { s: { kind: 'hospital', id: q.get('hospital')!, viaNetwork: q.get('admin') === 'network' }, tab: q.get('tab') ?? 'overview' }
  if (q.get('view') === 'network') return { s: { kind: 'network' }, tab: 'overview' }
  if (q.get('view') === 'explore' || q.get('h')) return { s: { kind: 'explore' }, tab: 'overview' }
  return { s: { kind: 'login' }, tab: 'overview' }
}

export default function Root() {
  const net = useJson<NetworkFile>('network.json')
  const forecast = useJson<ForecastFile>('forecast_state.json')
  const drivers = useJson<DriversFile>('drivers.json')
  const scores = useJson<ScoresFile>('scores.json')
  const staffing = useJson<StaffingDefaults>('staffing_defaults.json')
  const init = fromUrl()
  const [session, setSession] = useState<Session>(init.s)
  const [tab, setTab] = useState<string>(init.tab)
  // Demo changes stay in this browser: shifts booked and messages "sent".
  const [assigned, setAssignedAll] = useState<Record<string, Record<string, string[]>>>(() => load('sw-assigned', {}))
  const [sent, setSentAll] = useState<Record<string, Record<string, string>>>(() => load('sw-sent', {}))
  useEffect(() => localStorage.setItem('sw-assigned', JSON.stringify(assigned)), [assigned])
  useEffect(() => localStorage.setItem('sw-sent', JSON.stringify(sent)), [sent])

  useEffect(() => {
    if (session.kind === 'explore') return // the explorer manages its own address
    const q = new URLSearchParams()
    if (session.kind === 'network') q.set('view', 'network')
    if (session.kind === 'hospital') { q.set('hospital', session.id); q.set('tab', tab); if (session.viaNetwork) q.set('admin', 'network') }
    window.history.replaceState(null, '', q.toString() ? `?${q}` : window.location.pathname)
  }, [session, tab])

  const reset = () => {
    if (!confirm('Clear booked shifts and sent messages in this demo?')) return
    setAssignedAll({}); setSentAll({})
  }

  if (session.kind === 'explore') {
    return (
      <div className="root-explore">
        <button className="back-float" onClick={() => setSession({ kind: 'login' })}>← Intermountain demo</button>
        <App />
      </div>
    )
  }
  if (session.kind === 'login' || !net.data) {
    return <Login net={net.data} onNetwork={() => setSession({ kind: 'network' })}
      onHospital={(id) => { setSession({ kind: 'hospital', id, viaNetwork: false }); setTab('overview') }}
      onExplore={() => setSession({ kind: 'explore' })} />
  }
  const days = net.data.days
  const header = (title: string, sub?: string) => (
    <header className="dash-head">
      <div className="brand">Surge Watch</div>
      <div className="crumbs">
        {(session.kind === 'network' || (session.kind === 'hospital' && session.viaNetwork)) &&
          <button className="link-btn" onClick={() => setSession({ kind: 'network' })}>{net.data!.network}</button>}
        {session.kind === 'hospital' && session.viaNetwork && <span className="muted">›</span>}
        <b>{title}</b>{sub && <span className="muted small"> {sub}</span>}
      </div>
      <div className="row">
        <span className="demo-pill" title={net.data!.note}>Demo · simulated patients and staff</span>
        <button onClick={reset}>Reset demo</button>
        <button onClick={() => setSession({ kind: 'login' })}>Log out</button>
      </div>
    </header>
  )

  if (session.kind === 'network') {
    return (
      <div className="dash">
        {header('Network admin', `· ${net.data.hospitals.length} hospitals`)}
        <NetworkView net={net.data} assignedFor={(id) => assigned[id] ?? {}}
          onOpen={(id) => { setSession({ kind: 'hospital', id, viaNetwork: true }); setTab('overview') }} />
      </div>
    )
  }

  const h = net.data.hospitals.find((x) => x.id === session.id)
  if (!h) return <div className="page">Hospital not in the demo network. <button onClick={() => setSession({ kind: 'login' })}>Back</button></div>
  return (
    <div className="dash">
      {header(h.name, `· ${h.city}, ${h.state} · ${h.beds} beds`)}
      <nav className="tabsbar">
        {TABS.map((t) => <button key={t.id} className={tab === t.id ? 'active' : ''} onClick={() => setTab(t.id)}>{t.label}</button>)}
      </nav>
      <div className={`dash-body ${tab === 'explore' ? 'flush' : ''}`}>
        {tab === 'overview' && <Overview h={h} assigned={assigned[h.id] ?? {}} forecast={forecast.data} drivers={drivers.data} scores={scores.data} go={setTab} />}
        {tab === 'staffing' && <div className="page"><StaffingBoard h={h} days={days} assigned={assigned[h.id] ?? {}} defaults={staffing.data}
          setAssigned={(a) => setAssignedAll({ ...assigned, [h.id]: a })} /></div>}
        {tab === 'patients' && <div className="page"><OutreachBoard h={h} sent={sent[h.id] ?? {}} setSent={(x) => setSentAll({ ...sent, [h.id]: x })} /></div>}
        {tab === 'explore' && <App embedHospitalId={h.id} />}
      </div>
    </div>
  )
}
