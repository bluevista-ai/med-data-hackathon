import type { DriversFile, FactorGroup, TargetId } from './types'

// "What's driving it": each factor group's push on this forecast (SHAP, summed by group).
export default function Drivers({ d, state, target, horizon, groups, on }: {
  d: DriversFile | null; state: string; target: TargetId; horizon: number; groups: FactorGroup[]; on: (id: string) => boolean
}) {
  const row = d?.states[state]?.[target]?.[String(horizon)]
  if (!row) return null
  const unit = target === 'resp_adm_per100k' ? '%' : ' pts'
  const items = groups
    .map((g) => ({ g, v: row[g.id] ?? 0 }))
    .filter((x) => Math.abs(x.v) >= 0.05)
    .sort((a, b) => Math.abs(b.v) - Math.abs(a.v))
  const max = Math.max(1, ...items.map((x) => Math.abs(x.v)))
  return (
    <div className="drivers">
      <b>What's driving it</b> <span className="muted small">(default model, {horizon} wk ahead, vs the latest week)</span>
      {items.map(({ g, v }) => (
        <div key={g.id} className={`drow ${on(g.id) ? '' : 'off'}`}>
          <span className="dname">{g.name}</span>
          <span className="dbar">
            <span className={v >= 0 ? 'up' : 'down'} style={{ width: `${(Math.abs(v) / max) * 50}%`, [v >= 0 ? 'left' : 'right']: '50%' }} />
          </span>
          <span className="dval">{v > 0 ? '+' : ''}{v.toFixed(1)}{unit}</span>
        </div>
      ))}
      <div className="muted small">Pushes add up (roughly) to the forecast's change. <span className="lbl est">estimated</span></div>
    </div>
  )
}
