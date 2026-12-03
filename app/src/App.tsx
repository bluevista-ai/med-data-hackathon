import { useMemo, useState } from 'react'
import MapView, { VIEWS, type ViewState } from './MapView'
import ForecastChart from './ForecastChart'
import { useJson } from './data'
import type { ForecastFile, Hospital, Role, ScoresFile, TargetId } from './types'

const ROLES: Record<Role, string> = {
  staffing: 'Staffing lead',
  population: 'Population health',
  executive: 'Executive',
}

export default function App() {
  const hospitals = useJson<{ hospitals: Hospital[] }>('hospitals.json')
  const forecast = useJson<ForecastFile>('forecast_state.json')
  const scores = useJson<ScoresFile>('scores.json')

  const [selected, setSelected] = useState<Hospital | null>(null)
  const [role, setRole] = useState<Role>('staffing')
  const [target, setTarget] = useState<TargetId>('resp_adm_per100k')
  const [horizon, setHorizon] = useState(2)
  const [is3d, setIs3d] = useState(true)
  const [toggles, setToggles] = useState<Record<string, boolean>>({})
  const [view, setView] = useState<ViewState>({ ...VIEWS.US, pitch: 45, bearing: 0 })

  const fly = (key: keyof typeof VIEWS) =>
    setView({ ...VIEWS[key], pitch: is3d ? 45 : 0, bearing: 0, transitionDuration: 1200 })

  const stateCode = selected?.state ?? 'UT'
  const sf = forecast.data?.states[stateCode]
  const unit = forecast.data?.targets[target].unit ?? ''
  const point = sf?.forecast.find((f) => f.target === target && f.horizon === horizon)
  const groups = scores.data?.groups ?? []
  const isOn = (id: string, always?: boolean) => always || (toggles[id] ?? true)

  const baseline = useMemo(() => {
    const scope = stateCode === 'UT' || stateCode === 'CA' ? stateCode : 'US (all states)'
    return scores.data?.baselines.filter((b) => b.scope === scope && b.season === '2025-26' && b.horizon === horizon)
  }, [scores.data, stateCode, horizon])

  const error = hospitals.error || forecast.error || scores.error

  return (
    <div className="shell">
      <header className="topbar">
        <div className="brand">Surge Watch</div>
        <div className="claimed">
          {selected ? (
            <>
              <b>{selected.name}</b> <span className="muted">{selected.city}, {selected.state}</span>
            </>
          ) : (
            <span className="muted">Click a hospital on the map to claim it</span>
          )}
        </div>
        <label>
          Role
          <select value={role} onChange={(e) => setRole(e.target.value as Role)}>
            {Object.entries(ROLES).map(([k, v]) => <option key={k} value={k}>{v}</option>)}
          </select>
        </label>
        <label>
          Weeks ahead
          <select value={horizon} onChange={(e) => setHorizon(Number(e.target.value))}>
            {[1, 2, 3].map((h) => <option key={h} value={h}>{h}</option>)}
          </select>
        </label>
        <label className="slider">
          Week
          <input type="range" min={0} max={0} value={0} disabled title="Season replay arrives in Phase 3" />
          <span className="muted">{sf?.issued_for_week ?? ''}</span>
        </label>
      </header>

      <aside className="panel left">
        <h2>Factors</h2>
        <p className="muted small">Switch a group off to see the forecast without it. Accuracy gain per group arrives with the Phase 2 model.</p>
        {groups.map((g) => (
          <div key={g.id} className={`factor ${isOn(g.id, g.always_on) ? 'on' : 'off'}`}>
            <label>
              <input
                type="checkbox"
                checked={isOn(g.id, g.always_on)}
                disabled={g.always_on}
                onChange={(e) => setToggles({ ...toggles, [g.id]: e.target.checked })}
              />
              {g.name}
              {g.always_on && <span className="tag">always on</span>}
            </label>
            <div className="signals">{g.signals.join(' · ')}</div>
            <div className="lift muted">Accuracy gain: pending</div>
          </div>
        ))}
      </aside>

      <main className="mapwrap">
        <MapView
          hospitals={hospitals.data?.hospitals ?? []}
          forecast={forecast.data}
          target={target}
          horizon={horizon}
          selectedId={selected?.id ?? null}
          onSelect={(h) => {
            setSelected(h)
            setView({ longitude: h.lon as number, latitude: h.lat as number, zoom: 8.5,
              pitch: is3d ? 50 : 0, bearing: 0, transitionDuration: 1200 })
          }}
          viewState={view}
          onViewState={setView}
        />
        <div className="mapcontrols">
          <button onClick={() => fly('US')}>US</button>
          <button onClick={() => fly('UT')}>Utah</button>
          <button onClick={() => fly('CA')}>California</button>
          <button onClick={() => { setIs3d(!is3d); setView({ ...view, pitch: is3d ? 0 : 45, transitionDuration: 600 }) }}>
            {is3d ? '2D' : '3D'}
          </button>
        </div>
        <div className="legend">
          Column height: forecast · Color vs same week last year:
          <span className="sw" style={{ background: 'rgb(70,160,220)' }} /> falling
          <span className="sw" style={{ background: 'rgb(90,200,140)' }} /> steady
          <span className="sw" style={{ background: 'rgb(245,190,70)' }} /> rising
          <span className="sw" style={{ background: 'rgb(235,85,80)' }} /> high
        </div>
        {error && <div className="error">Could not load data: {error}</div>}
      </main>

      <aside className="panel right">
        <h2>{stateCode} forecast <span className="tag">{ROLES[role]}</span></h2>
        <div className="tabs">
          {forecast.data && (Object.keys(forecast.data.targets) as TargetId[]).map((t) => (
            <button key={t} className={t === target ? 'active' : ''} onClick={() => setTarget(t)}>
              {forecast.data!.targets[t].name}
            </button>
          ))}
        </div>
        {sf && point ? (
          <>
            <div className="bignum">
              {point.value.toFixed(1)} <span className="unit">{unit}</span>
            </div>
            <div className="muted small">
              Week ending {point.week} ({horizon} week{horizon > 1 ? 's' : ''} ahead) · <span className="lbl est">estimated</span>
              {point.last_year !== null && <> · same week last year {point.last_year.toFixed(1)}</>}
            </div>
            <ForecastChart s={sf} target={target} unit={unit} />
            <div className="muted small">
              <span className="lbl obs">observed</span> line through {sf.latest_data_week} ·{' '}
              <span className="lbl est">estimated</span> dots · grey bars = 2024 reporting gap
            </div>
            <div className="note">{forecast.data?.model_note}</div>
            {baseline && baseline.length > 0 && (
              <div className="baseline">
                <b>Bar to beat</b> ({horizon} wk ahead, 2025–26 test season, average error):
                {baseline.map((b) => (
                  <div key={b.model}>{b.model.replaceAll('_', ' ')}: {b.mae.toFixed(2)}</div>
                ))}
              </div>
            )}
          </>
        ) : (
          <p className="muted">Loading…</p>
        )}
        <div className="placeholder">
          {role === 'staffing' && 'Staffing view (extra beds → RN shifts → cost) arrives in Phase 3.'}
          {role === 'population' && 'Outreach list (places and groups, never people) arrives in Phase 3.'}
          {role === 'executive' && 'Executive summary arrives in Phase 3.'}
        </div>
      </aside>
    </div>
  )
}
