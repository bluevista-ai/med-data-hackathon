import type { ReplaySeries } from './types'

// Forecast made h weeks ahead vs what happened, over the held-out seasons.
export default function TrackRecord({ r, unit, horizon, marker }: { r: ReplaySeries; unit: string; horizon: number; marker?: string | null }) {
  const W = 340, H = 150, P = 26
  const n = r.weeks.length
  if (n < 2) return null
  const vals = [...r.actual, ...r.p90, ...r.forecast].filter((v): v is number => v !== null)
  const max = Math.max(1, ...vals) * 1.05
  const x = (i: number) => P + (i / (n - 1)) * (W - P - 6)
  const y = (v: number) => H - P - (v / max) * (H - P - 8)
  const line = (a: (number | null)[]) => a.map((v, i) => (v === null ? null : `${x(i)},${y(v)}`)).filter(Boolean).join(' ')
  const band = r.p10.map((v, i) => (v === null ? null : `${x(i)},${y(v)}`)).filter(Boolean)
    .concat(r.p90.map((v, i) => (v === null ? null : `${x(i)},${y(v)}`)).filter(Boolean).reverse()).join(' ')
  const err = (a: (number | null)[]) => {
    let s = 0, k = 0
    a.forEach((v, i) => { const t = r.actual[i]; if (v !== null && t !== null) { s += Math.abs(v - t); k++ } })
    return k ? s / k : null
  }
  const mModel = err(r.forecast)
  return (
    <div className="track">
      <b>Prediction Accuracy</b>
      <svg viewBox={`0 0 ${W} ${H}`} className="chart">
        <polygon points={band} className="band" />
        <polyline points={line(r.actual)} className="actual" />
        <polyline points={line(r.forecast)} className="fc" />
        {marker && r.weeks.indexOf(marker) >= 0 && (
          <line x1={x(r.weeks.indexOf(marker))} x2={x(r.weeks.indexOf(marker))} y1={8} y2={H - P} className="marker" />
        )}
        <text x={P} y={10} className="tick">{max.toFixed(0)} {unit}</text>
        <text x={P} y={H - 8} className="tick">{r.weeks[0]}</text>
        <text x={W - 6} y={H - 8} className="tick" textAnchor="end">{r.weeks[n - 1]}</text>
      </svg>
      <div className="muted small">
        <span className="key actual" /> actual <span className="key fc" /> our forecast
        {mModel !== null && <> · model MAE {mModel.toFixed(2)} {unit}</>}
      </div>
    </div>
  )
}
