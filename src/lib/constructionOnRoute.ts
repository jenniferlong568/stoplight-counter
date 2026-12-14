import type { LineString, Position } from 'geojson'
import type { ConstructionFeature, ConstructionProperties } from './construction'

/** A construction project the route runs along. */
export interface ConstructionHit extends ConstructionProperties {
  /** How much of the route is on it, in meters. */
  meters: number
  /** Where the route first reaches it, in meters from the start. */
  firstAt: number
}

export interface OnRouteOptions {
  /** A route point this close to a construction line counts as on it. */
  nearMeters?: number
  /** Ignore less than this much overlap, so just crossing a street doesn't count. */
  minMeters?: number
}

const EARTH_RADIUS_M = 6_371_008.8
const STEP_M = 5
type XY = [number, number]

function projection(ref: Position) {
  const toRad = Math.PI / 180
  const cosLat = Math.cos(ref[1] * toRad)
  return ([lon, lat]: Position): XY => [
    (lon - ref[0]) * toRad * EARTH_RADIUS_M * cosLat,
    (lat - ref[1]) * toRad * EARTH_RADIUS_M,
  ]
}

function distToSegment(p: XY, a: XY, b: XY): number {
  const dx = b[0] - a[0]
  const dy = b[1] - a[1]
  const len2 = dx * dx + dy * dy
  const t = len2 === 0 ? 0 : Math.max(0, Math.min(1, ((p[0] - a[0]) * dx + (p[1] - a[1]) * dy) / len2))
  return Math.hypot(p[0] - (a[0] + t * dx), p[1] - (a[1] + t * dy))
}

/** Points every few meters along the route, each with its distance from the start. */
function samples(route: XY[]): { p: XY; at: number }[] {
  const out: { p: XY; at: number }[] = []
  let at = 0
  for (let i = 0; i < route.length - 1; i++) {
    const [a, b] = [route[i], route[i + 1]]
    const len = Math.hypot(b[0] - a[0], b[1] - a[1])
    const n = Math.max(1, Math.ceil(len / STEP_M))
    for (let k = 0; k < n; k++) {
      const t = k / n
      out.push({ p: [a[0] + t * (b[0] - a[0]), a[1] + t * (b[1] - a[1])], at: at + t * len })
    }
    at += len
  }
  if (route.length) out.push({ p: route[route.length - 1], at })
  return out
}

/**
 * The construction the route runs along (not just crosses), in route order.
 * Rows for the same project and street are merged.
 */
export function constructionOnRoute(
  route: LineString,
  features: ConstructionFeature[],
  { nearMeters = 12, minMeters = 40 }: OnRouteOptions = {},
): ConstructionHit[] {
  if (route.coordinates.length < 2 || features.length === 0) return []
  const project = projection(route.coordinates[0])
  const pts = samples(route.coordinates.map(project))
  const step = pts.length > 1 ? pts[pts.length - 1].at / (pts.length - 1) : 0
  // Per project+street: which route samples are on it. A set, so the city listing the
  // same stretch twice (Cambridge does) doesn't count those meters twice.
  const hits = new Map<string, { props: ConstructionFeature['properties']; on: Set<number> }>()

  for (const f of features) {
    const parts = f.geometry.type === 'LineString' ? [f.geometry.coordinates] : f.geometry.coordinates
    const lines = parts.map((part) => part.map(project))
    const all = lines.flat()
    if (all.length < 2) continue
    const xs = all.map((p) => p[0])
    const ys = all.map((p) => p[1])
    const [minX, maxX] = [Math.min(...xs) - nearMeters, Math.max(...xs) + nearMeters]
    const [minY, maxY] = [Math.min(...ys) - nearMeters, Math.max(...ys) + nearMeters]

    const key = `${f.properties.city}|${f.properties.name}|${f.properties.where}`
    pts.forEach(({ p }, i) => {
      if (p[0] < minX || p[0] > maxX || p[1] < minY || p[1] > maxY) return
      const near = lines.some((line) => line.some((a, j) => j > 0 && distToSegment(p, line[j - 1], a) <= nearMeters))
      if (!near) return
      let hit = hits.get(key)
      if (!hit) hits.set(key, (hit = { props: f.properties, on: new Set() }))
      hit.on.add(i)
    })
  }
  return [...hits.values()]
    .map(({ props, on }) => ({ ...props, meters: on.size * step, firstAt: pts[Math.min(...on)].at }))
    .filter((h) => h.meters >= minMeters)
    .sort((a, b) => a.firstAt - b.firstAt)
}
