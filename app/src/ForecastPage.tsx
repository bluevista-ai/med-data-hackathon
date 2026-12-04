import { useEffect, useMemo, useState } from 'react'
import type { AreaFile, DriversFile, ForecastFile, NetHospital, ScoresFile, StaffingDefaults } from './types'
import { useJson } from './data'
import TrackRecord from './TrackRecord'
import { staffingMath } from './RoleViews'
import { usd } from './netmath'

type Geo = { type: 'Polygon' | 'MultiPolygon'; coordinates: number[][][] | number[][][][] }
type County = { properties: { fips: string; name: string; state: string; hsa: string | null }; geometry: Geo }
type Counties = { features: County[] }

// Radar scale: one fixed color ramp (admissions per 100k per week) for every week, like a weather radar.
const RAMP: { max: number; color: string }[] = [
  { max: 2, color: '#e3effc' }, { max: 4, color: '#a9d3f5' }, { max: 6, color: '#8fd8b0' }, { max: 8, color: '#f2e27a' },
  { max: 11, color: '#f6b04f' }, { max: 15, color: '#ec6a3c' }, { max: Infinity, color: '#c2264b' },
]
const rampColor = (v: number | null) => (v === null ? '#eef0f3' : RAMP.find((r) => v < r.max)!.color)
const pctStr = (v: number | null) => (v === null ? '–' : `${v >= 0 ? '+' : ''}${v.toFixed(0)}%`)
const wk = (iso: string) => new Date(iso + 'T12:00:00').toLocaleDateString('en-US', { month: 'short', day: 'numeric' })

type Frame = { week: string; ahead: number; vals: Record<string, number | null> }

// Weekly frames: recent weeks (each area = its state's actual, scaled to the area's latest level), then the forecast.
function useFrames(areas: AreaFile | null, forecast: ForecastFile | null, home: string, back = 12): Frame[] {
  return useMemo(() => {
    if (!areas || !forecast) return []
    const hs = forecast.states[home]
    if (!hs) return []
    const latestOf = (st: string) => {
      const a = forecast.states[st]?.actual.resp_adm_per100k ?? []
      for (let i = a.length - 1; i >= 0; i--) if (a[i] !== null) return { i, v: a[i] as number }
      return null
    }
    const hl = latestOf(home)
    if (!hl) return []
    const weeks = hs.actual.weeks.slice(Math.max(0, hl.i - back + 1), hl.i + 1)
    const byWeek: Record<string, Record<string, number | null>> = {}
    const frames: Frame[] = weeks.map((w) => ({ week: w, ahead: 0, vals: {} }))
    const ahead = [1, 2, 3].map((h) => ({ week: hs.forecast.find((p) => p.target === 'resp_adm_per100k' && p.horizon === h)?.week ?? '', ahead: h, vals: {} as Record<string, number | null> }))
    for (const [id, a] of Object.entries(areas.areas)) {
      const st = forecast.states[a.state]
      const sl = latestOf(a.state)
      const ratio = a.latest && sl?.v ? a.latest / sl.v : null
      if (st && !byWeek[a.state]) byWeek[a.state] = Object.fromEntries(st.actual.weeks.map((w, i) => [w, st.actual.resp_adm_per100k[i]]))
      frames.forEach((f) => { const sv = byWeek[a.state]?.[f.week]; f.vals[id] = ratio !== null && sv != null ? sv * ratio : null })
      ahead.forEach((f) => { f.vals[id] = a.forecast[f.ahead - 1] ?? null })
    }
    return [...frames, ...ahead]
  }, [areas, forecast, home, back])
}

