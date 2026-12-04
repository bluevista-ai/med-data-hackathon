import { useEffect, useState, type ReactNode } from 'react'
import Logo from './Logo'
import App from './App'
import Login from './Login'
import NetworkView from './NetworkView'
import Overview from './Overview'
import StaffingBoard from './StaffingBoard'
import OutreachBoard from './OutreachBoard'
import ForecastPage from './ForecastPage'
import { useJson } from './data'
import type { DriversFile, ForecastFile, NetworkFile, ScoresFile, StaffingDefaults } from './types'
import { openIn, shortName, type AllAssigned } from './netmath'
import './console.css'

type Session = { kind: 'login' } | { kind: 'network' } | { kind: 'hospital'; id: string; viaNetwork: boolean } | { kind: 'explore' }
const TABS = [
  { id: 'overview', label: 'Overview' },
  { id: 'staffing', label: 'Staffing' },
  { id: 'patients', label: 'Patients' },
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
  const [assigned, setAssignedAll] = useState<AllAssigned>(() => load('sw-assigned', {}))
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
  const hs = net.data.hospitals
  const rates = staffing.data?.hourly_rate_usd ?? { staff_rn: 45, overtime_rn: 67.5, agency_rn: 90.54 }
  const isNetAdmin = session.kind === 'network' || (session.kind === 'hospital' && session.viaNetwork)
  const current = session.kind === 'hospital' ? hs.find((x) => x.id === session.id) : undefined
  const week1 = [0, 1, 2, 3, 4, 5, 6]
  const openOf = (id: string) => openIn(hs.find((x) => x.id === id)!, assigned[id] ?? {}, week1)
  const reachOf = (id: string) => {
    const x = hs.find((y) => y.id === id)!
    return x.patients.filter((p) => p.flags.some((f) => f.type === 'virus') && !sent[id]?.[`virus|${p.id}`]).length
  }
  // Updates go through a function so delayed replies (simulated texts) never overwrite newer bookings.
  const updateFor = (id: string) => (fn: (a: Record<string, string[]>) => Record<string, string[]>) =>
    setAssignedAll((all) => ({ ...all, [id]: fn(all[id] ?? {}) }))
  const openHospital = (id: string, t = 'overview') => { setSession({ kind: 'hospital', id, viaNetwork: isNetAdmin }); setTab(t) }

  // B+C soft console: sidebar on the left (sections, then the network's hospitals), page on the right.
  const shell = (body: ReactNode, flush = false) => (
    <div className="bc">
      <nav className="bc-nav" aria-label="Main">
        <div className="bc-brand"><Logo size={18} />Upstream</div>
        <div className="bc-who">{isNetAdmin ? `Network admin · ${net.data!.network}` : `Hospital admin · ${current?.city}, ${current?.state}`}</div>
        {isNetAdmin && (
          <button className={`bc-item ${session.kind === 'network' ? 'on' : ''}`} onClick={() => setSession({ kind: 'network' })}>Network</button>
        )}
        {current && <>
          {isNetAdmin && <div className="bc-label">{shortName(current.name)}</div>}
          {TABS.map((t) => {
            const n = t.id === 'staffing' ? openOf(current.id) : t.id === 'patients' ? reachOf(current.id) : null
            return (
              <button key={t.id} className={`bc-item ${tab === t.id ? 'on' : ''}`} onClick={() => setTab(t.id)}>
                {t.label}{n !== null && <span className="mono" style={{ color: t.id === 'staffing' && n > 0 ? 'var(--bad)' : 'var(--ink3)' }}>{n}</span>}
              </button>
            )
          })}
        </>}
        {isNetAdmin && <>
          <div className="bc-label">{net.data!.network}</div>
          {hs.map((x) => {
            const n = openOf(x.id)
            return (
              <button key={x.id} className={`bc-item sm ${current?.id === x.id ? 'sel' : ''}`}
                onClick={() => openHospital(x.id, tab)}>
                <span>{shortName(x.name)}</span><span className="mono" style={{ color: n >= 10 ? 'var(--bad)' : 'var(--ink3)' }}>{n}</span>
              </button>
            )
          })}
        </>}
        <div className="bc-foot">
          <div className="bc-demo" title={net.data!.note}>Demo: forecasts use real public data; patients and staff are simulated.</div>
          <button className="bc-item sm" onClick={reset}>Reset demo</button>
          <button className="bc-item sm" onClick={() => setSession({ kind: 'login' })}>Log out</button>
        </div>
      </nav>
      <main className={`bc-main ${flush ? 'flush' : ''}`}>{body}</main>
    </div>
  )

  if (session.kind === 'network') {
    return shell(<NetworkView net={net.data} all={assigned} rates={rates} setAll={setAssignedAll} onOpen={openHospital} />)
  }

  const h = current
  if (!h) return <div className="page">Hospital not in the demo network. <button onClick={() => setSession({ kind: 'login' })}>Back</button></div>
  const head = (title: string) => (
    <header className="bc-head"><div><div className="pre">{h.name} · {h.city}, {h.state}</div><h1>{title}</h1></div></header>
  )
  return shell(<>
    {tab === 'overview' && <Overview h={h} days={days} assigned={assigned[h.id] ?? {}} drivers={drivers.data} scores={scores.data}
      forecast={forecast.data} reach={reachOf(h.id)} go={setTab} />}
    {tab === 'staffing' && <StaffingBoard h={h} net={net.data} days={days} all={assigned} rates={rates} update={updateFor(h.id)} />}
    {tab === 'patients' && <>{head('Patients and outreach')}<div className="bc-panel bc-pad"><OutreachBoard h={h} sent={sent[h.id] ?? {}} setSent={(x) => setSentAll({ ...sent, [h.id]: x })} /></div></>}
    {tab === 'explore' && <ForecastPage h={h} forecast={forecast.data} drivers={drivers.data} scores={scores.data} defaults={staffing.data} go={setTab} />}
  </>)
}
