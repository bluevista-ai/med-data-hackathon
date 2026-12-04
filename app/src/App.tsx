import { useEffect, useMemo, useState } from 'react'
import MapView, { VIEWS, type ViewState } from './MapView'
import ForecastChart from './ForecastChart'
import Welcome from './Welcome'
import Drivers from './Drivers'
import TrackRecord from './TrackRecord'
import { ExecutiveView, Headline, OutreachView, StaffingView } from './RoleViews'
import Methods, { type SourcesFile } from './Methods'
import { nwsAlertsByCounty, radarTileUrl } from './liveLayers'
import { useJson } from './data'
import type { AreaFile, DriversFile, ForecastFile, ForecastPoint, Hospital, HospitalForecastFile, OutreachFile, Role, Scenario, ScenariosFile, ScoresFile, StaffingDefaults, TargetId } from './types'

const ROLES: Record<Role, string> = {
  staffing: 'Staffing lead',
  population: 'Population health',
  executive: 'Executive',
}

// The full forecast explorer. Embedded in a hospital's dashboard it opens on that
// hospital, skips its own start screen and leaves the page address alone.
export default function App({ embedHospitalId }: { embedHospitalId?: string } = {}) {
  const hospitals = useJson<{ hospitals: Hospital[] }>('hospitals.json')
  const forecast = useJson<ForecastFile>('forecast_state.json')
  const scores = useJson<ScoresFile>('scores.json')
  const drivers = useJson<DriversFile>('drivers.json')
  const areas = useJson<AreaFile>('forecast_area.json')
  const hospNums = useJson<HospitalForecastFile>('hospital_forecast.json')
  const outreach = useJson<OutreachFile>('outreach.json')
  const staffing = useJson<StaffingDefaults>('staffing_defaults.json')
  const sources = useJson<SourcesFile>('sources.json')
  const scen = useJson<ScenariosFile>('scenarios.json')
  const [scenario, setScenario] = useState<Scenario>('none')
  const [showMethods, setShowMethods] = useState(false)
  const [replayIdx, setReplayIdx] = useState<number | null>(null) // null = live
  const [showRisk, setShowRisk] = useState(false)
  const [layersOn, setLayersOn] = useState({ radar: false, alerts: false, smoke: false, air: false })
  const [radar, setRadar] = useState<string | null>(null)
  const [alerts, setAlerts] = useState<Record<string, { events: string[]; severity: string }> | null>(null)
  const [smokeDate, setSmokeDate] = useState<string | null>(null) // a past example day, or null = latest
  const airData = useJson<{ points: { name: string; lat: number; lon: number; aqi: number; valid: string; param: string }[] }>('air.json')
  useEffect(() => { if (layersOn.radar && !radar) radarTileUrl().then(setRadar).catch(() => null) }, [layersOn.radar, radar])
  useEffect(() => { if (layersOn.alerts && !alerts) nwsAlertsByCounty().then(setAlerts).catch(() => setAlerts({})) }, [layersOn.alerts, alerts])
  const toggleLayer = (k: keyof typeof layersOn) => setLayersOn({ ...layersOn, [k]: !layersOn[k] })
  const [mapReady, setMapReady] = useState(false)
  // Fallback: if the basemap is slow or blocked, restore a linked hospital anyway.
  useEffect(() => {
    const t = setTimeout(() => setMapReady(true), 3000)
    return () => clearTimeout(t)
  }, [])

  // The claimed hospital and role live in the page address, so links are shareable.
  const params = new URLSearchParams(window.location.search)
  const [selected, setSelected] = useState<Hospital | null>(null)
  // Captured once: the address is rewritten as soon as the hospital list loads.
  const [initialId, setInitialId] = useState<string | null>(() => embedHospitalId ?? params.get('h'))
  const [role, setRole] = useState<Role>((params.get('role') as Role) in ROLES ? (params.get('role') as Role) : 'staffing')
  const [target, setTarget] = useState<TargetId>('resp_adm_per100k')
  const [horizon, setHorizon] = useState(2)
  const [is3d, setIs3d] = useState(true)
  const [toggles, setToggles] = useState<Record<string, boolean>>({})
  const [view, setView] = useState<ViewState>({ ...VIEWS.US, pitch: 45, bearing: 0 })
  // Explore mode skips the start screen (national map, no hospital).
  const [explore, setExplore] = useState(!!embedHospitalId)
  // What the map shows once a hospital is claimed: its area, its state, or the US.
  const [mapScope, setMapScope] = useState<'area' | 'state' | 'us'>('area')
  const [showFactors, setShowFactors] = useState(false)

  const claim = (h: Hospital, animate = true) => {
    setSelected(h)
    setMapScope('area')
    if (h.lat !== null && h.lon !== null)
      setView({ longitude: h.lon, latitude: h.lat, zoom: 8.5, pitch: is3d ? 50 : 0, bearing: 0,
        transitionDuration: animate ? 1200 : 0 })
  }

  // Restore a claimed hospital from the address once the list and the basemap
  // have loaded (moving the map before the basemap loads left it blank).
  useEffect(() => {
    if (!mapReady || !initialId || !hospitals.data) return
    const h = hospitals.data.hospitals.find((x) => x.id === initialId)
    setInitialId(null)
    if (h) claim(h, true)
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [hospitals.data, mapReady, initialId])

  // Write the address only after the hospital list has loaded; otherwise the
  // first render would wipe ?h= before it can be restored above.
  useEffect(() => {
    if (embedHospitalId || !hospitals.data || initialId) return // wait until a linked hospital is restored
    const q = new URLSearchParams()
    if (selected) q.set('h', selected.id)
    q.set('role', role)
    window.history.replaceState(null, '', `?${q.toString()}`)
  }, [selected, role, hospitals.data, initialId])

  const fly = (key: keyof typeof VIEWS) =>
    setView({ ...VIEWS[key], pitch: is3d ? 45 : 0, bearing: 0, transitionDuration: 1200 })

  const stateCode = selected?.state ?? 'UT'
  const sf = forecast.data?.states[stateCode]
  const unit = forecast.data?.targets[target].unit ?? ''
  const groups = scores.data?.groups ?? []
  const area = selected?.hsa_id ? areas.data?.areas[selected.hsa_id] : undefined
  const nums = selected ? hospNums.data?.hospitals[selected.id] : undefined
  // Experimental groups start switched off; the default model leaves them out.
  const defaultOn = (id: string) => groups.find((g) => g.id === id)?.default_on ?? true
  const isOn = (id: string, always?: boolean) => always || (toggles[id] ?? defaultOn(id))
  const scope = stateCode === 'UT' || stateCode === 'CA' ? stateCode : 'US (all states)'

  // The toggle version matching the switches: its own model, trained without the
  // groups that are off. It predicts the main target with a best guess only.
  const comboKey = ['season', ...groups.filter((g) => !g.always_on && isOn(g.id)).map((g) => g.id)].join('+')
  const fullKey = scores.data?.default_key ?? ['season', ...groups.filter((g) => !g.always_on).map((g) => g.id)].join('+')
  const combo = scores.data?.combinations.find((c) => c.key === comboKey)
  const fullCombo = scores.data?.combinations.find((c) => c.key === fullKey)
  const isFull = comboKey === fullKey
  const togglesApply = target === scores.data?.target && !isFull && !!combo

  // Scenario values for the main target (high end of the range, or a snowstorm).
  const scenVals = scenario === 'high_end' || scenario === 'snowstorm' ? scen.data?.forecast[scenario] ?? null : null
  const scenApplies = !!scenVals && target === scen.data?.target

  // Forecast points shown: the full model's, the toggle version's, or a scenario's.
  const points: ForecastPoint[] = useMemo(() => {
    const base = sf?.forecast ?? []
    if (scenApplies && scenVals) {
      const v = scenVals[stateCode] ?? []
      return base.map((f) => f.target === target ? { ...f, value: v[f.horizon - 1] ?? f.value, p10: null, p90: null } : f)
    }
    if (!togglesApply || !combo) return base
    const v = combo.forecast[stateCode] ?? []
    return base.map((f) => f.target === target ? { ...f, value: v[f.horizon - 1] ?? f.value, p10: null, p90: null } : f)
  }, [sf, togglesApply, combo, stateCode, target, scenApplies, scenVals])
  const point = points.find((f) => f.target === target && f.horizon === horizon)
  const fullPoint = sf?.forecast.find((f) => f.target === target && f.horizon === horizon)

  // Season replay: step through the held-out seasons' weeks.
  const replayWeeks = forecast.data?.states['UT']?.replay?.[target]?.[String(horizon)]?.weeks ?? []
  const replayWeek = replayIdx !== null ? replayWeeks[replayIdx] ?? null : null
  const replay = useMemo(() => {
    if (!replayWeek || !forecast.data) return null
    const value: Record<string, number> = {}, ratio: Record<string, number> = {}
    for (const [st, f] of Object.entries(forecast.data.states)) {
      const r = f.replay?.[target]?.[String(horizon)]
      const i = r ? r.weeks.indexOf(replayWeek) : -1
      if (!r || i < 0 || r.forecast[i] === null) continue
      value[st] = r.forecast[i] as number
      const cf = r.carry_forward[i]
      if (cf) ratio[st] = (r.forecast[i] as number) / cf
    }
    return { value, ratio }
  }, [replayWeek, forecast.data, target, horizon])
  const myReplay = sf?.replay?.[target]?.[String(horizon)]
  const ri = replayWeek && myReplay ? myReplay.weeks.indexOf(replayWeek) : -1

  const override = useMemo(() => {
    if (scenApplies && scenVals) {
      const out: Record<string, number> = {}
      for (const [st, v] of Object.entries(scenVals)) if (v[horizon - 1] !== null) out[st] = v[horizon - 1] as number
      return out
    }
    if (!togglesApply || !combo) return null
    const out: Record<string, number> = {}
    for (const [st, v] of Object.entries(combo.forecast)) if (v[horizon - 1] !== null) out[st] = v[horizon - 1] as number
    return out
  }, [togglesApply, combo, horizon, scenApplies, scenVals])

  const err = (key: 'combo' | 'full', season: string) =>
    (key === 'combo' ? combo : fullCombo)?.mae?.[scope]?.[season]?.[String(horizon)]
  const baseline = useMemo(
    () => scores.data?.baselines.filter((b) => b.scope === scope && b.season === '2025-26' && b.horizon === horizon),
    [scores.data, scope, horizon],
  )
  const bestBaseline = baseline && baseline.length ? Math.min(...baseline.map((b) => b.mae)) : null

  const error = hospitals.error || forecast.error || scores.error

  // Hospitals shown on the map, scoped to the claimed hospital.
  const shownHospitals = useMemo(() => {
    const all = hospitals.data?.hospitals ?? []
    if (!selected || mapScope === 'us') return all
    if (mapScope === 'state' || !selected.hsa_id) return all.filter((h) => h.state === selected.state)
    return all.filter((h) => h.hsa_id === selected.hsa_id)
  }, [hospitals.data, selected, mapScope])
  const setScope = (sc: 'area' | 'state' | 'us') => {
    setMapScope(sc)
    if (!selected) return
    if (sc === 'us') setView({ ...VIEWS.US, pitch: is3d ? 45 : 0, bearing: 0, transitionDuration: 1200 })
    else if (sc === 'state' && VIEWS[selected.state]) setView({ ...VIEWS[selected.state], pitch: is3d ? 45 : 0, bearing: 0, transitionDuration: 1200 })
    else if (selected.lat !== null && selected.lon !== null)
      setView({ longitude: selected.lon, latitude: selected.lat, zoom: sc === 'state' ? 6 : 8.5, pitch: is3d ? 50 : 0, bearing: 0, transitionDuration: 1200 })
  }
  const showWelcome = !selected && !explore && !initialId

  return (
    <div className={`shell ${showFactors ? '' : 'collapsed'} ${embedHospitalId ? 'embedded' : ''}`}>
      {showWelcome && (
        <Welcome hospitals={hospitals.data?.hospitals ?? []} role={role} setRole={setRole}
          onPick={(h) => claim(h)} onExplore={() => setExplore(true)} />
      )}
      <header className="topbar">
        {!embedHospitalId && <div className="brand">Surge Watch</div>}
        {!embedHospitalId && <div className="claimed">
          {selected ? (
            <>
              <span className="claimed-name"><b>{selected.name}</b> <span className="muted">{selected.city}, {selected.state}</span></span>
              <button className="nowrap" onClick={() => { setSelected(null); setExplore(false) }}>Change hospital</button>
            </>
          ) : (
            <button onClick={() => setExplore(false)}>Choose your hospital</button>
          )}
        </div>}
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
        <label>
          Scenario
          <select value={scenario} onChange={(e) => setScenario(e.target.value as Scenario)}>
            <option value="none">None (default forecast)</option>
            <option value="high_end">Plan for the high end</option>
            <option value="snowstorm">Snowstorm next week</option>
            <option value="vaccinate_seniors">Vaccinate 10% more seniors</option>
          </select>
        </label>
        <button onClick={() => setShowMethods(true)}>Methods</button>
        <label className="slider">
          Week
          <input type="range" min={0} max={replayWeeks.length} value={replayIdx ?? replayWeeks.length}
            onChange={(e) => { const v = Number(e.target.value); setReplayIdx(v >= replayWeeks.length ? null : v) }}
            title="Drag back to replay past seasons" />
          <span className={replayWeek ? 'toggled' : 'muted'}>{replayWeek ? `Replay: ${replayWeek}` : `Live: ${sf?.issued_for_week ?? ''}`}</span>
          {replayWeek && <button className="link" onClick={() => setReplayIdx(null)} title="Back to live">×</button>}
        </label>
      </header>

      {!showFactors && (
        <aside className="panel left rail">
          <button onClick={() => setShowFactors(true)} title="Show the data behind the forecast">Data sources ›</button>
        </aside>
      )}
      {showFactors && <aside className="panel left">
        <h2>Data sources <button className="link" onClick={() => setShowFactors(false)} title="Hide">‹</button></h2>
        <p className="muted small">
          Switch a group off to see the forecast from a model trained without it. Gain = how much lower the
          error is with the group than without it, on held-out seasons ({scope}).
        </p>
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
            {g.lift ? (
              <div className={`lift ${(g.lift[scope]?.drop_one_pct ?? 0) > 0 ? 'good' : 'muted'}`}>
                Accuracy gain: {(g.lift[scope]?.drop_one_pct ?? 0) > 0 ? '+' : ''}{g.lift[scope]?.drop_one_pct.toFixed(1)}%
                {g.experimental && <span className="tag" title="Didn't lower the error on held-out seasons; off by default">experimental</span>}
              </div>
            ) : !g.always_on && <div className="lift muted">Accuracy gain: pending</div>}
          </div>
        ))}
      </aside>}

      <main className="mapwrap">
        <MapView
          hospitals={shownHospitals}
          forecast={forecast.data}
          target={target}
          horizon={horizon}
          selectedId={selected?.id ?? null}
          onSelect={(h) => claim(h)}
          viewState={view}
          onViewState={setView}
          override={override}
          areas={areas.data}
          replay={replay}
          selectedHsa={selected?.hsa_id ?? null}
          showRisk={showRisk}
          onMapLoad={() => {
            setMapReady(true)
            // If the view moved before the basemap finished loading, nudge it so the basemap draws.
            setView((v) => ({ ...v, zoom: v.zoom + 0.0001, transitionDuration: 0 }))
          }}
          radarTiles={layersOn.radar ? radar : null}
          alerts={layersOn.alerts ? alerts : null}
          smokeUrl={layersOn.smoke ? `${import.meta.env.BASE_URL}data/smoke_${smokeDate ?? 'latest'}.geojson` : null}
          air={layersOn.air ? airData.data?.points ?? null : null}
        />
        <div className="mapcontrols">
          {selected ? (
            <>
              <button className={mapScope === 'area' ? 'active' : ''} onClick={() => setScope('area')}>My area</button>
              <button className={mapScope === 'state' ? 'active' : ''} onClick={() => setScope('state')}>My state</button>
              <button className={mapScope === 'us' ? 'active' : ''} onClick={() => setScope('us')}>All US</button>
            </>
          ) : (
            <>
              <button onClick={() => fly('US')}>US</button>
              <button onClick={() => fly('UT')}>Utah</button>
              <button onClick={() => fly('CA')}>California</button>
            </>
          )}
          <button onClick={() => { setIs3d(!is3d); setView({ ...view, pitch: is3d ? 0 : 45, transitionDuration: 600 }) }}>
            {is3d ? '2D' : '3D'}
          </button>
          <button className={showRisk ? 'active' : ''} onClick={() => setShowRisk(!showRisk)}>Community risk</button>
          <button className={layersOn.radar ? 'active' : ''} onClick={() => toggleLayer('radar')}>Radar</button>
          <button className={layersOn.alerts ? 'active' : ''} onClick={() => toggleLayer('alerts')}>Warnings</button>
          <button className={layersOn.smoke ? 'active' : ''} onClick={() => toggleLayer('smoke')}>Smoke{smokeDate ? ` ${smokeDate}` : ''}</button>
          <button className={layersOn.air ? 'active' : ''} onClick={() => toggleLayer('air')}>Air quality</button>
        </div>
        <div className="legend">
          {showRisk && <>Shading: community risk (lighter = lower, purple = higher) · </>}
          {layersOn.radar && <>Radar: RainViewer, last 10 min · </>}
          {layersOn.alerts && <>Warnings: NWS active alerts by county (red = extreme, orange = severe, yellow = moderate){alerts && ` (${Object.keys(alerts).length} counties)`} · </>}
          {layersOn.smoke && <>Smoke: NOAA satellite plumes {smokeDate ?? 'latest'} · </>}
          {layersOn.air && <>Air quality: AirNow next-day AQI (green good → purple very unhealthy) · </>}
          {selected?.hsa_id && <>Blue outline: your area · </>}
          Column height: forecast · Color vs {replayWeek ? 'the latest known week' : 'same week last year'}:
          <span className="sw" style={{ background: 'rgb(70,160,220)' }} /> falling
          <span className="sw" style={{ background: 'rgb(90,200,140)' }} /> steady
          <span className="sw" style={{ background: 'rgb(245,190,70)' }} /> rising
          <span className="sw" style={{ background: 'rgb(235,85,80)' }} /> high
        </div>
        {error && <div className="error">Could not load data: {error}</div>}
      </main>

      <aside className="panel right">
        {selected && <Headline role={role} h={selected} nums={nums} area={area} o={outreach.data} defaults={staffing.data} horizon={horizon} />}
        <h2>{selected ? `${stateCode} forecast` : `${stateCode} forecast (pick a hospital for yours)`} <span className="tag">{ROLES[role]}</span></h2>
        {selected && (
          <div className="profile small">
            <div><b>{selected.name}</b></div>
            <div className="muted">
              {selected.type} · {selected.er ? 'Emergency department' : 'No ER'}
              {selected.rating !== null && <> · {selected.rating}★ CMS rating</>}
            </div>
            <div className="muted">Area: {selected.hsa_name ?? 'not covered by CDC ER data'}</div>
            {area && area.forecast[horizon - 1] !== null && (
              <div>
                Area forecast: <b>{area.latest?.toFixed(1)} → {area.forecast[horizon - 1]?.toFixed(1)}</b> per 100k in {horizon} wk
                <span className="muted">
                  {area.local_data === false
                    ? ` (no area-level ER data from the CDC here, so this is the state forecast; risk ×${area.risk_multiplier})`
                    : ` (state forecast × local ER trend ${area.local_factor}; risk ×${area.risk_multiplier})`}
                </span> <span className="lbl est">estimated</span>
              </div>
            )}
            {selected.coord_quality === 'zip_center' && <div className="muted">Map position is the zip code center.</div>}
          </div>
        )}
        <div className="tabs">
          {forecast.data && (Object.keys(forecast.data.targets) as TargetId[]).map((t) => (
            <button key={t} className={t === target ? 'active' : ''} onClick={() => setTarget(t)}>
              {forecast.data!.targets[t].name}
            </button>
          ))}
        </div>
        {replayWeek && myReplay && ri >= 0 && (
          <div className="replaybox">
            <b>Replay: week ending {replayWeek}</b> ({stateCode}, {forecast.data?.targets[target].name.toLowerCase()})
            <div className="bignum small2">{myReplay.forecast[ri]?.toFixed(1)} <span className="unit">forecast {horizon} wk earlier</span></div>
            <div>Actual: <b>{myReplay.actual[ri]?.toFixed(1) ?? '–'}</b> · likely range {myReplay.p10[ri]?.toFixed(1)}–{myReplay.p90[ri]?.toFixed(1)} · carry forward {myReplay.carry_forward[ri]?.toFixed(1)}</div>
            <div className="muted small">Map columns show every state's forecast for this week. Held-out season: the model never trained on it.</div>
          </div>
        )}
        {scenario !== 'none' && scen.data && (
          <div className="replaybox">
            <b>Scenario: {scenario === 'high_end' ? 'plan for the high end' : scenario === 'snowstorm' ? 'snowstorm next week' : 'vaccinate 10% more seniors'}</b>
            <div className="small">{scen.data.notes[scenario]}</div>
            {scenario === 'vaccinate_seniors' && (() => {
              const st = scen.data.vaccinate_seniors.states[stateCode]
              const ar = selected?.hsa_id ? scen.data.vaccinate_seniors.areas[selected.hsa_id] : undefined
              return (
                <div className="small">
                  {ar && <div>Your area: about <b>{ar.averted_3wk}</b> fewer 65+ flu admissions over 3 weeks (of ~{ar.flu65_3wk} expected).</div>}
                  {st && <div>{stateCode}: about <b>{st.averted_3wk}</b> fewer (of ~{st.flu65_3wk}); 65+ flu vaccination is {st.coverage_65plus}% now.</div>}
                  <div className="muted">Estimated with assumed effectiveness; not a model run. <span className="lbl ass">assumed</span></div>
                </div>
              )
            })()}
            {scenario === 'snowstorm' && <div className="small muted">Weather earns only a small gain in the backtest, so a storm moves this forecast a little; injuries from snow aren't in the data.</div>}
            {scenario === 'high_end' && <div className="small muted">Shown for respiratory admissions and in the staffing view's bed numbers.</div>}
          </div>
        )}
        {sf && point ? (
          <>
            <div className="bignum">
              {point.value.toFixed(1)} <span className="unit">{unit}</span>
            </div>
            <div className="muted small">
              Week ending {point.week} ({horizon} week{horizon > 1 ? 's' : ''} ahead) · <span className="lbl est">estimated</span>
              {point.last_year !== null && <> · same week last year {point.last_year.toFixed(1)}</>}
            </div>
            {point.p10 !== null && point.p90 !== null && (
              <div className="small">Likely range {point.p10.toFixed(1)} – {point.p90.toFixed(1)} (80% of past outcomes fell in this range)</div>
            )}
            {togglesApply && fullPoint && (
              <div className="small toggled">
                Version with {groups.filter((g) => !g.always_on && isOn(g.id)).map((g) => g.name).join(', ') || 'season and history only'}.
                Default model: {fullPoint.value.toFixed(1)}.
              </div>
            )}
            <ForecastChart s={sf} target={target} unit={unit} points={points} />
            <div className="muted small">
              <span className="lbl obs">observed</span> line through {sf.latest_data_week} ·{' '}
              <span className="lbl est">estimated</span> dots · grey bars = 2024 reporting gap
            </div>
            {target === scores.data?.target && bestBaseline !== null && err('full', '2025-26') !== undefined && (
              <div className="baseline">
                <b>Accuracy</b> ({scope}, {horizon} wk ahead, held-out average error, lower is better)
                <table className="acc">
                  <thead><tr><td></td><td>2024–25</td><td>2025–26</td></tr></thead>
                  <tbody>
                    {!isFull && <tr className="toggled"><td>This version</td><td>{err('combo', '2024-25')?.toFixed(2)}</td><td>{err('combo', '2025-26')?.toFixed(2)}</td></tr>}
                    <tr><td>Default model</td><td>{err('full', '2024-25')?.toFixed(2)}</td><td>{err('full', '2025-26')?.toFixed(2)}</td></tr>
                    {(['carry_forward', 'same_week_last_year'] as const).map((m) => (
                      <tr key={m} className="muted"><td>{m.replaceAll('_', ' ')}</td>
                        {['2024-25', '2025-26'].map((se) => (
                          <td key={se}>{scores.data?.baselines.find((b) => b.scope === scope && b.season === se && b.horizon === horizon && b.model === m)?.mae.toFixed(2)}</td>
                        ))}
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
            <Drivers d={drivers.data} state={stateCode} target={target} horizon={horizon} groups={groups} on={(id) => isOn(id)} />
            {sf.replay?.[target]?.[String(horizon)] && (
              <TrackRecord r={sf.replay[target][String(horizon)]} unit={unit} horizon={horizon} marker={replayWeek} />
            )}
            <div className="note">{forecast.data?.model_note}</div>
          </>
        ) : (
          <p className="muted">Loading…</p>
        )}
        {role === 'staffing' && <StaffingView h={selected} nums={nums} area={area} defaults={staffing.data} horizon={horizon}
          occHigh={scenario === 'high_end' ? sf?.forecast.filter((f) => f.target === 'pct_inpt_occ').sort((a, b) => a.horizon - b.horizon).map((f) => f.p90) ?? null : null} />}
        {role === 'population' && <OutreachView o={outreach.data} state={stateCode} hsaId={selected?.hsa_id ?? null}
          onExample={(d) => { setSmokeDate(d); if (d) setLayersOn((l) => ({ ...l, smoke: true })) }} />}
        {role === 'executive' && <ExecutiveView h={selected} nums={nums} area={area} o={outreach.data} defaults={staffing.data} horizon={horizon} stateCode={stateCode} />}
      </aside>
      {showMethods && <Methods onClose={() => setShowMethods(false)} scores={scores.data} sources={sources.data} staffing={staffing.data} />}
    </div>
  )
}
