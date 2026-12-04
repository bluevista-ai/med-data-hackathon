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

// Hash routes work on GitHub Pages without server-side route fallback.
function fromUrl(): { s: Session; tab: string } {
  if (window.location.hash.startsWith('#/')) {
    const [route, hashQuery = ''] = window.location.hash.slice(2).split('?')
    const parts = route.split('/').filter(Boolean)
    const q = new URLSearchParams(hashQuery)
    if (parts[0] === 'hospitals' && parts[1]) {
      const requestedTab = parts[2] ?? ''
      const tab = TABS.some((t) => t.id === requestedTab) ? requestedTab : 'overview'
      return { s: { kind: 'hospital', id: decodeURIComponent(parts[1]), viaNetwork: q.get('admin') === 'network' }, tab }
    }
    if (parts[0] === 'network') return { s: { kind: 'network' }, tab: 'overview' }
    if (parts[0] === 'explore') return { s: { kind: 'explore' }, tab: 'overview' }
    return { s: { kind: 'login' }, tab: 'overview' }
  }

  // Read older query-string links and migrate them to hash routes on load.
  const q = new URLSearchParams(window.location.search)
  if (q.get('hospital')) {
    const requestedTab = q.get('tab') ?? ''
    const tab = TABS.some((t) => t.id === requestedTab) ? requestedTab : 'overview'
    return { s: { kind: 'hospital', id: q.get('hospital')!, viaNetwork: q.get('admin') === 'network' }, tab }
  }
  if (q.get('view') === 'network') return { s: { kind: 'network' }, tab: 'overview' }
  if (q.get('view') === 'explore' || q.get('h')) return { s: { kind: 'explore' }, tab: 'overview' }
  return { s: { kind: 'login' }, tab: 'overview' }
}

function routeFor(session: Session, tab: string): string {
  if (session.kind === 'network') return '#/network'
  if (session.kind === 'explore') return '#/explore'
  if (session.kind === 'hospital') {
    const admin = session.viaNetwork ? '?admin=network' : ''
    return `#/hospitals/${encodeURIComponent(session.id)}/${tab}${admin}`
  }
  return '#/login'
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
    const syncFromAddress = () => {
      const next = fromUrl()
      setSession(next.s)
      setTab(next.tab)
    }
    window.addEventListener('popstate', syncFromAddress)
    window.addEventListener('hashchange', syncFromAddress)
    return () => {
      window.removeEventListener('popstate', syncFromAddress)
      window.removeEventListener('hashchange', syncFromAddress)
    }
  }, [])

  useEffect(() => {
    if (window.location.hash.startsWith('#/')) return
    const search = init.s.kind === 'explore' ? window.location.search : ''
    window.history.replaceState(null, '', `${window.location.pathname}${search}${routeFor(init.s, init.tab)}`)
    // Initialize legacy query-string links once.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [])

  const navigate = (next: Session, nextTab = 'overview') => {
    const hash = routeFor(next, nextTab)
    const search = next.kind === 'explore' ? window.location.search : ''
    if (window.location.hash !== hash || window.location.search !== search) {
      window.history.pushState(null, '', `${window.location.pathname}${search}${hash}`)
    }
    setSession(next)
    setTab(nextTab)
  }

  const reset = () => {
    if (!confirm('Clear booked shifts and sent messages in this demo?')) return
    setAssignedAll({}); setSentAll({})
  }

  if (session.kind === 'explore') {
    return (
      <div className="root-explore">
        <button className="back-float" onClick={() => navigate({ kind: 'network' })}>← Intermountain demo</button>
        <App />
      </div>
    )
  }
  if (session.kind === 'login' || !net.data) {
    return <Login net={net.data} onNetwork={() => navigate({ kind: 'network' })}
      onHospital={(id) => navigate({ kind: 'hospital', id, viaNetwork: false })}
      onExplore={() => navigate({ kind: 'explore' })} />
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
  const openHospital = (id: string, t = 'overview') => navigate({ kind: 'hospital', id, viaNetwork: isNetAdmin }, t)
  const goTab = (nextTab: string) => {
    if (session.kind === 'hospital') navigate(session, nextTab)
  }

  // B+C soft console: sidebar on the left (sections, then the network's hospitals), page on the right.
  const shell = (body: ReactNode, flush = false) => (
    <div className="bc">
      <nav className="bc-nav" aria-label="Main">
        <div className="bc-brand"><Logo size={18} />Upstream</div>
        <div className="bc-who">{isNetAdmin ? `Network admin · ${net.data!.network}` : `Hospital admin · ${current?.city}, ${current?.state}`}</div>
        {isNetAdmin && (
          <button className={`bc-item ${session.kind === 'network' ? 'on' : ''}`} onClick={() => navigate({ kind: 'network' })}>Network</button>
        )}
        {current && <>
          {isNetAdmin && <div className="bc-label">{shortName(current.name)}</div>}
          {TABS.map((t) => {
            const n = t.id === 'staffing' ? openOf(current.id) : t.id === 'patients' ? reachOf(current.id) : null
            return (
              <button key={t.id} className={`bc-item ${tab === t.id ? 'on' : ''}`} onClick={() => goTab(t.id)}>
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
          <button className="bc-item sm" onClick={reset}>Reset demo</button>
          <button className="bc-item sm" onClick={() => navigate({ kind: 'login' })}>Log out</button>
        </div>
      </nav>
      <main className={`bc-main ${flush ? 'flush' : ''}`}>{body}</main>
    </div>
  )

  if (session.kind === 'network') {
    return shell(<NetworkView net={net.data} all={assigned} rates={rates} setAll={setAssignedAll} onOpen={openHospital} />)
  }

  const h = current
  if (!h) return <div className="page">Hospital not in the demo network. <button onClick={() => navigate({ kind: 'login' })}>Back</button></div>
  const head = (title: string) => (
    <header className="bc-head"><div><div className="pre">{h.name} · {h.city}, {h.state}</div><h1>{title}</h1></div></header>
  )
  return shell(<>
    {tab === 'overview' && <Overview h={h} days={days} assigned={assigned[h.id] ?? {}} drivers={drivers.data} scores={scores.data}
      forecast={forecast.data} reach={reachOf(h.id)} go={goTab} />}
    {tab === 'staffing' && <StaffingBoard h={h} net={net.data} days={days} all={assigned} rates={rates} update={updateFor(h.id)} />}
    {tab === 'patients' && <>{head('Patients and outreach')}<div className="bc-panel bc-pad"><OutreachBoard h={h} sent={sent[h.id] ?? {}} setSent={(x) => setSentAll({ ...sent, [h.id]: x })} /></div></>}
    {tab === 'explore' && <ForecastPage h={h} forecast={forecast.data} drivers={drivers.data} scores={scores.data} defaults={staffing.data} go={goTab} />}
  </>)
}