// Radar-style map: the hospital's state and its neighbors, one week at a time, with a slider and play button.
function RadarMap({ counties, frames, frame, home, hsa, pin }: {
  counties: Counties | null; frames: Frame[]; frame: number; home: string; hsa: string | null; pin?: { lat: number; lon: number }
}) {
  const W = 1000, H = 430
  const shapes = useMemo(() => {
    if (!counties) return null
    const rings = (g: Geo) => (g.type === 'Polygon' ? (g.coordinates as number[][][]) : (g.coordinates as number[][][][]).flat())
    let x0 = 180, x1 = -180, y0 = 90, y1 = -90
    for (const f of counties.features) if (f.properties.state === home)
      for (const r of rings(f.geometry)) for (const [x, y] of r) { x0 = Math.min(x0, x); x1 = Math.max(x1, x); y0 = Math.min(y0, y); y1 = Math.max(y1, y) }
    // Pad around the state, then widen to the panel's shape so the neighbors fill the frame.
    y0 -= 1.6; y1 += 1.6
    const k = Math.cos((((y0 + y1) / 2) * Math.PI) / 180)
    const needW = ((y1 - y0) * W) / H / k, cx = (x0 + x1) / 2
    const half = Math.max(needW, x1 - x0 + 3) / 2
    x0 = cx - half; x1 = cx + half
    const s = Math.min(W / ((x1 - x0) * k), H / (y1 - y0))
    const pr = (x: number, y: number) => [(x - x0) * k * s, (y1 - y) * s] as const
    const feats = counties.features.filter((f) => {
      const r = rings(f.geometry)[0]
      const [mx, my] = r.reduce((acc, [x, y]) => [acc[0] + x / r.length, acc[1] + y / r.length], [0, 0])
      return mx > x0 - 1 && mx < x1 + 1 && my > y0 - 1 && my < y1 + 1
    })
    const path = (g: Geo) => rings(g).map((r) => 'M' + r.map(([x, y]) => pr(x, y).map((v) => v.toFixed(1)).join(',')).join('L') + 'Z').join('')
    return { pr, feats: feats.map((f) => ({ f, d: path(f.geometry), home: f.properties.state === home })) }
  }, [counties, home])
  if (!shapes || !frames.length) return <div className="bc-note" style={{ height: 300, display: 'grid', placeItems: 'center' }}>Loading map…</div>
  const vals = frames[frame]?.vals ?? {}
  const v = (id: string | null) => (id ? vals[id] ?? null : null)
  const p = pin ? shapes.pr(pin.lon, pin.lat) : null
  return (
    <svg viewBox={`0 0 ${W} ${H}`} style={{ width: '100%', height: 'auto', display: 'block', borderRadius: 10, background: '#f6f7f9' }} role="img" aria-label="Respiratory admissions by area, one week at a time">
      {shapes.feats.map(({ f, d, home: inHome }) => (
        <path key={f.properties.fips} d={d} fill={rampColor(v(f.properties.hsa))} fillOpacity={inHome ? 1 : 0.38} stroke="#ffffff" strokeWidth="0.6" style={{ transition: 'fill .45s ease' }}>
          <title>{f.properties.name} County, {f.properties.state}: {v(f.properties.hsa)?.toFixed(1) ?? 'no data'} per 100k</title>
        </path>
      ))}
      {shapes.feats.filter(({ f }) => f.properties.hsa === hsa).map(({ f, d }) => <path key={'m' + f.properties.fips} d={d} fill="none" stroke="#15171a" strokeWidth="1.6" pointerEvents="none" />)}
      {p && <g pointerEvents="none"><circle cx={p[0]} cy={p[1]} r="9" fill="#ffffff" fillOpacity=".6" /><circle cx={p[0]} cy={p[1]} r="4.5" fill="#15171a" stroke="#fff" strokeWidth="1.5" /></g>}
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
  const frames = useFrames(areas.data, forecast, h.state)
  const nowIdx = frames.findIndex((f) => f.ahead === 1) - 1
  const [frame, setFrame] = useState(-1)
  const [playing, setPlaying] = useState(false)
  const cur = frame < 0 ? Math.max(0, nowIdx + hz) : frame
  useEffect(() => { setFrame(-1) }, [hz, h.id])
  useEffect(() => {
    if (!playing || !frames.length) return
    const t = window.setTimeout(() => {
      if (cur >= frames.length - 1) { setPlaying(false); return }
      setFrame(cur + 1)
    }, cur === nowIdx ? 1100 : 650)
    return () => clearTimeout(t)
  }, [playing, cur, frames.length, nowIdx])
  // Like weather radar: Play runs from the earliest week through the forecast (or resumes where you paused).
  const play = () => { if (!playing && (frame < 0 || cur >= frames.length - 1)) setFrame(0); setPlaying(!playing) }
  const fr = frames[cur]
  const myVal = fr && h.hsa_id ? fr.vals[h.hsa_id] ?? null : null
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

      <section className="bc-panel bc-pad">
        <div className="bc-h2">
          <h2>Respiratory admissions by area</h2>
          <span className="mut">per 100k people per week · {h.state} and neighbors · your area outlined</span>
          <span className="bc-sp" />
          {fr && <span className="mono" style={{ color: fr.ahead ? '#1d6fd6' : 'var(--ink2)' }}>
            {fr.ahead ? `Forecast · week of ${wk(fr.week)} · ${fr.ahead} wk ahead` : cur === nowIdx ? `Now · week of ${wk(fr.week)}` : `Week of ${wk(fr.week)}`}
            {myVal !== null && <> · your area <b>{myVal.toFixed(1)}</b></>}
          </span>}
        </div>
        <div style={{ marginTop: 10 }}>
          <RadarMap counties={counties.data} frames={frames} frame={cur} home={h.state} hsa={h.hsa_id} pin={h.lat != null && h.lon != null ? { lat: h.lat, lon: h.lon } : undefined} />
        </div>
        {frames.length > 0 && (
          <div className="bc-radar-ctl">
            <button className="bc-btn pri" onClick={play} aria-label={playing ? 'Pause' : 'Play'}>{playing ? '❚❚ Pause' : '▶ Play'}</button>
            <div className="rtrack">
              <input type="range" min={0} max={frames.length - 1} value={cur} onChange={(e) => { setPlaying(false); setFrame(Number(e.target.value)) }} aria-label="Week" />
              <div className="ticks mono">
                <span>{wk(frames[0].week)}</span>
                <span style={{ left: `${(nowIdx / (frames.length - 1)) * 100}%` }} className="now">now</span>
                <span style={{ left: '100%' }} className="end">{wk(frames[frames.length - 1].week)}</span>
              </div>
              <div className="fzone" style={{ left: `${(nowIdx / (frames.length - 1)) * 100}%` }}>forecast</div>
            </div>
          </div>
        )}
        <div className="bc-radar-legend">
          <span>Admissions per 100k per week</span>
          <span className="bc-ramp">{RAMP.map((r, i) => <i key={i} style={{ background: r.color }} title={i === 0 ? 'under 2' : `${RAMP[i - 1].max}+`} />)}</span>
          <span className="mono">0 → 15+</span>
          <span className="bc-sp" />
          <span>Past weeks: estimated per area from its state's actual numbers. Forecast weeks: the model.</span>
        </div>
      </section>

      <div className="bc-grid5">
        <section className="bc-panel bc-pad s3">
          <div className="bc-h2"><h2>Your area and {h.state}</h2><span className="mut">per 100k people per week</span></div>
          <div className="bc-fstats">
            <div><div className="l">Your area now</div><div className="mono v">{aNow?.toFixed(1) ?? '–'}</div></div>
            <div><div className="l">Your area in {hz} wk</div><div className="mono v" style={{ color: 'var(--bad)' }}>{aF?.toFixed(1) ?? '–'} <span>{pctStr(aPct)}</span></div></div>
            <div><div className="l">{h.state} in {hz} wk</div><div className="mono v">{fc[hz - 1]?.value.toFixed(1) ?? '–'} <span>{pctStr(sPct)}</span></div></div>
            <div><div className="l">Likely range ({h.state})</div><div className="mono v sm">{fc[hz - 1] ? `${fc[hz - 1].p10.toFixed(1)}–${fc[hz - 1].p90.toFixed(1)}` : '–'}</div></div>
          </div>
          {sf && fc.length > 0 && <StateChart weeks={sf.actual.weeks} actual={sf.actual.resp_adm_per100k} fc={fc} hz={hz} />}
          <div className="bc-note">Black: {h.state} actual. Blue: forecast, shaded where it will likely land. Your area ({area?.name ?? h.area}) follows the state, scaled by its own ER trend.</div>
        </section>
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
      </div>

      <div className="bc-grid5">
        <section className="bc-panel bc-pad s3">
          {replay ? <TrackRecord r={replay} unit="per 100k" horizon={hz} /> : <div className="bc-note">No track record for {h.state}.</div>}
          <p className="bc-note" style={{ margin: '4px 0 0' }}>Tested on two flu seasons the model never saw, against "next week looks like this week."</p>
        </section>
        <section className="bc-panel s2">
          <div className="bc-ph"><h2>What it means for staffing</h2><span className="bc-sp" /><button className="bc-btn sm" onClick={() => go('staffing')}>Staffing board</button></div>
          {weeks.map((w, i) => (
            <div key={i} className={`bc-row bc-wkrow ${hz === i + 1 ? 'on' : ''}`} style={{ gridTemplateColumns: '84px 1fr' }}>
              <span className="mut">{i === 0 ? 'Next week' : `In ${i + 1} weeks`}</span>
              <div>
                <div className="mono" style={{ fontSize: 18, color: w.extra > 0 ? 'var(--bad)' : 'var(--good)' }}>{w.extra >= 0 ? '+' : ''}{Math.round(w.extra)} <span className="mut" style={{ fontSize: 12 }}>patients{w.occ !== null ? ` · ${w.occ.toFixed(0)}% beds full` : ''}</span></div>
                <div className="mono mut" style={{ fontSize: 12, marginTop: 2 }}>{w.shifts > 0 ? `${Math.round(w.shifts)} nurse shifts · saves ${usd(w.saved)} if booked now` : 'no extra shifts needed'}</div>
              </div>
            </div>
          ))}
        </section>
      </div>
    </>
  )
}
