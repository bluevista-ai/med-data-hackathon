// Shapes of the files in app/public/data. See docs/DATA_CONTRACT.md.

export type Label = 'observed' | 'estimated' | 'assumed'
export type TargetId = 'resp_adm_per100k' | 'pct_inpt_occ' | 'pct_icu_occ'

export interface Hospital {
  id: string
  name: string
  city: string
  state: string
  county: string
  zip: string
  lat: number | null
  lon: number | null
  coord_quality: 'geocoded' | 'zip_center' | 'missing'
  county_fips: string | null
  hsa_id: string | null
  hsa_name: string | null
  type: string
  ownership: string
  er: boolean
  rating: number | null
}

export interface ForecastPoint {
  target: TargetId
  horizon: number
  week: string
  value: number
  p10: number | null
  p90: number | null
  last_year: number | null
  label: Label
}

export interface StateForecast {
  latest_data_week: string
  issued_for_week: string
  actual: {
    weeks: string[]
    reporting_gap: boolean[]
    label: Label
  } & Record<TargetId, (number | null)[]>
  forecast: ForecastPoint[]
}

export interface ForecastFile {
  generated_at: string
  model: string
  model_note: string
  targets: Record<TargetId, { name: string; unit: string }>
  horizons: number[]
  states: Record<string, StateForecast>
}

export interface FactorGroup {
  id: string
  name: string
  signals: string[]
  always_on?: boolean
}

export interface ScoresFile {
  generated_at: string
  target: TargetId
  metric: string
  groups: FactorGroup[]
  combinations: { groups: string[]; mae: Record<string, Record<string, Record<string, number>>>; label: Label }[]
  baselines: { scope: string; season: string; horizon: number; model: string; mae: number; n: number }[]
}

export type Role = 'staffing' | 'population' | 'executive'
