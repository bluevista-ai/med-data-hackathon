import type { ScoresFile, StaffingDefaults } from './types'

export interface SourcesFile {
  generated_at: string
  sources: { group: string; name: string; publisher: string; url: string; coverage: string; used_for: string; rows: number | null; downloaded: string | null }[]
}

const SCOPES = ['US (all states)', 'UT', 'CA']
const SEASONS = ['2024-25', '2025-26']

// The methods page: how the numbers are made, how well they hold up, and every source.
export default function Methods({ onClose, scores, sources, staffing }: {
  onClose: () => void; scores: ScoresFile | null; sources: SourcesFile | null; staffing: StaffingDefaults | null
}) {
  const def = scores?.combinations.find((c) => c.key === scores.default_key)
  const base = (scope: string, season: string, h: number) => {
    const b = scores?.baselines.filter((x) => x.scope === scope && x.season === season && x.horizon === h) ?? []
    return b.length ? Math.min(...b.map((x) => x.mae)) : null
  }
  return (
    <div className="modal" onClick={onClose}>
      <div className="methods" onClick={(e) => e.stopPropagation()}>
        <button className="close" onClick={onClose}>Close</button>
        <h1>Methods</h1>
        <p>
          Surge Watch forecasts weekly hospital demand 1–3 weeks ahead for every US state, scales it to
          local areas and hospitals, and turns it into staffing and outreach actions. Everything uses free public data.
          Every number on screen is labeled <span className="lbl obs">observed</span> (straight from a public dataset),{' '}
          <span className="lbl est">estimated</span> (our model) or <span className="lbl ass">assumed</span> (an editable assumption).
        </p>

        <h2>What we forecast</h2>
        <ul>
          <li><b>Respiratory admissions per 100k</b> (flu + COVID + RSV; main target), <b>inpatient bed occupancy %</b> and <b>ICU occupancy %</b>, by state, from CDC's weekly hospital data.</li>
          <li>Forecasts are issued the week after the newest published data, for 1, 2 and 3 weeks ahead.</li>
          <li>Hospital reporting was voluntary May–Oct 2024, so counts collapsed; we model rates and percentages and leave those weeks out of training and scoring.</li>
        </ul>

        <h2>How we tested it</h2>
        <ul>
          <li><b>Held-out seasons:</b> 2024–25 and 2025–26. Training starts October 2022 (when ER and wastewater data begin); 2020–22 is left out as a COVID anomaly.</li>
          <li><b>Fair backtest:</b> we stepped through each season week by week, retraining monthly, and every signal was delayed by its publication lag, so each forecast only used what had been published by then. Nursing home data enters only after its quarter's real release date.</li>
          <li><b>Baselines to beat:</b> "carry forward" (the latest value) and "same week last year". We report the better of the two.</li>
          <li><b>Weather:</b> past weather only. Archives of past weather <i>forecasts</i> cover too little time for a fair 1–3 week test, so forecast weather is used for alerts and scenarios, not the model.</li>
        </ul>
        {def && (
          <table className="mtable">
            <thead>
              <tr><th>Average error, respiratory admissions per 100k (lower is better)</th>
                {SEASONS.map((s) => [1, 2, 3].map((h) => <th key={s + h}>{s} · {h} wk</th>))}</tr>
            </thead>
            <tbody>
              {SCOPES.map((sc) => (
                <tr key={sc}>
                  <td><b>{sc}</b>: model / better baseline</td>
                  {SEASONS.map((s) => [1, 2, 3].map((h) => {
                    const m = def.mae[sc]?.[s]?.[String(h)], b = base(sc, s, h)
                    return <td key={s + h}>{m?.toFixed(2)} / {b?.toFixed(2)}<br /><span className="good">{m && b ? `${Math.round((100 * (b - m)) / b)}% better` : ''}</span></td>
                  }))}
                </tr>
              ))}
            </tbody>
          </table>
        )}
        <p className="muted small">Bed and ICU occupancy: mostly better than the baselines at 1–2 weeks, mixed at 3 weeks (full tables in the repo, reports/model_scores.md).</p>

        <h2>The model</h2>
        <ul>
          <li>Gradient-boosted trees (LightGBM), one national model per target and horizon, shallow and heavily regularized because about 100 signals meet only 2–3 seasons of data. It predicts the change from the newest published week.</li>
          <li>The range is the 10th to 90th percentile (quantile models). "What's driving it" sums each signal's contribution (SHAP) by group.</li>
          <li><b>Toggles:</b> 128 separately trained versions, one per combination of the 7 switchable groups. Switching a group shows that version's real forecast and held-out error.</li>
        </ul>
        {scores && (
          <table className="mtable">
            <thead><tr><th>Group</th><th>Gain in US</th><th>Utah</th><th>California</th><th>In default model</th></tr></thead>
            <tbody>
              {scores.groups.filter((g) => g.lift).map((g) => (
                <tr key={g.id}>
                  <td>{g.name}</td>
                  {SCOPES.map((sc) => <td key={sc}>{(g.lift![sc]?.drop_one_pct ?? 0) > 0 ? '+' : ''}{g.lift![sc]?.drop_one_pct.toFixed(1)}%</td>)}
                  <td>{g.experimental ? 'No (experimental)' : 'Yes'}</td>
                </tr>
              ))}
            </tbody>
          </table>
        )}
        <p className="muted small">Gain = how much lower the error is with the group than without it, given the default model's other groups, averaged over horizons and both seasons. Within about ±1% is noise.</p>

        <h2>Local numbers (estimated)</h2>
        <ul>
          <li><b>Area:</b> the state forecast × the area's ER respiratory share relative to its state (CDC Health Service Areas, clipped 0.5–2). There is no public area-level admissions data to check this against. About 29% of areas, including all of California, have no area-level ER data from the CDC; they use the state forecast.</li>
          <li><b>Hospital:</b> the area forecast × the hospital's share of the area's beds (CMS 2024 cost reports). Extra occupied beds assume the hospital moves with its state's occupancy forecast. Respiratory ER visits use the midpoint of the hospital's CMS ER volume band.</li>
          <li><b>Risk score (0.75–1.35):</b> COPD, asthma, diabetes, heart disease (CDC PLACES) plus 65+, poverty, uninsured and no-car shares (CDC/ATSDR SVI), combined. It ranks outreach; it doesn't change the forecast.</li>
          <li><b>Outreach, virus trigger:</b> the state's age-group admission rates × county population 65+ and under 5 (under-5 approximated as 5/18 of under-18) × risk score × the state's vaccination gap. <b>Smoke trigger</b> (experimental, not yet validated): AirNow's next-day AQI forecast of 101+, ranked by asthma and COPD burden.</li>
          <li><b>No personal data.</b> Outreach lists places and groups, never people.</li>
        </ul>

        {staffing && (
          <>
            <h2>Staffing assumptions <span className="lbl ass">assumed</span></h2>
            <ul>
              <li>Patients per RN: ICU {staffing.patients_per_rn.icu}, medical-surgical {staffing.patients_per_rn.med_surg} ({staffing.sources.patients_per_rn}).</li>
              <li>Staff RN ${staffing.hourly_rate_usd.staff_rn}/hour ({staffing.sources.staff_rn}).</li>
              <li>Overtime ${staffing.hourly_rate_usd.overtime_rn}/hour ({staffing.sources.overtime_rn}); agency ${staffing.hourly_rate_usd.agency_rn}/hour ({staffing.sources.agency_rn}).</li>
              <li>Covering late is assumed to be half overtime, half agency. All of these are editable in the staffing view.</li>
            </ul>
          </>
        )}

        <h2>Limits</h2>
        <ul>
          <li>This is a forecast, not proof that outreach prevents admissions.</li>
          <li>Hospital numbers are regional estimates, not the hospital's own census; a hospital could calibrate with its own data.</li>
          <li>EPA air history ends June 2026 and the weather archive lags about 5 days, so the live forecast misses the newest air and weather.</li>
        </ul>

        <h2>Sources</h2>
        {sources && (
          <table className="mtable">
            <thead><tr><th>Group</th><th>Dataset</th><th>Coverage</th><th>Used for</th><th>Downloaded</th></tr></thead>
            <tbody>
              {sources.sources.map((s) => (
                <tr key={s.name}>
                  <td>{s.group}</td>
                  <td><a href={s.url} target="_blank" rel="noreferrer">{s.name}</a> <span className="muted">({s.publisher})</span></td>
                  <td>{s.coverage}</td><td>{s.used_for}</td><td>{s.downloaded ?? '–'}</td>
                </tr>
              ))}
            </tbody>
          </table>
        )}
      </div>
    </div>
  )
}
