// Live map layers fetched in the browser (both services allow it, no key).

// RainViewer: the newest radar frame as a tile URL template.
export async function radarTileUrl(): Promise<string | null> {
  const r = await fetch('https://api.rainviewer.com/public/weather-maps.json')
  if (!r.ok) return null
  const j = await r.json()
  const last = j.radar?.past?.at(-1)
  return last ? `${j.host}${last.path}/256/{z}/{x}/{y}/2/1_1.png` : null
}

const RANK: Record<string, number> = { Extreme: 4, Severe: 3, Moderate: 2, Minor: 1 }

// NWS active warnings by county FIPS (alerts list the counties they cover as SAME codes).
export async function nwsAlertsByCounty(): Promise<Record<string, { events: string[]; severity: string }>> {
  const r = await fetch('https://api.weather.gov/alerts/active?status=actual&message_type=alert', {
    headers: { Accept: 'application/geo+json' },
  })
  if (!r.ok) return {}
  const j = await r.json()
  const out: Record<string, { events: string[]; severity: string }> = {}
  for (const f of j.features ?? []) {
    const p = f.properties ?? {}
    for (const code of p.geocode?.SAME ?? []) {
      const fips = String(code).slice(1) // "049035" -> "49035"
      const cur = out[fips] ?? { events: [], severity: 'Minor' }
      if (!cur.events.includes(p.event)) cur.events.push(p.event)
      if ((RANK[p.severity] ?? 0) > (RANK[cur.severity] ?? 0)) cur.severity = p.severity
      out[fips] = cur
    }
  }
  return out
}
