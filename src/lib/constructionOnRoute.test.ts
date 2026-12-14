import { describe, expect, test } from 'vitest'
import type { LineString } from 'geojson'
import type { ConstructionFeature } from './construction'
import { constructionOnRoute } from './constructionOnRoute'

// About 82 m per 0.001° of longitude and 111 m per 0.001° of latitude here.
const route: LineString = { type: 'LineString', coordinates: [[-71.1, 42.37], [-71.09, 42.37]] } // ~820 m east

function street(where: string, coords: [number, number][], name = 'Paving'): ConstructionFeature {
  return {
    type: 'Feature',
    geometry: { type: 'LineString', coordinates: coords },
    properties: { city: 'Cambridge', name, where, link: null },
  }
}

describe('constructionOnRoute', () => {
  test('finds construction the route runs along, in route order, with the overlap length', () => {
    const later = street('Later St', [[-71.094, 42.37], [-71.092, 42.37]]) // ~164 m on the route
    const sooner = street('Sooner St', [[-71.099, 42.37], [-71.098, 42.37]]) // ~82 m
    const hits = constructionOnRoute(route, [later, sooner])
    expect(hits.map((h) => h.where)).toEqual(['Sooner St', 'Later St'])
    expect(hits[1].meters).toBeGreaterThan(150)
    expect(hits[1].meters).toBeLessThan(200)
    expect(hits[0].firstAt).toBeGreaterThan(60)
    expect(hits[0].firstAt).toBeLessThan(100)
  })

  test('just crossing a construction street does not count', () => {
    const crossing = street('Cross St', [[-71.095, 42.369], [-71.095, 42.371]])
    expect(constructionOnRoute(route, [crossing])).toEqual([])
  })

  test('a parallel street a block away does not count', () => {
    const parallel = street('Next St', [[-71.1, 42.3708], [-71.09, 42.3708]]) // ~90 m north
    expect(constructionOnRoute(route, [parallel])).toEqual([])
  })

  test('merges rows for the same project and street', () => {
    const a = street('Broadway', [[-71.099, 42.37], [-71.097, 42.37]])
    const b = street('Broadway', [[-71.097, 42.37], [-71.095, 42.37]])
    const hits = constructionOnRoute(route, [a, b])
    expect(hits).toHaveLength(1)
    expect(hits[0].meters).toBeGreaterThan(300)
  })

  test('the same stretch listed twice is not counted twice', () => {
    const a = street('Broadway', [[-71.099, 42.37], [-71.095, 42.37]])
    const hits = constructionOnRoute(route, [a, { ...a }])
    expect(hits).toHaveLength(1)
    expect(hits[0].meters).toBeLessThan(360) // ~328 m, not ~656
  })

  test('handles multi-part lines and empty input', () => {
    const multi: ConstructionFeature = {
      type: 'Feature',
      geometry: { type: 'MultiLineString', coordinates: [[[-71.099, 42.37], [-71.098, 42.37]]] },
      properties: { city: 'Somerville', name: 'Paving', where: 'Multi St', link: null },
    }
    expect(constructionOnRoute(route, [multi]).map((h) => h.where)).toEqual(['Multi St'])
    expect(constructionOnRoute(route, [])).toEqual([])
  })
})
