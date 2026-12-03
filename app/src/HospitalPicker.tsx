import { useMemo, useState } from 'react'
import type { Hospital } from './types'

// Search box over all CMS hospitals. Matches name, city, county, state or CMS ID.
export default function HospitalPicker({ hospitals, onPick }: { hospitals: Hospital[]; onPick: (h: Hospital) => void }) {
  const [q, setQ] = useState('')
  const [open, setOpen] = useState(false)
  const [active, setActive] = useState(0)

  const index = useMemo(
    () => hospitals.map((h) => ({ h, text: `${h.name} ${h.city} ${h.county} ${h.state} ${h.id}`.toLowerCase() })),
    [hospitals],
  )
  const results = useMemo(() => {
    const words = q.toLowerCase().split(/\s+/).filter(Boolean)
    if (!words.length) return []
    return index.filter((x) => words.every((w) => x.text.includes(w))).slice(0, 12).map((x) => x.h)
  }, [q, index])

  const pick = (h: Hospital) => {
    onPick(h)
    setQ('')
    setOpen(false)
  }

  return (
    <div className="picker">
      <input
        value={q}
        placeholder={`Search ${hospitals.length.toLocaleString()} hospitals by name, city or state…`}
        onChange={(e) => { setQ(e.target.value); setOpen(true); setActive(0) }}
        onFocus={() => setOpen(true)}
        onBlur={() => setTimeout(() => setOpen(false), 150)}
        onKeyDown={(e) => {
          if (e.key === 'ArrowDown') setActive((a) => Math.min(a + 1, results.length - 1))
          if (e.key === 'ArrowUp') setActive((a) => Math.max(a - 1, 0))
          if (e.key === 'Enter' && results[active]) pick(results[active])
          if (e.key === 'Escape') setOpen(false)
        }}
        aria-label="Search hospitals"
      />
      {open && results.length > 0 && (
        <ul className="results">
          {results.map((h, i) => (
            <li key={h.id} className={i === active ? 'active' : ''} onMouseDown={() => pick(h)}>
              <b>{h.name}</b>
              <span className="muted"> {h.city}, {h.state}{h.er ? ' · ER' : ''}{h.coord_quality === 'missing' ? ' · not on map' : ''}</span>
            </li>
          ))}
        </ul>
      )}
    </div>
  )
}
