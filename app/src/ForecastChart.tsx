import type { StateForecast, TargetId } from './types'

// Small dependency-free SVG chart: observed weeks, then the forecast points.
export default function ForecastChart({ s, target, unit, points }: { s: StateForecast; target: TargetId; unit: string; points?: StateForecast['forecast'] }) {
  const W = 340, H = 170, P = 28
  const weeks = s.actual.weeks.slice(-30)
  const vals = s.actual[target].slice(-30)
  const gaps = s.actual.reporting_gap.slice(-30)
  const fc = (points ?? s.forecast).filter((f) => f.target === target)
  const all = [...vals.filter((v): v is number => v !== null), ...fc.map((f) => f.p90 ?? f.value),
    ...fc.map((f) => f.last_year ?? 0)]
  const max = Math.max(1, ...all) * 1.1
  const n = weeks.length + fc.length
  const x = (i: number) => P + (i / Math.max(1, n - 1)) * (W - P - 8)
  const y = (v: number) => H - P - (v / max) * (H - P - 10)

  const line = vals
    .map((v, i) => (v === null ? null : `${x(i)},${y(v)}`))
    .filter(Boolean)
    .join(' ')
  const lastIdx = vals.length - 1
  const lastVal = vals[lastIdx]

  return (
    <svg viewBox={`0 0 ${W} ${H}`} className="chart" role="img" aria-label="Forecast chart">
      <line x1={P} y1={H - P} x2={W - 8} y2={H - P} className="axis" />
      <text x={P} y={12} className="tick">{max.toFixed(0)} {unit}</text>
      <text x={P} y={H - 8} className="tick">{weeks[0]}</text>
      <text x={W - 8} y={H - 8} className="tick" textAnchor="end">{fc.at(-1)?.week}</text>
      {gaps.map((g, i) => g && <rect key={i} x={x(i) - 4} y={10} width={8} height={H - P - 10} className="gap" />)}
      <polyline points={line} className="actual" />
      {lastVal !== null && lastVal !== undefined &&
        fc.map((f, i) => (
          <g key={f.horizon}>
            <line x1={x(lastIdx + i)} y1={y(i === 0 ? lastVal : fc[i - 1].value)}
                  x2={x(weeks.length + i)} y2={y(f.value)} className="forecast" />
            {f.p10 !== null && f.p90 !== null && (
              <line x1={x(weeks.length + i)} x2={x(weeks.length + i)} y1={y(f.p10)} y2={y(f.p90)} className="range" />
            )}
            <circle cx={x(weeks.length + i)} cy={y(f.value)} r={3.5} className="forecast-dot" />
            {f.last_year !== null && <circle cx={x(weeks.length + i)} cy={y(f.last_year)} r={2.5} className="lastyear-dot" />}
          </g>
        ))}
    </svg>
  )
}
