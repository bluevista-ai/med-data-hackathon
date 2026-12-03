import { useMemo } from 'react'
import DeckGL from '@deck.gl/react'
import { ColumnLayer, GeoJsonLayer } from '@deck.gl/layers'
import { Map } from 'react-map-gl/maplibre'
import 'maplibre-gl/dist/maplibre-gl.css'
import type { AreaFile, ForecastFile, Hospital, TargetId } from './types'

// Free basemap, no key needed.
const BASEMAP = 'https://basemaps.cartocdn.com/gl/dark-matter-gl-style/style.json'

export interface ViewState {
  longitude: number
  latitude: number
  zoom: number
  pitch: number
  bearing: number
  transitionDuration?: number
}

export const VIEWS: Record<string, Omit<ViewState, 'pitch' | 'bearing'>> = {
  US: { longitude: -98.5, latitude: 38.5, zoom: 3.6 },
  UT: { longitude: -111.7, latitude: 39.4, zoom: 6.1 },
  CA: { longitude: -119.5, latitude: 37.2, zoom: 5.3 },
}

interface Props {
  hospitals: Hospital[]
  forecast: ForecastFile | null
  target: TargetId
  horizon: number
  selectedId: string | null
  onSelect: (h: Hospital) => void
  viewState: ViewState
  onViewState: (v: ViewState) => void
  override?: Record<string, number> | null // toggle version's forecast by state
  areas?: AreaFile | null
  // Season replay: values and colors for a past week (ratio = forecast / latest known).
  replay?: { value: Record<string, number>; ratio: Record<string, number> } | null
  selectedHsa?: string | null
  showRisk?: boolean
  onMapLoad?: () => void
}

const COUNTIES = `${import.meta.env.BASE_URL}data/counties.geojson`
type CountyProps = { fips: string; name: string; state: string; hsa?: string; risk_multiplier?: number }

// Community risk 0.75 (light) to 1.35 (deep purple).
function riskColor(r?: number): [number, number, number, number] {
  if (r === undefined) return [0, 0, 0, 0]
  const t = Math.min(1, Math.max(0, (r - 0.8) / 0.5))
  return [Math.round(70 + 120 * t), Math.round(110 - 70 * t), Math.round(200 - 20 * t), Math.round(40 + 130 * t)]
}

// Surge level from forecast vs the same week last year.
function surgeColor(ratio: number | null): [number, number, number] {
  if (ratio === null || !isFinite(ratio)) return [120, 130, 150]
  if (ratio < 0.9) return [70, 160, 220] // falling
  if (ratio < 1.15) return [90, 200, 140] // steady
  if (ratio < 1.5) return [245, 190, 70] // rising
  return [235, 85, 80] // high
}

export default function MapView(p: Props) {
  // Phase 1a: every hospital shows its state's forecast (placeholder model).
  // Phase 3 replaces this with each hospital's own area forecast.
  const byState = useMemo(() => {
    const out: Record<string, { value: number; ratio: number | null }> = {}
    if (!p.forecast) return out
    for (const [st, f] of Object.entries(p.forecast.states)) {
      const pt = f.forecast.find((x) => x.target === p.target && x.horizon === p.horizon)
      if (p.replay) {
        if (p.replay.value[st] !== undefined) out[st] = { value: p.replay.value[st], ratio: p.replay.ratio[st] ?? null }
        continue
      }
      const v = p.override?.[st] ?? pt?.value
      if (pt && v !== undefined) out[st] = { value: v, ratio: pt.last_year ? v / pt.last_year : null }
    }
    return out
  }, [p.forecast, p.target, p.horizon, p.override, p.replay])

  const local = (h: Hospital) =>
    p.target === 'resp_adm_per100k' && h.hsa_id ? p.areas?.areas[h.hsa_id]?.local_factor ?? 1 : 1

  const data = useMemo(() => p.hospitals.filter((h) => h.lat !== null && h.lon !== null), [p.hospitals])
  const scale = p.target === 'resp_adm_per100k' ? 6000 : 900

  const layer = new ColumnLayer<Hospital>({
    id: 'hospitals',
    data,
    diskResolution: 12,
    // Keep columns a similar size on screen at every zoom level.
    radius: Math.min(20000, Math.max(250, 2500 * 2 ** (6 - p.viewState.zoom))),
    extruded: true,
    elevationScale: Math.min(4, Math.max(0.05, 2 ** (6 - p.viewState.zoom))),
    pickable: true,
    getPosition: (h) => [h.lon as number, h.lat as number],
    // Respiratory admissions are scaled to each hospital's area (local ER trend).
    getElevation: (h) => (byState[h.state]?.value ?? 0) * scale * local(h),
    getFillColor: (h) =>
      h.id === p.selectedId ? [255, 255, 255] : surgeColor(byState[h.state]?.ratio ?? null),
    updateTriggers: { getElevation: [byState, scale, p.areas], getFillColor: [byState, p.selectedId] },
    onClick: (info) => info.object && p.onSelect(info.object),
  })

  const risk = new GeoJsonLayer<CountyProps>({
    id: 'risk',
    data: COUNTIES,
    visible: !!p.showRisk,
    filled: true,
    stroked: false,
    pickable: !!p.showRisk,
    getFillColor: (f) => riskColor(f.properties.risk_multiplier),
  })
  const area = new GeoJsonLayer<CountyProps>({
    id: 'area',
    data: COUNTIES,
    visible: !!p.selectedHsa,
    filled: true,
    stroked: true,
    getFillColor: (f) => (f.properties.hsa === p.selectedHsa ? [95, 179, 255, 45] : [0, 0, 0, 0]),
    getLineColor: (f) => (f.properties.hsa === p.selectedHsa ? [95, 179, 255, 230] : [0, 0, 0, 0]),
    lineWidthMinPixels: 1.5,
    updateTriggers: { getFillColor: [p.selectedHsa], getLineColor: [p.selectedHsa] },
  })

  return (
    <DeckGL
      viewState={p.viewState}
      onViewStateChange={(e) => p.onViewState(e.viewState as ViewState)}
      controller
      layers={[risk, area, layer]}
      getTooltip={({ object, layer }) => {
        if (!object) return null
        if (layer?.id === 'risk') {
          const c = (object as { properties: CountyProps }).properties
          return { html: `<b>${c.name} County, ${c.state}</b><br/>Community risk ×${c.risk_multiplier ?? '–'}` }
        }
        const h = object as Hospital
        return { html: `<b>${h.name}</b><br/>${h.city}, ${h.state}` }
      }}
    >
      <Map mapStyle={BASEMAP} onLoad={() => p.onMapLoad?.()} />
    </DeckGL>
  )
}
