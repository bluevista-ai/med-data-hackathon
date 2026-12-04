import { useMemo, useState } from 'react'
import type { AreaFile, DriversFile, ForecastFile, NetHospital, ScoresFile, StaffingDefaults } from './types'
import { useJson } from './data'
import TrackRecord from './TrackRecord'
import { staffingMath } from './RoleViews'
import { usd } from './netmath'
import { GEO } from './NetworkView'

type Geo = { type: 'Polygon' | 'MultiPolygon'; coordinates: number[][][] | number[][][][] }
type County = { properties: { fips: string; name: string; state: string; hsa: string | null }; geometry: Geo }
type Counties = { features: County[] }

const SHADES = ['#fdf1e6', '#fbd9b8', '#f6b07a', '#ec8a4a', '#d4622a']
// Five even groups of this state's areas by forecast admissions per 100k, so local differences show.
function shadeScale(areas: AreaFile | null, state: string, hz: number) {
  const vals = Object.values(areas?.areas ?? {}).filter((a) => a.state === state).map((a) => a.forecast[hz - 1]).filter((v): v is number => v != null).sort((a, b) => a - b)
  if (!vals.length) return { color: () => '#f4f5f7', legend: [] as { color: string; label: string }[] }
  const q = (p: number) => vals[Math.min(vals.length - 1, Math.floor(p * vals.length))]
  const cuts = [q(0.2), q(0.4), q(0.6), q(0.8)]
  const color = (v: number | null) => (v === null ? '#f4f5f7' : SHADES[cuts.filter((c) => v >= c).length])
  const edges = [vals[0], ...cuts, vals[vals.length - 1]]
  const legend = SHADES.map((c, i) => ({ color: c, label: `${edges[i].toFixed(1)}–${edges[i + 1].toFixed(1)}` }))
  return { color, legend }
}
const pctStr = (v: number | null) => (v === null ? '–' : `${v >= 0 ? '+' : ''}${v.toFixed(0)}%`)
const wk = (iso: string) => new Date(iso + 'T12:00:00').toLocaleDateString('en-US', { month: 'short', day: 'numeric' })

// Flat map of the hospital's state: each county shaded by its area's forecast change; your area outlined.
function StateMap({ counties, areas, state, hsa, hz, pin }: {
  counties: Counties | null; areas: AreaFile | null; state: string; hsa: string | null; hz: number; pin?: { lat: number; lon: number }
}) {
  const shapes = useMemo(() => {
    if (!counties) return null
    const feats = counties.features.filter((f) => f.properties.state === state)
    const rings = (g: Geo) => (g.type === 'Polygon' ? (g.coordinates as number[][][]) : (g.coordinates as number[][][][]).flat())
    let x0 = 180, x1 = -180, y0 = 90, y1 = -90
    for (const f of feats) for (const r of rings(f.geometry)) for (const [x, y] of r) { x0 = Math.min(x0, x); x1 = Math.max(x1, x); y0 = Math.min(y0, y); y1 = Math.max(y1, y) }
    const k = Math.cos((((y0 + y1) / 2) * Math.PI) / 180)
    const W = 440, H = 360, s = Math.min(W / ((x1 - x0) * k), H / (y1 - y0))
    const ox = (W - (x1 - x0) * k * s) / 2, oy = (H - (y1 - y0) * s) / 2
    const pr = (x: number, y: number) => [ox + (x - x0) * k * s, oy + (y1 - y) * s] as const
    const path = (g: Geo) => rings(g).map((r) => 'M' + r.map(([x, y]) => pr(x, y).map((v) => v.toFixed(1)).join(',')).join('L') + 'Z').join('')
    return { W, H, pr, feats: feats.map((f) => ({ f, d: path(f.geometry) })) }
  }, [counties, state])
  if (!shapes) return <div className="bc-note" style={{ height: 300, display: 'grid', placeItems: 'center' }}>Loading map…</div>
  const scale = shadeScale(areas, state, hz)
  const level = (id: string | null) => (id ? areas?.areas[id]?.forecast[hz - 1] ?? null : null)
  const mine = shapes.feats.filter(({ f }) => f.properties.hsa === hsa)
  const p = pin ? shapes.pr(pin.lon, pin.lat) : null
  return (
    <svg viewBox={`0 0 ${shapes.W} ${shapes.H}`} style={{ width: '100%', height: 'auto', display: 'block' }} role="img" aria-label={`${state} counties by forecast change`}>
      {shapes.feats.map(({ f, d }) => (
        <path key={f.properties.fips} d={d} fill={scale.color(level(f.properties.hsa))} stroke="#ffffff" strokeWidth="0.8">
          <title>{f.properties.name} County: {level(f.properties.hsa)?.toFixed(1) ?? 'no data'} per 100k in {hz} wk</title>
        </path>
      ))}
      {mine.map(({ f, d }) => <path key={'m' + f.properties.fips} d={d} fill="none" stroke="#15171a" strokeWidth="1.6" pointerEvents="none" />)}
      {p && <g pointerEvents="none"><circle cx={p[0]} cy={p[1]} r="7" fill="#3b9bf5" fillOpacity=".25" /><circle cx={p[0]} cy={p[1]} r="3.5" fill="#3b9bf5" stroke="#fff" strokeWidth="1.5" /></g>}
    </svg>
  )
}

