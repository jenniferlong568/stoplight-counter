export type PaceUnit = 'mi' | 'km'

/** Running pace: seconds per mile or per kilometer. */
export interface Pace {
  secondsPerUnit: number
  unit: PaceUnit
}

export const UNIT_METERS: Record<PaceUnit, number> = { mi: 1609.344, km: 1000 }
/** 2:00 to 30:00 per unit covers sprinting to walking. */
export const PACE_MIN_SECONDS = 120
export const PACE_MAX_SECONDS = 1800
/** Rough average wait at a red light, for the "up to" extra time. */
export const LIGHT_WAIT_SECONDS = 30

export function isValidPace(v: unknown): v is Pace {
  if (typeof v !== 'object' || v === null) return false
  const p = v as Record<string, unknown>
  return (
    (p.unit === 'mi' || p.unit === 'km') &&
    typeof p.secondsPerUnit === 'number' &&
    Number.isFinite(p.secondsPerUnit) &&
    p.secondsPerUnit >= PACE_MIN_SECONDS &&
    p.secondsPerUnit <= PACE_MAX_SECONDS
  )
}

/**
 * Seconds per unit from the minutes and seconds boxes, or null if they don't
 * make a sensible pace. An empty seconds box means :00.
 */
export function paceFromParts(minutes: string, seconds: string): number | null {
  const m = minutes.trim()
  const s = seconds.trim()
  if (!/^\d{1,2}$/.test(m) || !/^\d{0,2}$/.test(s)) return null
  const sec = s === '' ? 0 : Number(s)
  if (sec > 59) return null
  const total = Number(m) * 60 + sec
  return total >= PACE_MIN_SECONDS && total <= PACE_MAX_SECONDS ? total : null
}

/** The same pace in the other unit, rounded to the second. */
export function convertPace(pace: Pace, unit: PaceUnit): Pace {
  if (pace.unit === unit) return pace
  const perMeter = pace.secondsPerUnit / UNIT_METERS[pace.unit]
  return { unit, secondsPerUnit: Math.round(perMeter * UNIT_METERS[unit]) }
}

/** Minutes and seconds for the two input boxes, e.g. 570 → ['9', '30']. */
export function paceParts(secondsPerUnit: number): [string, string] {
  const s = Math.round(secondsPerUnit)
  return [String(Math.floor(s / 60)), String(s % 60).padStart(2, '0')]
}

/** Running time for a distance at a pace, in seconds. */
export function runSeconds(distanceMeters: number, pace: Pace): number {
  return (distanceMeters / UNIT_METERS[pace.unit]) * pace.secondsPerUnit
}

/** 1394 → "23:14", 4000 → "1:06:40". */
export function formatDuration(totalSeconds: number): string {
  const t = Math.max(0, Math.round(totalSeconds))
  const h = Math.floor(t / 3600)
  const m = Math.floor((t % 3600) / 60)
  const s = String(t % 60).padStart(2, '0')
  return h > 0 ? `${h}:${String(m).padStart(2, '0')}:${s}` : `${m}:${s}`
}
