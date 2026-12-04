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
  replay?: Record<TargetId, Record<string, ReplaySeries>>
}

export interface ReplaySeries {
  weeks: string[]
  actual: (number | null)[]
  forecast: (number | null)[]
  p10: (number | null)[]
  p90: (number | null)[]
  carry_forward: (number | null)[]
}

export interface ForecastFile {
  generated_at: string
  model: string
  model_note: string
  targets: Record<TargetId, { name: string; unit: string }>
  horizons: number[]
  states: Record<string, StateForecast>
}

export interface GroupLift {
  drop_one_pct: number
  add_one_pct: number
}

export interface FactorGroup {
  id: string
  name: string
  signals: string[]
  always_on?: boolean
  lift?: Record<string, GroupLift>
  experimental?: boolean
  default_on?: boolean
}

export interface ScoresFile {
  generated_at: string
  target: TargetId
  metric: string
  groups: FactorGroup[]
  lift_note?: string
  default_key?: string
  combinations: {
    groups: string[]
    key: string
    mae: Record<string, Record<string, Record<string, number>>>
    forecast: Record<string, (number | null)[]>
    label: Label
  }[]
  baselines: { scope: string; season: string; horizon: number; model: string; mae: number; n: number }[]
}

export type Role = 'staffing' | 'population' | 'executive'

export interface DriversFile {
  generated_at: string
  groups: string[]
  units: Record<TargetId, string>
  states: Record<string, Partial<Record<TargetId, Record<string, Record<string, number | null>>>>>
}

export interface AreaForecast {
  name: string
  state: string
  counties: string[]
  pop: number | null
  risk_multiplier: number | null
  local_factor: number | null
  local_data?: boolean
  latest: number | null
  forecast: (number | null)[]
  p10: (number | null)[]
  p90: (number | null)[]
  label: Label
}
export interface AreaFile { generated_at: string; note: string; areas: Record<string, AreaForecast> }

export interface HospitalNumbers {
  beds?: number | null
  share_of_area_beds?: number | null
  ed_volume_band?: string | null
  resp_adm_week?: (number | null)[]
  resp_adm_week_latest?: number | null
  occ_pct?: (number | null)[]
  occ_pct_latest?: number | null
  extra_beds?: (number | null)[]
  resp_er_visits_week?: number | null
}
export interface HospitalForecastFile { generated_at: string; note: string; hospitals: Record<string, HospitalNumbers> }

export interface OutreachRow {
  rank: number
  hsa_id: string
  area: string | null
  state: string
  county: string
  fips: string
  zips: string[]
  groups: Record<string, number | null>
  expected_admissions_3wk?: number | null
  per_1000?: number | null
  risk_multiplier: number | null
  reasons: string[]
  trigger: string
  active: boolean
  score: number
  label: Label
}
export interface OutreachFile {
  generated_at: string
  virus_note: string
  smoke: { source: string | null; areas_forecast: number; threshold_aqi: number; max_aqi?: number; note: string }
  triggers: { virus: OutreachRow[]; smoke: OutreachRow[] }
  smoke_examples?: Record<string, { date: string; note: string; label: string; rows: OutreachRow[] }>
}

export interface StaffingDefaults {
  patients_per_rn: Record<string, number>
  shift_hours: number
  hourly_rate_usd: Record<string, number | null>
  late_mix: Record<string, number>
  sources: Record<string, string>
  note: string
}

export interface ScenariosFile {
  generated_at: string
  target: TargetId
  notes: Record<string, string>
  forecast: Record<'default' | 'snowstorm' | 'high_end', Record<string, (number | null)[]>>
  vaccinate_seniors: {
    assumptions: { extra_coverage_pts: number; vaccine_effectiveness: number; note: string }
    states: Record<string, { averted_3wk: number | null; flu65_3wk: number | null; coverage_65plus: number | null }>
    areas: Record<string, { averted_3wk: number | null; flu65_3wk: number | null }>
  }
}
export type Scenario = 'none' | 'high_end' | 'snowstorm' | 'vaccinate_seniors'

// Simulated Intermountain network (pipeline/synthetic.py).
export interface Flag { type: 'virus' | 'air' | 'followup'; label: string; detail: string }
export interface Patient {
  id: string; name: string; age: number; age_band: string; sex: string; zip: string | null
  conditions: string[]; last_visit_days: number; contact: 'SMS' | 'Email'; phone: string; email: string
  flags: Flag[]; priority: number
}
export interface Nurse { id: string; name: string; unit: string; shift: 'day' | 'night'; shifts: number[] }
export interface PoolNurse { id: string; name: string; kind: string; units: string[]; rate: number; available: number[] }
export interface NetHospital {
  id: string; name: string; full_name: string; city: string; state: string; why: string
  lat?: number | null; lon?: number | null
  hsa_id: string | null; area: string; beds: number; ed_volume_band: string | null
  occ_pct_latest: number | null; occ_pct: (number | null)[] | null; extra_beds: (number | null)[]
  resp_adm_week: (number | null)[] | null; resp_adm_week_latest: number | null
  area_latest: number | null; area_forecast: (number | null)[] | null; surge: boolean
  area_rates: Record<string, number>
  base_per_shift: Record<string, number>; need_per_shift: Record<string, number[]>
  nurses: Nurse[]; pool: PoolNurse[]; patients: Patient[]
}
export interface NetworkFile {
  generated_at: string; network: string; label: string; note: string; days: string[]
  ratio: Record<string, number>; hospitals: NetHospital[]
}