// State history plus the forecast and its likely range.
function StateChart({ weeks, actual, fc, hz }: {
  weeks: string[]; actual: (number | null)[]; fc: { week: string; value: number; p10: number; p90: number }[]; hz: number
}) {
  const N = 20
  const hist = weeks.map((w, i) => ({ w, v: actual[i] })).filter((x) => x.v !== null).slice(-N) as { w: string; v: number }[]
  const n = hist.length + fc.length
  const W = 600, H = 210, L = 34, R = 12, T = 12, B = 24
  const max = Math.max(1, ...hist.map((x) => x.v), ...fc.map((x) => x.p90)) * 1.08
  const x = (i: number) => L + (i / (n - 1)) * (W - L - R)
  const y = (v: number) => T + (1 - v / max) * (H - T - B)
  const last = hist.length - 1
  const line = hist.map((p, i) => `${x(i)},${y(p.v)}`).join(' ')
  const fline = [`${x(last)},${y(hist[last].v)}`, ...fc.map((p, i) => `${x(last + 1 + i)},${y(p.value)}`)].join(' ')
  const band = [`${x(last)},${y(hist[last].v)}`, ...fc.map((p, i) => `${x(last + 1 + i)},${y(p.p90)}`), ...[...fc].reverse().map((p, i) => `${x(last + fc.length - i)},${y(p.p10)}`)].join(' ')
  const ticks = [0, max / 2, max].map((v) => Math.round(v))
  const sel = fc[hz - 1]
  return (
    <svg viewBox={`0 0 ${W} ${H}`} style={{ width: '100%', height: 'auto', display: 'block' }} role="img" aria-label="Respiratory admissions: recent weeks and forecast">
      {ticks.map((t) => <g key={t}><line x1={L} x2={W - R} y1={y(t)} y2={y(t)} stroke="#f1f2f4" /><text x={L - 6} y={y(t) + 4} textAnchor="end" fontSize="10" fill="#9ca3af" fontFamily="IBM Plex Mono">{t}</text></g>)}
      <rect x={x(last)} y={T} width={W - R - x(last)} height={H - T - B} fill="#f6f9fd" />
      <polygon points={band} fill="#3b9bf5" fillOpacity=".14" />
      <polyline points={line} fill="none" stroke="#15171a" strokeWidth="1.8" strokeLinejoin="round" />
      <polyline points={fline} fill="none" stroke="#3b9bf5" strokeWidth="2" strokeDasharray="5 4" />
      {sel && <><circle cx={x(last + hz)} cy={y(sel.value)} r="4.5" fill="#3b9bf5" stroke="#fff" strokeWidth="1.5" />
        <text x={x(last + hz) - 8} y={y(sel.value) - 10} textAnchor="end" fontSize="12" fill="#1d6fd6" fontFamily="IBM Plex Mono">{sel.value.toFixed(1)}</text></>}
      <text x={x(last) + 6} y={T + 12} fontSize="10.5" fill="#6b7280" fontFamily="Inter">forecast</text>
      <text x={L} y={H - 6} fontSize="10" fill="#9ca3af" fontFamily="Inter">{wk(hist[0].w)}</text>
      <text x={x(last)} y={H - 6} fontSize="10" fill="#9ca3af" fontFamily="Inter" textAnchor="middle">now</text>
      <text x={W - R} y={H - 6} fontSize="10" fill="#9ca3af" fontFamily="Inter" textAnchor="end">{wk(fc[fc.length - 1]?.week ?? hist[last].w)}</text>
    </svg>
  )
}

