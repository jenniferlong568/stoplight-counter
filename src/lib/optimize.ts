import type { LineString } from 'geojson'
import type { AlternativesRouter, LonLat, RouteResult, Router } from './routing'

/**
 * Finding a route with fewer stoplights "in the same general area".
 *
 * The route is split into legs (dot to dot, or start to end and back). For each
 * leg we ask for the router's own alternatives and for two detours that bend
 * the leg out to the left and right, count the signals on each, and keep the
 * one with the fewest, as long as it is at most MAX_STRETCH times the length of
 * the direct leg. The winner is remembered as one extra "via" point on that leg,
 * so the normal router can rebuild the same route later. Finally the whole
 * route is routed once more and counted, because legs can share intersections.
 */

/** A detour may make a leg at most this much longer. */
export const MAX_STRETCH = 1.25
/** Above this many legs the search would take too many requests. */
export const MAX_LEGS = 10
/** Alternatives to ask the router for on each leg. */
export const ALTERNATIVES = 2
/** Pause between requests so a public routing server isn't hammered. */
export const REQUEST_GAP_MS = 1000
/** Legs shorter than this get no side detours (alternatives only). */
const MIN_DETOUR_LEG_METERS = 300
/** How far a side detour bends out: a quarter of the leg, kept within these limits. */
const DETOUR_MIN_METERS = 150
const DETOUR_MAX_METERS = 500

const EARTH_RADIUS_M = 6_371_008.8
const RAD = Math.PI / 180

function toXY([lon, lat]: LonLat, refLat: number): [number, number] {
  return [lon * RAD * EARTH_RADIUS_M * Math.cos(refLat * RAD), lat * RAD * EARTH_RADIUS_M]
}
function toLonLat([x, y]: [number, number], refLat: number): LonLat {
  return [x / (RAD * EARTH_RADIUS_M * Math.cos(refLat * RAD)), y / (RAD * EARTH_RADIUS_M)]
}

/** Straight-line distance in meters (flat-earth; fine within a city). */
export function metersBetween(a: LonLat, b: LonLat): number {
  const ref = (a[1] + b[1]) / 2
  const [ax, ay] = toXY(a, ref)
  const [bx, by] = toXY(b, ref)
  return Math.hypot(bx - ax, by - ay)
}

/**
 * The leg's midpoint pushed sideways: side 1 is left of the a→b direction, -1 right.
 * The push is a quarter of the leg, between 150 and 500 m.
 */
export function detourPoint(a: LonLat, b: LonLat, side: 1 | -1): LonLat {
  const ref = (a[1] + b[1]) / 2
  const [ax, ay] = toXY(a, ref)
  const [bx, by] = toXY(b, ref)
  const len = Math.hypot(bx - ax, by - ay)
  const push = Math.min(DETOUR_MAX_METERS, Math.max(DETOUR_MIN_METERS, len / 4))
  // Left-hand normal of (dx, dy) is (-dy, dx).
  const nx = (-(by - ay) / len) * side
  const ny = ((bx - ax) / len) * side
  return toLonLat([(ax + bx) / 2 + nx * push, (ay + by) / 2 + ny * push], ref)
}

/** The point a given fraction of the way along a line, by distance. */
export function pointAlong(line: LineString, fraction: number): LonLat {
  const pts = line.coordinates as LonLat[]
  if (pts.length === 1) return pts[0]
  const seg = pts.slice(1).map((p, i) => metersBetween(pts[i], p))
  let remaining = seg.reduce((s, d) => s + d, 0) * Math.min(1, Math.max(0, fraction))
  for (let i = 0; i < seg.length; i++) {
    if (remaining <= seg[i] || i === seg.length - 1) {
      const t = seg[i] === 0 ? 0 : Math.min(1, remaining / seg[i])
      const [a, b] = [pts[i], pts[i + 1]]
      return [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t]
    }
    remaining -= seg[i]
  }
  return pts[pts.length - 1]
}

/** Waypoints with each leg's via point (if any) slotted in after the leg's start. */
export function withVias(base: LonLat[], vias: (LonLat | null)[]): LonLat[] {
  return base.flatMap((p, i) => {
    const via = i < base.length - 1 ? vias[i] : null
    return via ? [p, via] : [p]
  })
}

/** A stable text key for a list of waypoints. */
export function routeKey(waypoints: LonLat[]): string {
  return waypoints.map(([lon, lat]) => `${lon.toFixed(6)},${lat.toFixed(6)}`).join(';')
}

export interface Candidate {
  /** Extra point that steers the router onto this option; null for the direct route. */
  via: LonLat | null
  distanceMeters: number
  signals: number
}

