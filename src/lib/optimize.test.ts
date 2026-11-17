import { describe, expect, test, vi } from 'vitest'
import type { LineString } from 'geojson'
import {
  detourPoint,
  MAX_LEGS,
  metersBetween,
  optimizeRoute,
  pickBest,
  pointAlong,
  requestCount,
  routeKey,
  TooManyLegsError,
  withVias,
  type OptimizeDeps,
} from './optimize'
import { ServiceError } from './errors'
import type { LonLat, RouteResult } from './routing'

// About 820 m apart, west to east along one latitude.
const a: LonLat = [-71.11, 42.37]
const b: LonLat = [-71.1, 42.37]
const line = (...pts: LonLat[]): LineString => ({ type: 'LineString', coordinates: pts })
const result = (l: LineString, distanceMeters: number): RouteResult => ({ line: l, distanceMeters })

describe('pickBest', () => {
  const direct = { via: null, distanceMeters: 1000, signals: 4 }
  test('fewest signals wins', () => {
    const quiet = { via: a, distanceMeters: 1100, signals: 1 }
    expect(pickBest([direct, quiet, { via: b, distanceMeters: 1050, signals: 2 }])).toBe(quiet)
  })
  test('ties go to the shorter route', () => {
    const short = { via: a, distanceMeters: 1010, signals: 1 }
    expect(pickBest([direct, { via: b, distanceMeters: 1200, signals: 1 }, short])).toBe(short)
  })
  test('detours longer than the stretch limit are ignored', () => {
    expect(pickBest([direct, { via: a, distanceMeters: 1300, signals: 0 }])).toBe(direct)
  })
  test('the direct route wins when nothing beats it', () => {
    expect(pickBest([direct, { via: a, distanceMeters: 1000, signals: 4 }])).toBe(direct)
  })
})

describe('withVias', () => {
  test('slots each via after its leg start and skips nulls', () => {
    const c: LonLat = [-71.09, 42.38]
    const v: LonLat = [0, 0]
    expect(withVias([a, b, c], [null, v])).toEqual([a, b, v, c])
    expect(withVias([a, b, a], [v, null])).toEqual([a, v, b, a])
    expect(withVias([a, b], [])).toEqual([a, b])
  })
})

describe('routeKey', () => {
  test('same points, same key', () => {
    expect(routeKey([a, b])).toBe(routeKey([[...a], [...b]]))
    expect(routeKey([a, b])).not.toBe(routeKey([b, a]))
  })
})

describe('detourPoint', () => {
  test('left of an eastward leg is north, right is south', () => {
    expect(detourPoint(a, b, 1)[1]).toBeGreaterThan(42.37)
    expect(detourPoint(a, b, -1)[1]).toBeLessThan(42.37)
  })
  test('pushes a quarter of the leg, between 150 and 500 m', () => {
    const mid: LonLat = [(a[0] + b[0]) / 2, 42.37]
    expect(metersBetween(mid, detourPoint(a, b, 1))).toBeCloseTo(metersBetween(a, b) / 4, 0)
    const near: LonLat = [-71.1095, 42.37] // ~40 m
    expect(metersBetween([(a[0] + near[0]) / 2, 42.37], detourPoint(a, near, 1))).toBeCloseTo(150, 0)
    const far: LonLat = [-71.0, 42.37] // ~9 km
    expect(metersBetween([(a[0] + far[0]) / 2, 42.37], detourPoint(a, far, 1))).toBeCloseTo(500, 0)
  })
})

describe('pointAlong', () => {
  test('halfway along an L-shaped line is the corner', () => {
    const corner: LonLat = [-71.1, 42.37]
    // Legs of equal length: east 0.01° lon, then north by the same distance.
    const north: LonLat = [-71.1, 42.37 + metersBetween(a, corner) / 111_195]
    const p = pointAlong(line(a, corner, north), 0.5)
    expect(metersBetween(p, corner)).toBeLessThan(1)
  })
  test('the ends are the ends', () => {
    expect(pointAlong(line(a, b), 0)).toEqual(a)
    expect(pointAlong(line(a, b), 1)).toEqual(b)
  })
})

