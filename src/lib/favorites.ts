import type { LonLat } from './routing'
import type { Place } from './geocoding'
import { asPlace, isLonLat, type Mode } from './storage'
import { formatDistance } from './format'

/** A route the runner saved to come back to. */
export interface Favorite {
  id: string
  name: string
  mode: Mode
  /** Draw mode: the dots. Empty in address mode. */
  dots: LonLat[]
  /** Address mode: start and end. Null in draw mode. */
  start: Place | null
  end: Place | null
  loop: boolean
  /** The optimizer's detours, if the saved route was optimized. */
  vias: (LonLat | null)[] | null
  /** The route before optimizing, so "Optimized: N fewer" still reads right. */
  before: { signals: number; distanceMeters: number } | null
  /** What the route measured when it was saved. */
  distanceMeters: number | null
  signals: number | null
  savedAt: number
}

const KEY = 'stoplight-counter:favorites:v1'
export const MAX_FAVORITES = 50
const MAX_DOTS = 200
const MAX_NAME = 80

function finiteOrNull(v: unknown): number | null {
  return typeof v === 'number' && Number.isFinite(v) && v >= 0 ? v : null
}

function asFavorite(v: unknown): Favorite | null {
  if (typeof v !== 'object' || v === null) return null
  const f = v as Record<string, unknown>
  if (typeof f.id !== 'string' || typeof f.name !== 'string') return null
  if (f.mode !== 'draw' && f.mode !== 'addresses') return null
  const dots = Array.isArray(f.dots) ? f.dots.filter(isLonLat).slice(0, MAX_DOTS) : []
  const start = asPlace(f.start)
  const end = asPlace(f.end)
  // A favorite has to be a route you can load.
  if (f.mode === 'draw' ? dots.length < 2 : !start || !end) return null
  const vias = Array.isArray(f.vias) ? f.vias.map((p) => (isLonLat(p) ? p : null)) : null
  const b = f.before as Record<string, unknown> | null | undefined
  const before =
    vias && b && finiteOrNull(b.signals) !== null && finiteOrNull(b.distanceMeters) !== null
      ? { signals: b.signals as number, distanceMeters: b.distanceMeters as number }
      : null
  return {
    id: f.id,
    name: f.name.trim().slice(0, MAX_NAME) || 'Saved run',
    mode: f.mode,
    dots: f.mode === 'draw' ? dots : [],
    start: f.mode === 'addresses' ? start : null,
    end: f.mode === 'addresses' ? end : null,
    loop: f.loop === true,
    vias: before ? vias : null,
    before,
    distanceMeters: finiteOrNull(f.distanceMeters),
    signals: finiteOrNull(f.signals),
    savedAt: finiteOrNull(f.savedAt) ?? 0,
  }
}

/** Reads saved favorites, dropping any that are damaged. Never throws. */
export function loadFavorites(storage: Pick<Storage, 'getItem'> | undefined): Favorite[] {
  try {
    const parsed: unknown = JSON.parse(storage?.getItem(KEY) ?? '[]')
    if (!Array.isArray(parsed)) return []
    return parsed.map(asFavorite).filter((f): f is Favorite => f !== null).slice(0, MAX_FAVORITES)
  } catch {
    return []
  }
}

/** Saves favorites; ignores storage that is full or unavailable. */
export function saveFavorites(storage: Pick<Storage, 'setItem'> | undefined, favorites: Favorite[]): void {
  try {
    storage?.setItem(KEY, JSON.stringify(favorites))
  } catch {
    // The app still works; favorites just won't survive a reload.
  }
}

/** Newest first, capped, with the name tidied. */
export function addFavorite(list: Favorite[], favorite: Favorite): Favorite[] {
  const name = favorite.name.trim().slice(0, MAX_NAME) || 'Saved run'
  return [{ ...favorite, name }, ...list.filter((f) => f.id !== favorite.id)].slice(0, MAX_FAVORITES)
}

/** A starting name for the save box, e.g. "Central Square → Union Square". */
export function suggestName(fav: Pick<Favorite, 'mode' | 'start' | 'end' | 'loop' | 'distanceMeters'>): string {
  if (fav.mode === 'addresses' && fav.start && fav.end) {
    return `${fav.start.label} → ${fav.end.label}${fav.loop ? ' and back' : ''}`
  }
  const kind = fav.loop ? 'Loop' : 'Run'
  return fav.distanceMeters === null ? kind : `${kind}, ${formatDistance(fav.distanceMeters).mi}`
}

export function newId(): string {
  // crypto.randomUUID needs https; the phone dev server is plain http.
  return `${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 8)}`
}
