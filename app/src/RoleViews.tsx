import { useMemo, useState } from 'react'
import type { AreaForecast, Hospital, HospitalNumbers, OutreachFile, OutreachRow, StaffingDefaults } from './types'

const usd = (v: number) => v.toLocaleString('en-US', { style: 'currency', currency: 'USD', maximumFractionDigits: 0 })

// Extra occupied beds -> RN shifts per week -> cost of planning now vs reacting late.
export function staffingMath(extraBeds: number, d: StaffingDefaults, ratio: number, rates: Record<string, number>) {
  const shiftsPerDay = 24 / d.shift_hours
  const shifts = Math.max(0, extraBeds) / ratio * shiftsPerDay * 7
  const hours = shifts * d.shift_hours
  const planned = hours * rates.staff_rn
  const lateRate = (d.late_mix.overtime_rn ?? 0.5) * rates.overtime_rn + (d.late_mix.agency_rn ?? 0.5) * rates.agency_rn
  const late = hours * lateRate
  return { shifts, planned, late, saved: late - planned }
}

export function StaffingView({ h, nums, area, defaults, horizon, occHigh }: {
  h: Hospital | null; nums: HospitalNumbers | undefined; area: AreaForecast | undefined; defaults: StaffingDefaults | null; horizon: number
  occHigh?: (number | null)[] | null // "plan for the high end": state occupancy at the 90th percentile
}) {
  const [ratio, setRatio] = useState<number | null>(null)
  const [rates, setRates] = useState<Record<string, number> | null>(null)
  if (!h) return <div className="placeholder">Claim a hospital to see its staffing numbers.</div>
  if (!defaults || !nums) return null
  const r = ratio ?? defaults.patients_per_rn.med_surg
  const rt = rates ?? Object.fromEntries(Object.entries(defaults.hourly_rate_usd).map(([k, v]) => [k, v ?? 0]))
  const i = horizon - 1
  const highOcc = occHigh?.[i] ?? null
  const extra = highOcc !== null && nums.beds && nums.occ_pct_latest != null
    ? Math.round(((highOcc - nums.occ_pct_latest) / 100) * nums.beds * 10) / 10
    : nums.extra_beds?.[i] ?? null
  const m = extra !== null ? staffingMath(extra, defaults, r, rt) : null
  return (
    <div className="roleview">
      <b>Staffing</b> <span className="muted small">{h.name}</span>
      <table className="acc">
        <tbody>
          <tr><td>Staffed beds (CMS cost report)</td><td>{nums.beds ?? '–'}</td></tr>
          <tr><td>Bed occupancy now → in {horizon} wk{highOcc !== null ? ' (high end)' : ''}</td><td className={highOcc !== null ? 'toggled' : ''}>{nums.occ_pct_latest ?? '–'}% → {highOcc ?? nums.occ_pct?.[i] ?? '–'}%</td></tr>
          <tr><td>Extra occupied beds in {horizon} wk</td><td className={extra !== null && extra > 0 ? 'toggled' : ''}>{extra !== null ? (extra > 0 ? '+' : '') + extra.toFixed(1) : '–'}</td></tr>
          <tr><td>Respiratory admissions / week</td><td>{nums.resp_adm_week_latest ?? '–'} → {nums.resp_adm_week?.[i] ?? '–'}</td></tr>
          {nums.resp_er_visits_week != null && <tr><td>Respiratory ER visits / week (now)</td><td>~{nums.resp_er_visits_week}</td></tr>}
        </tbody>
      </table>
      {m && extra !== null && extra > 0 ? (
        <div className="money">
          <div><b>{m.shifts.toFixed(0)} extra RN shifts</b> that week ({r} patients per RN, {defaults.shift_hours}-hour shifts)</div>
          <div>Book now at staff rates: <b>{usd(m.planned)}</b></div>
          <div>Cover it late (overtime + agency): <b>{usd(m.late)}</b></div>
          <div className="toggled">Planning ahead saves about <b>{usd(m.saved)}</b> that week</div>
        </div>
      ) : (
        <div className="money muted">No extra beds expected {horizon} week{horizon > 1 ? 's' : ''} out{extra !== null && extra < 0 ? `: about ${Math.abs(extra).toFixed(0)} fewer occupied beds, room to release agency shifts or reschedule` : ''}.</div>
      )}
      <details className="assume">
        <summary>Assumptions <span className="lbl ass">assumed</span></summary>
        <label>Patients per RN <input type="number" min={1} max={8} value={r} onChange={(e) => setRatio(Number(e.target.value))} /></label>
        {(['staff_rn', 'overtime_rn', 'agency_rn'] as const).map((k) => (
          <label key={k}>{k.replace('_rn', '').replace('staff', 'Staff').replace('overtime', 'Overtime').replace('agency', 'Agency')} RN $/hour
            <input type="number" min={0} value={rt[k]} onChange={(e) => setRates({ ...rt, [k]: Number(e.target.value) })} /></label>
        ))}
        <div className="muted small">Sources: {Object.values(defaults.sources).join(' · ')}</div>
        <div className="muted small">Assumes this hospital moves with its state's occupancy forecast{area ? ` and its area's ER trend (×${area.local_factor})` : ''}.</div>
      </details>
    </div>
  )
}

function toCsv(rows: OutreachRow[]) {
  const head = ['rank', 'county', 'area', 'state', 'zips', 'groups', 'expected_admissions_3wk', 'per_1000', 'risk_multiplier', 'reasons', 'trigger']
  const esc = (v: unknown) => `"${String(v ?? '').replaceAll('"', '""')}"`
  const lines = rows.map((r) => [r.rank, r.county, r.area, r.state, r.zips.join(' '),
    Object.entries(r.groups).map(([k, v]) => `${k}: ${v}`).join('; '), r.expected_admissions_3wk, r.per_1000,
    r.risk_multiplier, r.reasons.join('; '), r.trigger].map(esc).join(','))
  return [head.join(','), ...lines].join('\n')
}

export function OutreachView({ o, state, hsaId, onExample }: { o: OutreachFile | null; state: string; hsaId: string | null; onExample?: (date: string | null) => void }) {
  const [sort, setSort] = useState<'count' | 'rate'>('count')
  const [mine, setMine] = useState(false)
  const [example, setExample] = useState(false)
  const rows = useMemo(() => {
    let r = (o?.triggers.virus ?? []).filter((x) => x.state === state)
    if (mine && hsaId) r = r.filter((x) => x.hsa_id === hsaId)
    return [...r].sort((a, b) => sort === 'count' ? b.score - a.score : (b.per_1000 ?? 0) - (a.per_1000 ?? 0))
  }, [o, state, sort, mine, hsaId])
  const smoke = (o?.triggers.smoke ?? []).filter((x) => x.state === state)
  if (!o) return null
  const download = () => {
    const blob = new Blob([toCsv(rows)], { type: 'text/csv' })
    const a = document.createElement('a')
    a.href = URL.createObjectURL(blob)
    a.download = `outreach-${state}${mine && hsaId ? '-area' : ''}.csv`
    a.click()
  }
  return (
    <div className="roleview">
      <b>Where to focus outreach</b> <span className="muted small">places and groups, never people</span>
      <div className="small muted">Virus trigger (weekly). {o.virus_note}</div>
      <div className="row">
        <button className={sort === 'count' ? 'active' : ''} onClick={() => setSort('count')}>Most admissions</button>
        <button className={sort === 'rate' ? 'active' : ''} onClick={() => setSort('rate')}>Highest rate</button>
        {hsaId && <button className={mine ? 'active' : ''} onClick={() => setMine(!mine)}>My area only</button>}
        <button onClick={download}>Download CSV</button>
      </div>
      <ol className="outreach">
        {rows.slice(0, 12).map((r) => (
          <li key={r.fips}>
            <b>{r.county}</b> <span className="muted">· {r.zips.length} zips</span>
            <div className="small">
              {Object.entries(r.groups).map(([k, v]) => `${k}: ~${v}`).join(' · ')} expected admissions (3 wk)
              {r.per_1000 != null && <> · {r.per_1000}/1,000</>}
            </div>
            <div className="small muted">{r.reasons.join(' · ') || 'Average risk'} · <span className={r.active ? 'toggled' : ''}>{r.trigger}</span></div>
          </li>
        ))}
      </ol>
      <div className="small"><b>Smoke and bad-air trigger (daily)</b> <span className="tag">experimental</span></div>
      {smoke.length ? (
        <ol className="outreach">{smoke.slice(0, 6).map((r) => (
          <li key={r.fips}><b>{r.county}</b><div className="small muted">{r.reasons.join(' · ')}</div></li>
        ))}</ol>
      ) : (
        <div className="small muted">No unhealthy air forecast in {state} today (national max AQI forecast {o.smoke.max_aqi ?? '–'}; trigger at {o.smoke.threshold_aqi}+). When it fires, counties are ranked by asthma and COPD rates.</div>
      )}
      {!smoke.length && o.smoke_examples?.[state] && (
        <>
          <button className={example ? 'active' : ''} onClick={() => { const next = !example; setExample(next); onExample?.(next ? o.smoke_examples![state].date : null) }}>
            {example ? 'Hide' : 'Show'} a past example: {o.smoke_examples[state].date}
          </button>
          {example && (
            <div className="example">
              <div className="small"><b>{o.smoke_examples[state].note}</b></div>
              <div className="small muted">{o.smoke_examples[state].label}.</div>
              <ol className="outreach">{o.smoke_examples[state].rows.slice(0, 6).map((r) => (
                <li key={r.fips}><b>{r.county}</b> <span className="muted">· {r.zips.length} zips</span>
                  <div className="small">{Object.entries(r.groups).map(([k, v]) => `${k}: ~${v?.toLocaleString()}`).join(' · ')}</div>
                  <div className="small muted">{r.reasons.join(' · ')}</div></li>
              ))}</ol>
              <div className="small muted">Actions 1–2 days ahead: N95 masks and air purifiers through community partners, inhaler refill reminders, stay-indoors advice for people with asthma or COPD.</div>
            </div>
          )}
        </>
      )}
      <div className="small muted">How to use it: run the suggested search in your own patient records (e.g. patients 65+ in these zip codes), or use no-name outreach: pop-up vaccine clinics, mailers to these zips, senior centers, tribal clinics, pharmacies.</div>
    </div>
  )
}

export function ExecutiveView({ h, nums, area, o, defaults, horizon, stateCode }: {
  h: Hospital | null; nums: HospitalNumbers | undefined; area: AreaForecast | undefined; o: OutreachFile | null
  defaults: StaffingDefaults | null; horizon: number; stateCode: string
}) {
  if (!h || !nums || !defaults) return <div className="placeholder">Claim a hospital to see its summary.</div>
  const i = horizon - 1
  const rates = Object.fromEntries(Object.entries(defaults.hourly_rate_usd).map(([k, v]) => [k, v ?? 0]))
  const weeks = [0, 1, 2].map((k) => nums.extra_beds?.[k] ?? 0)
  const saved = weeks.reduce((s, e) => s + staffingMath(e, defaults, defaults.patients_per_rn.med_surg, rates).saved, 0)
  const pct = area && area.latest ? 100 * ((area.forecast[i] ?? area.latest) / area.latest - 1) : null
  const inReach = (o?.triggers.virus ?? []).filter((r) => r.hsa_id === h.hsa_id).reduce((s, r) => s + (r.expected_admissions_3wk ?? 0), 0)
  return (
    <div className="roleview">
      <b>This week's summary</b> <span className="muted small">{h.name}</span>
      <ul className="exec">
        {pct !== null && <li>Respiratory admissions in your area: <b>{pct >= 0 ? '+' : ''}{pct.toFixed(0)}%</b> in {horizon} week{horizon > 1 ? 's' : ''}.</li>}
        <li>Extra occupied beds expected: <b>{weeks.map((w) => (w > 0 ? '+' : '') + w.toFixed(0)).join(' / ')}</b> over the next 3 weeks.</li>
        <li>Booking those shifts now instead of late saves about <b>{usd(saved)}</b> over 3 weeks (assumed rates).</li>
        <li>Preventable respiratory admissions in reach in your area (65+ and under 5, 3 weeks): <b>~{inReach.toFixed(0)}</b>.</li>
      </ul>
      <div className="small muted">All figures estimated from public data for {stateCode}; see Methods. Regional forecast scaled to this hospital, not its own census.</div>
      <Briefing text={briefingText({ h, nums, area, o, defaults, stateCode, saved, weeks, pct, inReach })} />
    </div>
  )
}

function briefingText({ h, nums, area, o, stateCode, saved, weeks, pct, inReach }: {
  h: Hospital; nums: HospitalNumbers; area: AreaForecast | undefined; o: OutreachFile | null; defaults: StaffingDefaults
  stateCode: string; saved: number; weeks: number[]; pct: number | null; inReach: number
}) {
  const top = (o?.triggers.virus ?? []).filter((r) => r.hsa_id === h.hsa_id).slice(0, 3).map((r) => r.county.replace(`, ${stateCode}`, ''))
  const peak = Math.max(...weeks)
  const lines = [
    `Monday briefing: ${h.name}`,
    '',
    pct !== null
      ? `Respiratory admissions in our area are forecast to ${pct >= 0 ? 'rise' : 'fall'} about ${Math.abs(pct).toFixed(0)}% over the next 2 weeks${area?.local_data === false ? ' (state-level forecast; no area ER data)' : ''}.`
      : `No area forecast is available for us this week.`,
    peak > 0
      ? `We expect up to ${peak.toFixed(0)} extra occupied beds in the next 3 weeks. Booking those nurse shifts now rather than covering them late with overtime and agency staff saves about ${usd(saved)}.`
      : `We don't expect extra occupied beds in the next 3 weeks; this is a window to release agency shifts or schedule elective work.`,
    top.length
      ? `About ${inReach.toFixed(0)} respiratory admissions among adults 65+ and children under 5 are in reach in our area; outreach should start in ${top.join(', ')}.`
      : '',
    nums.resp_er_visits_week ? `The ER is seeing roughly ${nums.resp_er_visits_week} respiratory visits a week.` : '',
    '',
    'Figures are estimates from public data (Surge Watch); staffing costs use assumed rates.',
  ]
  return lines.filter((l, i) => l !== '' || i === 1 || i === lines.length - 2).join('\n')
}

function Briefing({ text }: { text: string }) {
  const [copied, setCopied] = useState(false)
  return (
    <div className="briefing">
      <div className="row"><b>Monday briefing</b>
        <button onClick={() => { navigator.clipboard?.writeText(text); setCopied(true); setTimeout(() => setCopied(false), 1500) }}>
          {copied ? 'Copied' : 'Copy'}
        </button>
      </div>
      <pre>{text}</pre>
      <div className="small muted">Written from the numbers above by a fixed template, so it can't invent figures.</div>
    </div>
  )
}


// One plain-language answer for the chosen role, shown at the top of the panel.
export function Headline({ role, h, nums, area, o, defaults, horizon }: {
  role: 'staffing' | 'population' | 'executive'; h: Hospital; nums: HospitalNumbers | undefined
  area: AreaForecast | undefined; o: OutreachFile | null; defaults: StaffingDefaults | null; horizon: number
}) {
  const i = horizon - 1
  const when = `In ${horizon} week${horizon > 1 ? 's' : ''}`
  const pct = area?.latest ? 100 * ((area.forecast[i] ?? area.latest) / area.latest - 1) : null
  const trend = pct === null ? null : pct >= 15 ? 'rising' : pct <= -10 ? 'falling' : 'steady'
  const extra = nums?.extra_beds?.[i] ?? null
  const rates = defaults ? Object.fromEntries(Object.entries(defaults.hourly_rate_usd).map(([k, v]) => [k, v ?? 0])) : null
  const m = defaults && rates && extra !== null ? staffingMath(extra, defaults, defaults.patients_per_rn.med_surg, rates) : null
  const rows = (o?.triggers.virus ?? []).filter((r) => r.hsa_id === h.hsa_id)
  const top = rows.slice(0, 3).map((r) => r.county.replace(/, [A-Z]{2}$/, ''))
  const inReach = rows.reduce((s, r) => s + (r.expected_admissions_3wk ?? 0), 0)

  let text = ''
  if (role === 'staffing') {
    text = extra === null
      ? `${when}, respiratory admissions in your area are expected to be ${trend ?? 'about the same'}${pct !== null ? ` (${pct >= 0 ? '+' : ''}${pct.toFixed(0)}%)` : ''}. Bed numbers aren't available for this hospital.`
      : extra > 0.5
        ? `${when}, expect about ${Math.round(extra)} more patients in beds than now. Book about ${Math.round(m!.shifts)} extra nurse shifts now to save about ${usd(m!.saved)}.`
        : `${when}, no extra beds are expected${extra < -0.5 ? ` (about ${Math.round(-extra)} fewer patients in beds)` : ''}. Hold off on extra shifts.`
  } else if (role === 'population') {
    text = top.length
      ? `Respiratory admissions in your area are ${trend ?? 'changing'}${pct !== null ? ` (${pct >= 0 ? '+' : ''}${pct.toFixed(0)}% in ${horizon} wk)` : ''}. Start outreach to adults 65+ and young children in ${top.join(', ')}.`
      : `Respiratory admissions in your area are ${trend ?? 'changing'}. No ranked outreach list for this area yet.`
  } else {
    const peak = Math.max(0, ...(nums?.extra_beds ?? []).map((x) => x ?? 0))
    text = `Your area is ${trend ?? 'changing'}${pct !== null ? ` (${pct >= 0 ? '+' : ''}${pct.toFixed(0)}% in ${horizon} wk)` : ''}. Up to ${Math.round(peak)} extra patients in beds over 3 weeks; about ${inReach.toFixed(0)} preventable admissions are in reach.`
  }
  return (
    <div className={`headline ${trend ?? ''}`}>
      {trend && <span className={`trend ${trend}`}>{trend}</span>}
      <div>{text}</div>
      <div className="muted small">Estimated from public data for your area · details below</div>
    </div>
  )
}
