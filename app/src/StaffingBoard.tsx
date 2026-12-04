import { useEffect, useMemo, useRef, useState } from 'react'
import type { NetHospital, NetworkFile } from './types'
import { HALVES, SHIFT_HOURS, UNITS, cellKey, fmtDay, gaps, lateRateOf, peopleOf, scheduled, shortName, usd, usedSet, type AllAssigned, type Person, type Rates } from './netmath'
import { heatClass } from './Overview'

type Contact = { s: 'wait' | 'yes' | 'no'; t: string }
const now = () => new Date().toLocaleTimeString([], { hour: 'numeric', minute: '2-digit' })
// Simulated replies: the same person always answers the same way, so the demo is repeatable.
const saysYes = (id: string) => [...id].reduce((s, c) => s + c.charCodeAt(0), 0) % 3 !== 0

// Staffing (C3 schedule first): the open-shift board, and for the shift you click, who to ask in order.
export default function StaffingBoard({ h, net, days, all, rates, update }: {
  h: NetHospital; net: NetworkFile; days: string[]; all: AllAssigned; rates: Rates
  update: (fn: (a: Record<string, string[]>) => Record<string, string[]>) => void
}) {
  const assigned = all[h.id] ?? {}
  const [week, setWeek] = useState(0)
  const dayIdx = [0, 1, 2, 3, 4, 5, 6].map((d) => d + 7 * week)
  const g = useMemo(() => gaps(h, assigned, dayIdx), [h, assigned, week]) // eslint-disable-line react-hooks/exhaustive-deps
  const open = g.reduce((s, x) => s + x.short, 0)
  const worstKey = () => { const w = [...g].sort((a, b) => b.short - a.short)[0]; return cellKey(w.unit, w.half, w.day) }
  const [pick, setPick] = useState<string>(worstKey)
  const [contact, setContact] = useState<Record<string, Contact>>({})
  const [posted, setPosted] = useState<Record<string, number>>({})
  const [msg, setMsg] = useState<string | null>(null)
  const timers = useRef<number[]>([])
  useEffect(() => () => timers.current.forEach(clearTimeout), [])
  useEffect(() => { if (!dayIdx.includes(Number(pick.split('|')[2]))) setPick(worstKey()) }, [week]) // eslint-disable-line react-hooks/exhaustive-deps

  const people = useMemo(() => peopleOf(net.hospitals, rates), [net, rates])
  const used = usedSet(all)
  const late = lateRateOf(rates)
  const [pu, ph, pdS] = pick.split('|'), pd = Number(pdS)
  const need = h.need_per_shift[pu]?.[pd] ?? 0
  const base = scheduled(h, pu, ph, pd)
  const booked = assigned[pick] ?? []
  const short = Math.max(0, need - base - booked.length)

  // Who to ask: float nurses (cheapest first), then staff nurses off that day (fewest shifts that week, overtime), then travel.
  const weekDays = new Set(dayIdx)
  const cands = useMemo(() => {
    const out: (Person & { note: string; order: number })[] = []
    for (const p of h.pool) {
      if (!p.units.includes(pu) || !p.available.includes(pd) || used.has(`${p.id}|${pd}`)) continue
      const float = p.kind.startsWith('Float')
      const free = p.available.filter((d) => weekDays.has(d)).length
      out.push({ ...people[p.id], note: float ? `float · free ${free} days this week` : 'agency · books in 1 day', order: float ? p.rate : 1000 + p.rate })
    }
    for (const n of h.nurses) {
      if (n.unit !== pu || n.shifts.includes(pd) || used.has(`${n.id}|${pd}`)) continue
      const wk = n.shifts.filter((d) => weekDays.has(d)).length
      if (wk >= 4) continue
      out.push({ ...people[n.id], note: `${n.shift} nurse · ${wk} shift${wk === 1 ? '' : 's'} this week`, order: 100 + wk + (n.shift === ph ? 0 : 0.5) })
    }
    return out.sort((a, b) => a.order - b.order).slice(0, 7)
  }, [h, pick, all, week]) // eslint-disable-line react-hooks/exhaustive-deps

  const book = (id: string, k = pick) => update((a) => (a[k]?.includes(id) ? a : { ...a, [k]: [...(a[k] ?? []), id] }))
  const text = (ids: string[]) => {
    const k = pick
    setContact((c) => ({ ...c, ...Object.fromEntries(ids.map((id) => [`${k}|${id}`, { s: 'wait', t: `texted ${now()}` } as Contact])) }))
    ids.forEach((id, i) => {
      timers.current.push(window.setTimeout(() => {
        const yes = saysYes(id)
        setContact((c) => ({ ...c, [`${k}|${id}`]: { s: yes ? 'yes' : 'no', t: yes ? `said yes ${now()}` : 'declined' } }))
        if (yes) book(id, k)
      }, 1800 + i * 900))
    })
  }
  const call = (id: string) => {
    setContact((c) => ({ ...c, [`${pick}|${id}`]: { s: 'yes', t: `booked by phone ${now()}` } }))
    book(id)
  }
  const unbook = (id: string) => update((a) => ({ ...a, [pick]: (a[pick] ?? []).filter((x) => x !== id) }))

  // Auto-fill: every open shift this week from this hospital's pool, cheapest first (float before travel).
  const fillPlan = () => {
    const u = usedSet(all), adds: { k: string; id: string }[] = []
    for (const x of [...g].filter((y) => y.short > 0).sort((a, b) => b.short - a.short)) {
      let s = x.short
      for (const p of [...h.pool].sort((a, b) => a.rate - b.rate)) {
        if (s <= 0) break
        if (!p.units.includes(x.unit) || !p.available.includes(x.day) || u.has(`${p.id}|${x.day}`)) continue
        u.add(`${p.id}|${x.day}`); adds.push({ k: cellKey(x.unit, x.half, x.day), id: p.id }); s--
      }
    }
    return adds
  }
  const plan = fillPlan()
  const autoFill = () => {
    update((a) => { const n = { ...a }; for (const x of plan) n[x.k] = [...(n[x.k] ?? []), x.id]; return n })
    setMsg(`Booked ${plan.length} shifts from the pool, cheapest first. ${open - plan.length} still need overtime or agency.`)
  }
  const post = () => {
    setPosted({ ...posted, [week]: open })
    setMsg(`Posted ${open} open shifts to the ${net.network} float pool app. Nurses can claim them there (simulated).`)
  }

  const inWeek = Object.entries(assigned).filter(([k]) => weekDays.has(Number(k.split('|')[2])))
  const bookedCost = inWeek.reduce((s, [, ids]) => s + ids.reduce((t, id) => t + (people[id]?.rate ?? 0) * SHIFT_HOURS, 0), 0)
  const bookedN = inWeek.reduce((s, [, ids]) => s + ids.length, 0)
  const dlabel = (i: number) => new Date(days[i] + 'T12:00:00').toLocaleDateString('en-US', { weekday: 'short', day: 'numeric' })
  const stColor = { wait: '#f59e0b', yes: 'var(--good)', no: '#c3c7ce' }
  const pending = cands.filter((c) => !contact[`${pick}|${c.id}`]).slice(0, 3)

  return (
    <>
      <header className="bc-head">
        <div><div className="pre">{h.name} · {h.city}, {h.state}</div><h1>Staffing</h1></div>
        <span className="bc-sp" />
        <div className="bc-seg" role="group" aria-label="Week">
          <button className={week === 0 ? 'on' : ''} onClick={() => setWeek(0)}>This week</button>
          <button className={week === 1 ? 'on' : ''} onClick={() => setWeek(1)}>Next week</button>
        </div>
        <button className="bc-btn" onClick={post} disabled={!open || posted[week] === open}>{posted[week] === open && open ? `Posted ${open}` : 'Post to float pool'}</button>
        <button className="bc-btn pri" onClick={autoFill} disabled={!plan.length}>Auto-fill {plan.length} shift{plan.length === 1 ? '' : 's'}</button>
      </header>

      <section className="bc-panel bc-pad">
        <div className="bc-h2"><h2>Open shifts, {fmtDay(days[dayIdx[0]])} – {fmtDay(days[dayIdx[6]])}</h2>
          <span className="mut">{open} open · click a shift to see who to ask</span></div>
        <table className="bc-heat big mono" style={{ marginTop: 10 }}>
          <thead><tr><th />{dayIdx.map((d) => <th key={d}>{dlabel(d)}</th>)}</tr></thead>
          <tbody>
            {UNITS.map((u) => HALVES.map((hf) => (
              <tr key={u + hf}><td className="rh">{u} {hf}</td>
                {dayIdx.map((d) => {
                  const k = cellKey(u, hf, d)
                  const x = g.find((y) => y.unit === u && y.half === hf && y.day === d)!
                  const added = (assigned[k] ?? []).length
                  const cls = x.short ? heatClass(x.short) : added ? 'hok' : 'h0'
                  return (
                    <td key={d} className={`c ${cls} ${k === pick ? 'pick' : ''}`} onClick={() => setPick(k)}
                      title={`${x.need} needed · ${x.have - added} scheduled · ${added} added`}>
                      {x.short ? `−${x.short}` : added ? '✓' : '·'}
                    </td>
                  )
                })}
              </tr>
            )))}
          </tbody>
        </table>
        <div className="bc-legend">
          <span><i className="h0" />covered</span><span><i className="h1" />1 short</span><span><i className="h2" />2–3</span><span><i className="h3" />4+</span><span><i className="hok" />filled here</span>
          <span className="bc-sp" />
          <span>Booked this week: <b className="mono">{bookedN}</b> shifts, {usd(bookedCost)} (about {usd(bookedN * late * SHIFT_HOURS)} last minute)</span>
        </div>
      </section>

      {msg && <div className="bc-toast" onClick={() => setMsg(null)}>{msg}</div>}

      <section className="bc-panel">
        <div className="bc-ph">
          <h2>{fmtDay(days[pd])} · {pu} {ph}</h2>
          <span className="mono" style={{ color: short ? 'var(--bad)' : 'var(--good)' }}>{short ? `${short} short` : 'covered'}</span>
          {booked.length > 0 && <span className="mono" style={{ color: 'var(--good)' }}>{booked.length} booked</span>}
          <span className="mut">who to ask, in order: qualified, free that {ph === 'night' ? 'night' : 'day'}, under 4 shifts that week</span>
          <span className="bc-sp" />
          <button className="bc-btn sm" disabled={!short || !pending.length} onClick={() => text(pending.map((p) => p.id))}>Text top {pending.length || 3} at once</button>
        </div>
        {booked.length > 0 && (
          <div className="bc-row" style={{ display: 'flex', gap: 8, flexWrap: 'wrap' }}>
            <span className="mut">Booked:</span>
            {booked.map((id) => <span key={id} className="bc-chip">{people[id]?.name ?? id}{people[id] && people[id].home !== h.id ? ` (${shortName(net.hospitals.find((x) => x.id === people[id].home)?.name ?? '')})` : ''}<button aria-label="Remove" onClick={() => unbook(id)}>×</button></span>)}
          </div>
        )}
        {cands.map((c, i) => {
          const st = contact[`${pick}|${c.id}`]
          return (
            <div key={c.id} className="bc-row" style={{ gridTemplateColumns: '22px 1.4fr 1.4fr 70px 150px 130px' }}>
              <span className="mono mut">{i + 1}</span>
              <div><div style={{ fontWeight: 500 }}>{c.name}</div><div className="mut" style={{ fontSize: 12 }}>{c.kind.replace(/ \(.*\)/, '')} · {c.units.join(', ')}</div></div>
              <span style={{ color: 'var(--ink2)' }}>{c.note}</span>
              <span className="mono" style={{ color: 'var(--ink2)' }}>${Math.round(c.rate)}/h</span>
              <span style={{ fontSize: 12, color: st ? (st.s === 'yes' ? 'var(--good)' : 'var(--ink2)') : 'var(--ink3)' }}>
                <i className="bc-dot" style={{ background: st ? stColor[st.s] : '#e6e8ec' }} />{st ? st.t : 'not asked'}
              </span>
              <div style={{ display: 'flex', gap: 6, justifyContent: 'flex-end' }}>
                <button className="bc-btn sm" disabled={!!st || !short} onClick={() => text([c.id])}>Text</button>
                <button className="bc-btn sm pri" disabled={st?.s === 'yes' || st?.s === 'wait' || !short} onClick={() => call(c.id)}>Call</button>
              </div>
            </div>
          )
        })}
        {!cands.length && <div className="bc-row bc-note" style={{ display: 'block' }}>No one free and qualified for this shift. Post it to the float pool or ask an agency.</div>}
        <div className="bc-row bc-note" style={{ display: 'block' }}>Texts and calls are simulated. Preview: “{shortName(h.name)} needs {pu} RNs {fmtDay(days[pd])}, {ph === 'night' ? '19:00–07:00' : '07:00–19:00'}. Reply YES to take it.” Need = base staffing + forecast extra patients ÷ patients per RN.</div>
      </section>
    </>
  )
}
