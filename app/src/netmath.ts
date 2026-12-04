import type { NetHospital } from './types'

export const UNITS = ['ER', 'ICU', 'Med-Surg'] as const
export const HALVES = ['day', 'night'] as const
export const SHIFT_HOURS = 12

export const cellKey = (unit: string, half: string, day: number) => `${unit}|${half}|${day}`

// Staff nurses already scheduled on a shift.
export function scheduled(h: NetHospital, unit: string, half: string, day: number) {
  return h.nurses.filter((n) => n.unit === unit && n.shift === half && n.shifts.includes(day)).length
}

// Open slots per shift for a range of days, after pool assignments.
export function gaps(h: NetHospital, assigned: Record<string, string[]>, days: number[]) {
  const out: { unit: string; half: string; day: number; need: number; have: number; short: number }[] = []
  for (const unit of UNITS) for (const half of HALVES) for (const day of days) {
    const need = h.need_per_shift[unit]?.[day] ?? 0
    const have = scheduled(h, unit, half, day) + (assigned[cellKey(unit, half, day)]?.length ?? 0)
    out.push({ unit, half, day, need, have, short: Math.max(0, need - have) })
  }
  return out
}

export const usd = (v: number) => v.toLocaleString('en-US', { style: 'currency', currency: 'USD', maximumFractionDigits: 0 })

export function areaChange(h: NetHospital, horizon = 2) {
  const f = h.area_forecast?.[horizon - 1]
  return h.area_latest && f ? 100 * (f / h.area_latest - 1) : null
}

export function trendOf(pct: number | null) {
  return pct === null ? 'steady' : pct >= 15 ? 'rising' : pct <= -10 ? 'falling' : 'steady'
}

export const fmtDay = (iso: string) =>
  new Date(iso + 'T12:00:00').toLocaleDateString('en-US', { weekday: 'short', month: 'short', day: 'numeric' })

// ---- Network-wide booking helpers (console redesign) ----

// Bookings for every hospital: hospital id -> shift key -> booked person ids.
export type AllAssigned = Record<string, Record<string, string[]>>
export type Rates = Record<string, number | null>

export interface Person { id: string; name: string; kind: string; units: string[]; rate: number; home: string; staff: boolean }

export const shortName = (name: string) => name.replace(/ (Hospital|Center)$/, '')

export function lateRateOf(r: Rates) {
  return 0.5 * (r.overtime_rn ?? 67.5) + 0.5 * (r.agency_rn ?? 90.54)
}

// Everyone who can be booked: pool nurses at their own rate, staff nurses at overtime.
export function peopleOf(hs: NetHospital[], r: Rates): Record<string, Person> {
  const out: Record<string, Person> = {}
  for (const h of hs) {
    for (const p of h.pool) out[p.id] = { id: p.id, name: p.name, kind: p.kind, units: p.units, rate: p.rate, home: h.id, staff: false }
    for (const n of h.nurses) out[n.id] = { id: n.id, name: n.name, kind: 'Staff (overtime)', units: [n.unit], rate: r.overtime_rn ?? 67.5, home: h.id, staff: true }
  }
  return out
}

// "id|day" for every booking anywhere in the network.
export function usedSet(all: AllAssigned) {
  const s = new Set<string>()
  for (const cells of Object.values(all)) for (const [k, ids] of Object.entries(cells)) for (const id of ids) s.add(`${id}|${k.split('|')[2]}`)
  return s
}

export const openIn = (h: NetHospital, a: Record<string, string[]>, days: number[]) => gaps(h, a, days).reduce((s, g) => s + g.short, 0)

export const isFloat = (p: { kind: string }) => p.kind.startsWith('Float')

export interface Move {
  id: string; kind: 'own' | 'borrow'; to: string; from?: string
  adds: { k: string; id: string }[]; title: string; why: string; save: number
}

const DOW = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat']
const dayList = (iso: string[], ds: number[]) =>
  [...new Set(ds)].sort((a, b) => a - b).map((d) => DOW[new Date(iso[d] + 'T12:00:00').getDay()]).join(', ')

// Suggested moves for one week: each hospital fills from its own pool first (cheapest first),
// then hospitals in the same state lend float nurses they can't use. Savings are against
// covering the same shifts last minute.
export function planMoves(hs: NetHospital[], all: AllAssigned, days: string[], dayIdx: number[], late: number): Move[] {
  const next: AllAssigned = Object.fromEntries(hs.map((h) => [h.id, { ...(all[h.id] ?? {}) }]))
  const used = usedSet(all)
  const moves: Move[] = []
  const take = (target: NetHospital, pool: NetHospital['pool']) => {
    const adds: { k: string; id: string; day: number; rate: number }[] = []
    for (const g of gaps(target, next[target.id], dayIdx).filter((x) => x.short > 0).sort((a, b) => b.short - a.short)) {
      let short = g.short
      for (const p of [...pool].sort((a, b) => a.rate - b.rate)) {
        if (short <= 0) break
        if (!p.units.includes(g.unit) || !p.available.includes(g.day) || used.has(`${p.id}|${g.day}`)) continue
        const k = cellKey(g.unit, g.half, g.day)
        next[target.id][k] = [...(next[target.id][k] ?? []), p.id]
        used.add(`${p.id}|${g.day}`)
        adds.push({ k, id: p.id, day: g.day, rate: p.rate })
        short--
      }
    }
    return adds
  }
  const saveOf = (adds: { rate: number }[]) => adds.reduce((s, a) => s + (late - a.rate) * SHIFT_HOURS, 0)
  for (const h of hs) {
    const before = openIn(h, next[h.id], dayIdx)
    const adds = take(h, h.pool.filter(isFloat))
    if (adds.length) moves.push({
      id: `own|${h.id}`, kind: 'own', to: h.id, adds, save: saveOf(adds),
      title: `Fill ${adds.length} ${shortName(h.name)} shifts from its own float pool`,
      why: `${before} open this week; ${new Set(adds.map((a) => a.id)).size} of its pool nurses are free and qualified (${dayList(days, adds.map((a) => a.day))})`,
    })
  }
  const order = [...hs].sort((a, b) => openIn(b, next[b.id], dayIdx) - openIn(a, next[a.id], dayIdx))
  for (const to of order) {
    for (const from of hs) {
      if (from.id === to.id || from.state !== to.state) continue
      const before = openIn(to, next[to.id], dayIdx)
      if (before <= 0) break
      if (openIn(from, next[from.id], dayIdx) >= before) continue // never lend from a hospital that's worse off
      const adds = take(to, from.pool.filter(isFloat))
      if (!adds.length) continue
      const nurses = new Set(adds.map((a) => a.id)).size
      moves.push({
        id: `borrow|${from.id}|${to.id}`, kind: 'borrow', to: to.id, from: from.id, adds, save: saveOf(adds),
        title: `Send ${nurses} ${shortName(from.name)} float nurse${nurses > 1 ? 's' : ''} to ${shortName(to.name)}`,
        why: `${shortName(to.name)} is still short ${before} after its own pool; ${shortName(from.name)} has float nurses free ${dayList(days, adds.map((a) => a.day))}`,
      })
    }
  }
  return moves
}
