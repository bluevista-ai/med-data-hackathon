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
  const [selected, setSelected] = useState<Set<string>>(new Set())
  const [previewId, setPreviewId] = useState<string | null>(null)
  const [posted, setPosted] = useState<Record<string, number>>({})
  const [msg, setMsg] = useState<string | null>(null)
  const timers = useRef<number[]>([])
  useEffect(() => () => timers.current.forEach(clearTimeout), [])
  useEffect(() => {
    if (!dayIdx.includes(Number(pick.split('|')[2]))) {
      setPick(worstKey())
      setSelected(new Set())
      setPreviewId(null)
    }
  }, [week]) // eslint-disable-line react-hooks/exhaustive-deps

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
  const lastMinuteCost = bookedN * late * SHIFT_HOURS
  const costDifference = lastMinuteCost - bookedCost
  const dlabel = (i: number) => new Date(days[i] + 'T12:00:00').toLocaleDateString('en-US', { weekday: 'short', day: 'numeric' })
  const selectable = cands.filter((c) => !contact[`${pick}|${c.id}`] && short > 0)
  const selectedPending = cands.filter((c) => selected.has(c.id) && !contact[`${pick}|${c.id}`])
  const preview = cands.find((c) => c.id === previewId) ?? cands[0]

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
                    <td key={d} className={`c ${cls} ${k === pick ? 'pick' : ''}`} onClick={() => { setPick(k); setSelected(new Set()); setPreviewId(null) }}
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
          <span>Booked this week: <b className="mono">{bookedN}</b> shifts · {costDifference >= 0
            ? <>estimated savings <b>{usd(costDifference)}</b> vs last-minute booking</>
            : <>estimated <b>{usd(-costDifference)}</b> more than last-minute booking</>}</span>
        </div>
      </section>

      {msg && <div className="bc-toast" onClick={() => setMsg(null)}>{msg}</div>}

      <section className="bc-panel">
        <div className="bc-ph">
          <h2>{fmtDay(days[pd])} · {pu} {ph}</h2>
          <span className="mono" style={{ color: short ? 'var(--bad)' : 'var(--good)' }}>{short ? `${short} short` : 'covered'}</span>
          {booked.length > 0 && <span className="mono" style={{ color: 'var(--good)' }}>{booked.length} booked</span>}
          <span className="bc-sp" />
        </div>
        {booked.length > 0 && (
          <div className="bc-row" style={{ display: 'flex', gap: 8, flexWrap: 'wrap' }}>
            <span className="mut">Booked:</span>
            {booked.map((id) => <span key={id} className="bc-chip">{people[id]?.name ?? id}{people[id] && people[id].home !== h.id ? ` (${shortName(net.hospitals.find((x) => x.id === people[id].home)?.name ?? '')})` : ''}<button aria-label="Remove" onClick={() => unbook(id)}>×</button></span>)}
          </div>
        )}
        <div className="outreach-body staffing-contact-body">
          <div className="ptable-wrap">
            <table className="ptable">
              <thead><tr>
                <th><input type="checkbox" aria-label="Select all nurses to text" checked={selectable.length > 0 && selectedPending.length === selectable.length}
                  onChange={(e) => setSelected(e.target.checked ? new Set(selectable.map((c) => c.id)) : new Set())} /></th>
                <th>Nurse</th><th>Qualified units</th><th>Availability</th><th>Rate</th><th>Status</th>
              </tr></thead>
              <tbody>
                {cands.map((c) => {
                  const st = contact[`${pick}|${c.id}`]
                  const chosen = preview?.id === c.id
                  return (
                    <tr key={c.id} className={chosen ? 'sel' : ''} onClick={() => setPreviewId(c.id)}>
                      <td onClick={(e) => e.stopPropagation()}><input type="checkbox" disabled={!!st || !short} checked={selected.has(c.id)}
                        onChange={() => setSelected((s) => { const next = new Set(s); if (next.has(c.id)) next.delete(c.id); else next.add(c.id); return next })} /></td>
                      <td>{c.name}<div className="mut" style={{ fontSize: 11 }}>{c.kind.replace(/ \(.*\)/, '')}</div></td>
                      <td>{c.units.join(', ')}</td><td>{c.note}</td><td className="mono">${Math.round(c.rate)}/h</td>
                      <td className={st?.s === 'yes' ? 'okc' : 'muted'}>{st?.t ?? 'Not contacted'}</td>
                    </tr>
                  )
                })}
                {!cands.length && <tr><td colSpan={6}>No one free and qualified for this shift. Post it to the float pool or ask an agency.</td></tr>}
              </tbody>
            </table>
          </div>
          <aside className="msg">
            <b>Message preview</b>
            {preview ? <>
              <div className="muted small">To {preview.name} by text (simulated)</div>
              <div className="bubble sms">Hi {preview.name.split(' ')[0]}, {shortName(h.name)} needs {short} RN{short === 1 ? '' : 's'} for {fmtDay(days[pd])}, {ph === 'night' ? '19:00–07:00' : '07:00–19:00'}. Are you available? Reply YES to accept.</div>
            </> : <div className="muted small">Select an available nurse to preview the text.</div>}
            <button className="primary" disabled={!short || !selectedPending.length} onClick={() => text(selectedPending.map((c) => c.id))}>
              Text {selectedPending.length} selected (simulated)
            </button>
            <div className="muted small">Texts and replies are simulated. The roster is an example; no real messages are sent.</div>
          </aside>
        </div>
      </section>
    </>
  )
}
