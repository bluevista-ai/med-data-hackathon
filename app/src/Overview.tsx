import type { DriversFile, ForecastFile, NetHospital, ScoresFile } from './types'
import Drivers from './Drivers'
import TrackRecord from './TrackRecord'
import { areaChange, gaps, trendOf } from './netmath'

// The hospital's front page: one answer, a few numbers, what to do, and why to trust it.
export default function Overview({ h, assigned, forecast, drivers, scores, go }: {
  h: NetHospital; assigned: Record<string, string[]>; forecast: ForecastFile | null; drivers: DriversFile | null
  scores: ScoresFile | null; go: (tab: string) => void
}) {
  const pct = areaChange(h, 2)
  const trend = trendOf(pct)
  const open = gaps(h, assigned, [0, 1, 2, 3, 4, 5, 6]).reduce((s, g) => s + g.short, 0)
  const reach = h.patients.filter((p) => p.flags.some((f) => f.type === 'virus')).length
  const air = h.patients.filter((p) => p.flags.some((f) => f.type === 'air')).length
  const extra = h.extra_beds.map((x) => Math.round(x ?? 0))
  const sf = forecast?.states[h.state]
  const groups = scores?.groups ?? []
  const replay = sf?.replay?.resp_adm_per100k?.['2']
  return (
    <div className="page overview">
      <div className={`headline ${trend}`}>
        <span className={`trend ${trend}`}>{trend}</span>
        <div className="big-answer">
          {pct !== null && <>Respiratory admissions around {h.city} are forecast to {pct >= 0 ? 'rise' : 'fall'} about {Math.abs(pct).toFixed(0)}% in 2 weeks. </>}
          {extra[0] > 0 ? <>Expect about {extra[0]} more patients in beds next week. </> : <>No extra patients in beds expected next week. </>}
          {open > 0 ? <>{open} nurse shifts are still open this week.</> : <>This week's nurse schedule covers it.</>}
        </div>
        <div className="muted small">Forecast from public data (wastewater, ER visits, weather and more), tested on the last two flu seasons. <span className="lbl est">estimated</span></div>
      </div>

      <div className="kpi-row">
        <div className="kpi"><span className="l">Patients in beds vs now</span><span className="k">{extra.map((x) => `${x >= 0 ? '+' : ''}${x}`).join(' / ')}</span><span className="l">next 1 / 2 / 3 weeks</span></div>
        <div className="kpi"><span className="l">Open nurse shifts this week</span><span className={`k ${open ? 'bad' : 'ok'}`}>{open}</span><span className="l">against the forecast</span></div>
        <div className="kpi"><span className="l">High-risk patients to reach</span><span className="k">{reach}</span><span className="l">before the flu/RSV peak</span></div>
        <div className="kpi"><span className="l">Respiratory admissions / week</span><span className="k">{h.resp_adm_week_latest?.toFixed(0) ?? '–'} → {h.resp_adm_week?.[1]?.toFixed(0) ?? '–'}</span><span className="l">now → in 2 weeks (est.)</span></div>
      </div>

      <div className="two-col">
        <div className="card">
          <b>What to do this week</b>
          <ol className="todo">
            {open > 0 && <li><button className="link-btn" onClick={() => go('staffing')}>Fill {open} open nurse shifts</button> while float and travel nurses are still available.</li>}
            <li><button className="link-btn" onClick={() => go('patients')}>Reach {reach} high-risk patients</button> with a flu-shot or check-in message before the peak.</li>
            <li>Keep the {air} patients with asthma or COPD ready for a <button className="link-btn" onClick={() => go('patients')}>bad-air message</button> if air quality turns.</li>
            {extra[2] < 0 && <li>Week 3 looks lighter ({extra[2]} patients in beds): a window for elective procedures or releasing agency shifts.</li>}
          </ol>
        </div>
        <div className="card">
          {drivers && <Drivers d={drivers} state={h.state} target="resp_adm_per100k" horizon={2} groups={groups} on={() => true} />}
          <div className="muted small">For {h.state} as a whole; your area is scaled by its own ER trend.</div>
        </div>
      </div>

      {replay && (
        <div className="card">
          <TrackRecord r={replay} unit="per 100k" horizon={2} />
          <div className="muted small">How sure are we? This is what the model forecast 2 weeks ahead for {h.state}, against what happened, on two seasons it never trained on. <button className="link-btn" onClick={() => go('explore')}>See all the data and accuracy</button></div>
        </div>
      )}
    </div>
  )
}
