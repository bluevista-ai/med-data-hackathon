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