// Forecast and data for one hospital: its area and state only, in plain pieces.
export default function ForecastPage({ h, forecast, drivers, scores, defaults, go }: {
  h: NetHospital; forecast: ForecastFile | null; drivers: DriversFile | null; scores: ScoresFile | null
  defaults: StaffingDefaults | null; go: (tab: string) => void
}) {
  const [hz, setHz] = useState(2)
  const counties = useJson<Counties>('counties.geojson')
  const areas = useJson<AreaFile>('forecast_area.json')
  const sf = forecast?.states[h.state]
  const area = h.hsa_id ? areas.data?.areas[h.hsa_id] : undefined
  const aNow = area?.latest ?? null, aF = area?.forecast[hz - 1] ?? null
  const aPct = aNow && aF !== null ? 100 * (aF / aNow - 1) : null
  const fc = (sf?.forecast ?? []).filter((p) => p.target === 'resp_adm_per100k').sort((a, b) => a.horizon - b.horizon)
    .map((p) => ({ week: p.week, value: p.value, p10: p.p10 ?? p.value, p90: p.p90 ?? p.value }))
  const sNow = sf ? [...sf.actual.resp_adm_per100k].reverse().find((v) => v !== null) ?? null : null
  const sPct = sNow && fc[hz - 1] ? 100 * (fc[hz - 1].value / sNow - 1) : null

  const row = drivers?.states[h.state]?.resp_adm_per100k?.[String(hz)]
  const names = Object.fromEntries((scores?.groups ?? []).map((x) => [x.id, x.name]))
  const drv = Object.entries(row ?? {}).filter(([k, v]) => k !== 'baseline' && v !== null && Math.abs(v) >= 0.1)
    .map(([k, v]) => ({ k, name: names[k] ?? k, v: v as number })).sort((a, b) => Math.abs(b.v) - Math.abs(a.v)).slice(0, 5)
  const dmax = Math.max(1, ...drv.map((d) => Math.abs(d.v)))
  const replay = sf?.replay?.resp_adm_per100k?.[String(hz)]

  const rates = (defaults?.hourly_rate_usd ?? {}) as Record<string, number>
  const ratio = defaults?.patients_per_rn.med_surg ?? 5
  const weeks = [0, 1, 2].map((i) => {
    const extra = h.extra_beds[i] ?? 0
    const m = defaults ? staffingMath(extra, defaults, ratio, rates) : null
    return { extra, occ: h.occ_pct?.[i] ?? null, shifts: m?.shifts ?? 0, saved: m?.saved ?? 0 }
  })

  return (
    <>
      <header className="bc-head">
        <div><div className="pre">{h.name} · {h.city}, {h.state}</div><h1>Forecast and data</h1></div>
        <span className="bc-sp" />
        <div className="bc-seg" role="group" aria-label="Forecast horizon">
          {[1, 2, 3].map((x) => <button key={x} className={hz === x ? 'on' : ''} onClick={() => setHz(x)}>{x} wk</button>)}
        </div>
      </header>

      <div className="bc-grid5">
        <section className="bc-panel bc-pad s3">
          <div className="bc-h2"><h2>Respiratory admissions</h2><span className="mut">per 100k people per week</span></div>
          <div className="bc-fstats">
            <div><div className="l">Your area now</div><div className="mono v">{aNow?.toFixed(1) ?? '–'}</div></div>
            <div><div className="l">Your area in {hz} wk</div><div className="mono v" style={{ color: 'var(--bad)' }}>{aF?.toFixed(1) ?? '–'} <span>{pctStr(aPct)}</span></div></div>
            <div><div className="l">{h.state} in {hz} wk</div><div className="mono v">{fc[hz - 1]?.value.toFixed(1) ?? '–'} <span>{pctStr(sPct)}</span></div></div>
            <div><div className="l">Likely range ({h.state})</div><div className="mono v sm">{fc[hz - 1] ? `${fc[hz - 1].p10.toFixed(1)}–${fc[hz - 1].p90.toFixed(1)}` : '–'}</div></div>
          </div>
          {sf && fc.length > 0 && <StateChart weeks={sf.actual.weeks} actual={sf.actual.resp_adm_per100k} fc={fc} hz={hz} />}
          <div className="bc-note">Black: {h.state} actual. Blue: forecast, shaded where it will likely land. Your area ({area?.name ?? h.area}) follows the state, scaled by its own ER trend.</div>
        </section>

        <section className="bc-panel bc-pad s2">
          <div className="bc-h2"><h2>{h.state} in {hz} wk</h2><span className="mut">admissions per 100k · your area outlined</span></div>
          <div style={{ marginTop: 10 }}>
            <StateMap counties={counties.data} areas={areas.data} state={h.state} hsa={h.hsa_id} hz={hz} pin={GEO[h.id]} />
          </div>
          <div className="bc-legend" style={{ gap: 10 }}>
            {shadeScale(areas.data, h.state, hz).legend.map((b) => <span key={b.label}><i style={{ background: b.color }} />{b.label}</span>)}
          </div>
        </section>
      </div>

      <div className="bc-grid5">
        <section className="bc-panel bc-pad s2" style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
          <div className="bc-h2"><h2>What's driving it</h2><span className="mut">{h.state}, {hz} wk ahead</span></div>
          {drv.map((d, i) => (
            <div key={d.k} style={{ display: 'grid', gridTemplateColumns: '110px 1fr 56px', gap: 10, alignItems: 'center' }}>
              <span style={{ color: 'var(--ink2)' }}>{d.name.replace(' and calendar', '')}</span>
              <span className="bc-bar"><span style={{ width: `${Math.max(2, (Math.abs(d.v) / dmax) * 100)}%`, background: d.v < 0 ? '#9fd3b0' : i === 0 ? 'var(--accent)' : '#c3c7ce' }} /></span>
              <span className="mono" style={{ textAlign: 'right' }}>{d.v > 0 ? '+' : ''}{d.v.toFixed(1)}%</span>
            </div>
          ))}
          <p className="bc-note" style={{ margin: '6px 0 0' }}>How much each kind of public data pushes the forecast, compared with the latest week.</p>
        </section>
        <section className="bc-panel bc-pad s3">
          {replay ? <TrackRecord r={replay} unit="per 100k" horizon={hz} /> : <div className="bc-note">No track record for {h.state}.</div>}
          <p className="bc-note" style={{ margin: '4px 0 0' }}>Tested on two flu seasons the model never saw, against "next week looks like this week."</p>
        </section>
      </div>

      <section className="bc-panel">
        <div className="bc-ph">
          <h2>What it means for staffing</h2><span className="mut">patients in beds vs now, and the nurse shifts to plan</span>
          <span className="bc-sp" /><button className="bc-btn sm" onClick={() => go('staffing')}>Open staffing board</button>
        </div>
        <div className="bc-staff3">
          {weeks.map((w, i) => (
            <div key={i} className={hz === i + 1 ? 'on' : ''}>
              <div className="l">{i === 0 ? 'Next week' : `In ${i + 1} weeks`}</div>
              <div className="mono big" style={{ color: w.extra > 0 ? 'var(--bad)' : 'var(--good)' }}>{w.extra >= 0 ? '+' : ''}{Math.round(w.extra)} <span>patients</span></div>
              <div className="mono row">{w.occ !== null ? `${w.occ.toFixed(0)}% beds full` : ''}</div>
              <div className="mono row">{w.shifts > 0 ? `${Math.round(w.shifts)} extra nurse shifts · saves ${usd(w.saved)} if booked now` : 'no extra shifts needed'}</div>
            </div>
          ))}
        </div>
      </section>
    </>
  )
}