describe('requestCount', () => {
  test('3 per normal leg, 1 per short leg, 0 for a zero leg, plus the final check', () => {
    const near: LonLat = [-71.1095, 42.37]
    expect(requestCount([a, b])).toBe(4)
    expect(requestCount([a, b, a])).toBe(7)
    expect(requestCount([a, near])).toBe(2)
    expect(requestCount([a, a])).toBe(1)
  })
})

describe('optimizeRoute', () => {
  // Signal counts live on the fake lines themselves.
  const counts = new WeakMap<LineString, number>()
  const tagged = (n: number, ...pts: LonLat[]) => {
    const l = line(...pts)
    counts.set(l, n)
    return l
  }
  function deps(over: Partial<OptimizeDeps> = {}): OptimizeDeps & { wait: ReturnType<typeof vi.fn> } {
    const wait = vi.fn(async () => {})
    return {
      alternatives: async () => [result(tagged(3, a, b), 820)],
      route: async (wps) => result(tagged(3, ...wps), 900),
      count: (l) => counts.get(l) ?? 0,
      wait,
      ...over,
    } as OptimizeDeps & { wait: ReturnType<typeof vi.fn> }
  }

  test('picks a quieter alternative and re-routes through its midpoint', async () => {
    const alt = tagged(1, a, [-71.105, 42.372], b)
    const route = vi.fn(async (wps: LonLat[]) => result(tagged(wps.length === 3 ? 1 : 3, ...wps), 900))
    const d = deps({ alternatives: async () => [result(tagged(3, a, b), 820), result(alt, 900)], route })
    const progress: number[][] = []
    const out = await optimizeRoute([a, b], { ...d, onProgress: (n, t) => progress.push([n, t]) })

    expect(out).not.toBeNull()
    expect(out!.vias[0]).toEqual(pointAlong(alt, 0.5))
    expect(out!.signals).toBe(1)
    expect(route).toHaveBeenLastCalledWith([a, out!.vias[0], b], undefined)
    // 1 alternatives call + 2 detours + 1 final, with a pause between each.
    expect(progress.at(-1)).toEqual([4, 4])
    expect(d.wait).toHaveBeenCalledTimes(3)
  })

  test('takes a side detour when that is quieter', async () => {
    const route = vi.fn(async (wps: LonLat[]) => {
      // The left detour (north) is quiet, the right one busier.
      const quiet = wps.length === 3 && wps[1][1] > 42.37
      return result(tagged(quiet ? 0 : 5, ...wps), 900)
    })
    const out = await optimizeRoute([a, b], deps({ route }))
    expect(out!.vias[0]).toEqual(detourPoint(a, b, 1))
    expect(out!.signals).toBe(0)
  })

  test('returns null and skips the final request when the direct route is best', async () => {
    const route = vi.fn(async (wps: LonLat[]) => result(tagged(5, ...wps), 900))
    expect(await optimizeRoute([a, b], deps({ route }))).toBeNull()
    expect(route).toHaveBeenCalledTimes(2) // the two detours only
  })

  test('a detour the router cannot reach is skipped', async () => {
    const route = vi.fn(async (wps: LonLat[]) => {
      if (wps.length === 3 && wps[1][1] > 42.37) throw new ServiceError('routing', 'no-route')
      return result(tagged(wps.length === 3 ? 0 : 0, ...wps), 900)
    })
    const out = await optimizeRoute([a, b], deps({ route }))
    expect(out!.vias[0]).toEqual(detourPoint(a, b, -1))
  })

  test('a failure on the main leg request stops the search', async () => {
    const d = deps({
      alternatives: async () => {
        throw new ServiceError('routing', 'rate-limited')
      },
    })
    await expect(optimizeRoute([a, b], d)).rejects.toMatchObject({ kind: 'rate-limited' })
  })

  test('cancelling stops the search', async () => {
    const controller = new AbortController()
    const d = deps({
      route: async () => {
        controller.abort()
        throw new DOMException('Aborted', 'AbortError')
      },
    })
    await expect(optimizeRoute([a, b], d, controller.signal)).rejects.toMatchObject({ name: 'AbortError' })
  })

  test('refuses routes with too many legs', async () => {
    const many = Array.from({ length: MAX_LEGS + 2 }, (_, i): LonLat => [-71.1 + i * 0.001, 42.37])
    await expect(optimizeRoute(many, deps())).rejects.toBeInstanceOf(TooManyLegsError)
  })
})
