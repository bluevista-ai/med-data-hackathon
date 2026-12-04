import { useEffect, useState, type ReactNode } from 'react'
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
  const isNetAdmin = session.kind === 'network' || (session.kind === 'hospital' && session.viaNetwork)
  const current = session.kind === 'hospital' ? net.data.hospitals.find((x) => x.id === session.id) : undefined
  const trendFor = (id: string) => {
    const x = net.data!.hospitals.find((y) => y.id === id)!
    const f = x.area_forecast?.[1]
    const pct = x.area_latest && f ? 100 * (f / x.area_latest - 1) : null
    return pct === null ? 'steady' : pct >= 15 ? 'rising' : pct <= -10 ? 'falling' : 'steady'
  }
  const ICONS: Record<string, string> = { overview: '◎', staffing: '▦', patients: '✉', explore: '◍' }

  // Stripe-style shell: sidebar navigation on the left, page on the right.
  const shell = (title: string, sub: string, body: ReactNode, flush = false) => (
    <div className="app">
      <aside className="sidenav">
        <div className="brand">Surge Watch</div>
        <button className="scope" onClick={() => { if (isNetAdmin) setSession({ kind: 'network' }) }} title={isNetAdmin ? 'Network overview' : ''}>
          <span className="s1">{current && !isNetAdmin ? current.name : net.data!.network}</span>
          <span className="s2">{isNetAdmin ? `Network admin · ${net.data!.hospitals.length} hospitals` : `Hospital admin · ${current?.city}, ${current?.state}`}</span>
        </button>
        {isNetAdmin && (
          <button className={`navitem ${session.kind === 'network' ? 'active' : ''}`} onClick={() => setSession({ kind: 'network' })}>
            <span className="ic">⌂</span>Network overview
          </button>
        )}
        {current && <>
          <div className="navlabel">{current.name}</div>
          {TABS.map((t) => (
            <button key={t.id} className={`navitem ${tab === t.id ? 'active' : ''}`} onClick={() => setTab(t.id)}>
              <span className="ic">{ICONS[t.id]}</span>{t.label}
            </button>
          ))}
        </>}
        {isNetAdmin && <>
          <div className="navlabel">Hospitals</div>
          {net.data!.hospitals.map((x) => (
            <button key={x.id} className={`navitem ${current?.id === x.id ? 'active' : ''}`}
              onClick={() => { setSession({ kind: 'hospital', id: x.id, viaNetwork: true }); if (tab === 'explore') setTab('overview') }}>
              <span className="ic">·</span>{x.name}<span className={`dot2 ${trendFor(x.id)}`} title={trendFor(x.id)} />
            </button>
          ))}
        </>}
        <div className="sidefoot">
          <span className="demo-pill" title={net.data!.note}>Demo · simulated patients and staff</span>
          <button className="navitem" onClick={reset}><span className="ic">↺</span>Reset demo</button>
          <button className="navitem" onClick={() => setSession({ kind: 'login' })}><span className="ic">⇥</span>Log out</button>
        </div>
      </aside>
      <main className="main">
        <header className="mainhead">
          <h1>{title}</h1><span className="sub">{sub}</span>
          <span className="spacer" />
          <span className="sub">Week of {new Date(days[0] + 'T12:00:00').toLocaleDateString('en-US', { month: 'short', day: 'numeric' })} · public data + simulated EHR</span>
        </header>
        <div className={`dash-body ${flush ? 'flush' : ''}`}>{body}</div>
      </main>
    </div>
  )

  if (session.kind === 'network') {
    return shell('Network overview', `${net.data.network} · next 2 weeks`,
      <NetworkView net={net.data} assignedFor={(id) => assigned[id] ?? {}}
        onOpen={(id) => { setSession({ kind: 'hospital', id, viaNetwork: true }); setTab('overview') }} />)
  }

  const h = current
  if (!h) return <div className="page">Hospital not in the demo network. <button onClick={() => setSession({ kind: 'login' })}>Back</button></div>
  const label = TABS.find((t) => t.id === tab)?.label ?? 'Overview'
  return shell(label, `${h.name} · ${h.city}, ${h.state} · ${h.beds} beds`, <>
    {tab === 'overview' && <Overview h={h} assigned={assigned[h.id] ?? {}} forecast={forecast.data} drivers={drivers.data} scores={scores.data} go={setTab} />}
    {tab === 'staffing' && <div className="page"><StaffingBoard h={h} days={days} assigned={assigned[h.id] ?? {}} defaults={staffing.data}
      setAssigned={(a) => setAssignedAll({ ...assigned, [h.id]: a })} /></div>}
    {tab === 'patients' && <div className="page"><OutreachBoard h={h} sent={sent[h.id] ?? {}} setSent={(x) => setSentAll({ ...sent, [h.id]: x })} /></div>}
    {tab === 'explore' && <App embedHospitalId={h.id} />}
  </>, tab === 'explore')
}