/**
 * The candidate with the fewest signals among those no longer than maxStretch ×
 * the direct route (the first candidate); ties go to the shorter one.
 */
export function pickBest(candidates: Candidate[], maxStretch = MAX_STRETCH): Candidate {
  const [direct] = candidates
  const limit = direct.distanceMeters * maxStretch
  return candidates
    .filter((c) => c === direct || c.distanceMeters <= limit)
    .reduce((best, c) =>
      c.signals < best.signals || (c.signals === best.signals && c.distanceMeters < best.distanceMeters) ? c : best,
    )
}

/** How many requests optimizeRoute will make for these waypoints. */
export function requestCount(base: LonLat[]): number {
  let n = 1 // the final check of the whole route
  for (let i = 0; i < base.length - 1; i++) {
    const len = metersBetween(base[i], base[i + 1])
    if (len < 1) continue
    n += len >= MIN_DETOUR_LEG_METERS ? 3 : 1
  }
  return n
}

export interface OptimizeDeps {
  alternatives: AlternativesRouter
  route: Router
  /** Signals on a line, using the same settings as the main count. */
  count: (line: LineString) => number
  /** Waits between requests; tests pass one that doesn't. */
  wait?: (ms: number, signal?: AbortSignal) => Promise<void>
  onProgress?: (done: number, total: number) => void
}

export interface OptimizeResult {
  /** One per leg; null keeps the leg as it was. */
  vias: (LonLat | null)[]
  route: RouteResult
  signals: number
}

export class TooManyLegsError extends Error {
  constructor() {
    super(`Optimizing works on routes with up to ${MAX_LEGS} legs`)
    this.name = 'TooManyLegsError'
  }
}

function sleep(ms: number, signal?: AbortSignal): Promise<void> {
  return new Promise((resolve, reject) => {
    const abort = () => {
      clearTimeout(timer)
      reject(new DOMException('Aborted', 'AbortError'))
    }
    const timer = setTimeout(() => {
      signal?.removeEventListener('abort', abort)
      resolve()
    }, ms)
    if (signal?.aborted) abort()
    else signal?.addEventListener('abort', abort, { once: true })
  })
}

function isAbortError(e: unknown): boolean {
  return e instanceof Error && e.name === 'AbortError'
}

/**
 * Searches each leg for a quieter way through and returns the via points plus
 * the whole re-routed route, or null when no leg has a better option.
 */
export async function optimizeRoute(
  base: LonLat[],
  deps: OptimizeDeps,
  signal?: AbortSignal,
): Promise<OptimizeResult | null> {
  const legs = base.length - 1
  if (legs < 1) return null
  if (legs > MAX_LEGS) throw new TooManyLegsError()

  const wait = deps.wait ?? sleep
  const total = requestCount(base)
  let done = 0
  let first = true
  // Every request goes through here: one at a time, with a pause in between.
  const call = async <T>(fn: () => Promise<T>): Promise<T> => {
    if (!first) await wait(REQUEST_GAP_MS, signal)
    first = false
    try {
      return await fn()
    } finally {
      deps.onProgress?.(++done, total)
    }
  }

  deps.onProgress?.(0, total)
  const vias: (LonLat | null)[] = []
  for (let i = 0; i < legs; i++) {
    const [a, b] = [base[i], base[i + 1]]
    const len = metersBetween(a, b)
    if (len < 1) {
      vias.push(null)
      continue
    }

    // A failure here (offline, rate limited…) stops the whole search.
    const routes = await call(() => deps.alternatives(a, b, ALTERNATIVES, signal))
    const candidates: Candidate[] = routes.map((r, k) => ({
      via: k === 0 ? null : pointAlong(r.line, 0.5),
      distanceMeters: r.distanceMeters,
      signals: deps.count(r.line),
    }))

    if (len >= MIN_DETOUR_LEG_METERS) {
      for (const side of [1, -1] as const) {
        const via = detourPoint(a, b, side)
        try {
          const r = await call(() => deps.route([a, via, b], signal))
          candidates.push({ via, distanceMeters: r.distanceMeters, signals: deps.count(r.line) })
        } catch (e) {
          // A detour point in a river or rail yard just isn't an option.
          if (isAbortError(e)) throw e
        }
      }
    }

    vias.push(pickBest(candidates).via)
  }

  if (vias.every((v) => v === null)) {
    deps.onProgress?.(total, total)
    return null
  }
  const route = await call(() => deps.route(withVias(base, vias), signal))
  return { vias, route, signals: deps.count(route.line) }
}
