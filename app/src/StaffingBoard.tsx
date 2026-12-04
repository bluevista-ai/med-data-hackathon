import { useMemo, useState } from 'react'
import type { NetHospital, PoolNurse, StaffingDefaults } from './types'
import { HALVES, SHIFT_HOURS, UNITS, cellKey, fmtDay, gaps, scheduled, usd } from './netmath'

// Week schedule by unit and shift. Red = short of what the forecast says you'll need.
// Drag a float or travel nurse onto a red shift (or click the nurse, then the shift).
export default function StaffingBoard({ h, days, assigned, setAssigned, defaults }: {
  h: NetHospital; days: string[]; assigned: Record<string, string[]>
  setAssigned: (a: Record<string, string[]>) => void; defaults: StaffingDefaults | null
}) {
  const [week, setWeek] = useState(0)
  const [picked, setPicked] = useState<string | null>(null)
  const [msg, setMsg] = useState<string | null>(null)
  const dayIdx = [0, 1, 2, 3, 4, 5, 6].map((d) => d + 7 * week)
  const g = useMemo(() => gaps(h, assigned, dayIdx), [h, assigned, week]) // eslint-disable-line react-hooks/exhaustive-deps
  const open = g.reduce((s, x) => s + x.short, 0)
  const top = [...g].filter((x) => x.short > 0).sort((a, b) => b.short - a.short).slice(0, 3)
  const rates = defaults?.hourly_rate_usd ?? { staff_rn: 45, overtime_rn: 67.5, agency_rn: 90.54 }
  const lateRate = 0.5 * (rates.overtime_rn ?? 67.5) + 0.5 * (rates.agency_rn ?? 90.54)
  const poolById = Object.fromEntries(h.pool.map((p) => [p.id, p]))
  const filled = Object.entries(assigned).filter(([k]) => dayIdx.includes(Number(k.split('|')[2])))
  const bookedCost = filled.reduce((s, [, ids]) => s + ids.reduce((t, id) => t + (poolById[id]?.rate ?? 0) * SHIFT_HOURS, 0), 0)
  const filledLateCost = filled.reduce((s, [, ids]) => s + ids.length * lateRate * SHIFT_HOURS, 0)
  const openLateCost = open * lateRate * SHIFT_HOURS

  const busy = (p: PoolNurse, day: number) => Object.entries(assigned).some(([k, ids]) => Number(k.split('|')[2]) === day && ids.includes(p.id))
  const assign = (poolId: string, unit: string, half: string, day: number) => {
    const p = poolById[poolId]
    if (!p) return
    if (!p.units.includes(unit)) return setMsg(`${p.name} isn't qualified for ${unit}.`)
    if (!p.available.includes(day)) return setMsg(`${p.name} isn't available ${fmtDay(days[day])}.`)
    if (busy(p, day)) return setMsg(`${p.name} is already booked ${fmtDay(days[day])}.`)
    const k = cellKey(unit, half, day)
    setAssigned({ ...assigned, [k]: [...(assigned[k] ?? []), poolId] })
    setMsg(`${p.name} booked: ${unit}, ${fmtDay(days[day])} ${half}.`)
    setPicked(null)
  }
  const unassign = (k: string, id: string) => setAssigned({ ...assigned, [k]: (assigned[k] ?? []).filter((x) => x !== id) })
  const autoFill = () => {
    const next = { ...assigned }
    const used = new Set(Object.entries(next).flatMap(([k, ids]) => ids.map((id) => `${id}|${k.split('|')[2]}`)))
    for (const x of [...g].sort((a, b) => b.short - a.short)) {
      let short = x.short
      for (const p of [...h.pool].sort((a, b) => a.rate - b.rate)) {
        if (short <= 0) break
        if (!p.units.includes(x.unit) || !p.available.includes(x.day) || used.has(`${p.id}|${x.day}`)) continue
        const k = cellKey(x.unit, x.half, x.day)
        next[k] = [...(next[k] ?? []), p.id]
        used.add(`${p.id}|${x.day}`)
        short--
      }
    }
    setAssigned(next)
    setMsg('Filled what the pool can cover, cheapest nurses first. The rest still needs overtime, agency or new hires.')
  }

  return (
    <div className="staffing">
      <div className="sim-banner">Connected to: staffing system (simulated roster). Needs come from the real forecast:
        base staffing + expected extra patients ÷ patients per nurse.</div>
      <div className="staff-top">
        <div>
          <div className="headline-text">
            {open > 0
              ? <>The week of {fmtDay(days[dayIdx[0]])} has <b className="bad">{open} open nurse shifts</b>.{' '}
                  {top.map((x) => `${fmtDay(days[x.day])} ${x.half} ${x.unit} needs ${x.short} more`).join('; ')}.</>
              : <>The week of {fmtDay(days[dayIdx[0]])} is fully staffed for the forecast.</>}
          </div>
          <div className="muted small">Booked from the pool now: {usd(bookedCost)} (vs {usd(filledLateCost)} last minute).
            {open > 0 && <> Covering the remaining {open} shifts last minute would cost about {usd(openLateCost)}.</>}</div>
        </div>
        <div className="row">
          <button className={week === 0 ? 'active' : ''} onClick={() => setWeek(0)}>This week</button>
          <button className={week === 1 ? 'active' : ''} onClick={() => setWeek(1)}>Next week</button>
          <button onClick={autoFill}>Auto-fill from pool</button>
        </div>
      </div>
      {msg && <div className="toast" onClick={() => setMsg(null)}>{msg}</div>}
      <div className="staff-body">
        <table className="grid">
          <thead>
            <tr><th></th>{dayIdx.map((d) => <th key={d}>{fmtDay(days[d])}</th>)}</tr>
          </thead>
          <tbody>
            {UNITS.map((unit) => HALVES.map((half) => (
              <tr key={unit + half}>
                <td className="rowhead">{unit}<span className="muted"> · {half}</span></td>
                {dayIdx.map((d) => {
                  const k = cellKey(unit, half, d)
                  const need = h.need_per_shift[unit]?.[d] ?? 0
                  const base = scheduled(h, unit, half, d)
                  const extra = assigned[k] ?? []
                  const have = base + extra.length
                  const short = Math.max(0, need - have)
                  return (
                    <td key={d} className={`cell ${short > 0 ? 'short' : 'ok'} ${picked ? 'droppable' : ''}`}
                      onDragOver={(e) => e.preventDefault()}
                      onDrop={(e) => assign(e.dataTransfer.getData('text/plain'), unit, half, d)}
                      onClick={() => picked && assign(picked, unit, half, d)}
                      title={`${need} needed · ${base} scheduled · ${extra.length} added`}>
                      <div className="cnum">{have}/{need}</div>
                      {short > 0 && <div className="cshort">−{short}</div>}
                      {extra.map((id) => (
                        <span key={id} className="chip" onClick={(e) => { e.stopPropagation(); unassign(k, id) }} title="Click to remove">
                          {poolById[id]?.name.split(' ')[0]}
                        </span>
                      ))}
                    </td>
                  )
                })}
              </tr>
            )))}
          </tbody>
        </table>
        <aside className="pool">
          <b>Nurse pool</b>
          <div className="muted small">Drag onto a red shift, or click a nurse then a shift.</div>
          {h.pool.map((p) => (
            <div key={p.id} className={`poolcard ${picked === p.id ? 'picked' : ''}`} draggable
              onDragStart={(e) => e.dataTransfer.setData('text/plain', p.id)} onClick={() => setPicked(picked === p.id ? null : p.id)}>
              <div><b>{p.name}</b> <span className="muted small">{p.kind}</span></div>
              <div className="small">{p.units.join(', ')} · {usd(p.rate)}/hr</div>
              <div className="avail">{dayIdx.map((d) => (
                <span key={d} className={`dot ${p.available.includes(d) ? (busy(p, d) ? 'busy' : 'free') : ''}`} title={fmtDay(days[d])} />
              ))}</div>
            </div>
          ))}
        </aside>
      </div>
      <div className="muted small">Cells show scheduled/needed nurses. Patients per RN: {Object.entries({ ER: 4, ICU: 2, 'Med-Surg': 5 }).map(([u, r]) => `${u} ${r}`).join(', ')} (California Title 22). Rates: staff ${rates.staff_rn}/hr, float +15%, travel ${rates.agency_rn}/hr; last minute = half overtime, half agency. <span className="lbl ass">assumed</span></div>
    </div>
  )
}
