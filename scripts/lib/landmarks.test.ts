import { describe, expect, test } from 'vitest'
import { parseWktPoint, sparqlQuery, toLandmarks, WANTED, type Wanted } from './landmarks.ts'

const wanted: Wanted[] = [
  { label: 'Harvard Square', qid: 'Q1587858', kind: 'square' },
  { label: 'Fresh Pond', qid: 'Q7331959', kind: 'water' },
]
const binding = (qid: string, wkt: string) => ({
  item: { value: `http://www.wikidata.org/entity/${qid}` },
  coord: { value: wkt },
})

describe('landmarks from Wikidata', () => {
  test('reads WKT points as [lon, lat]', () => {
    expect(parseWktPoint('Point(-71.118889 42.373611)')).toEqual([-71.118889, 42.373611])
    expect(parseWktPoint('nonsense')).toBeNull()
  })

  test('labels each item, keeps the first coordinate, and lists missing ones', () => {
    const { features, missing } = toLandmarks(
      {
        results: {
          bindings: [
            binding('Q1587858', 'Point(-71.1188891 42.3736111)'),
            binding('Q1587858', 'Point(-71 42)'),
            binding('Q999', 'Point(-70 41)'),
          ],
        },
      },
      wanted,
    )
    expect(features).toEqual([
      {
        type: 'Feature',
        geometry: { type: 'Point', coordinates: [-71.118889, 42.373611] },
        properties: { name: 'Harvard Square', kind: 'square' },
      },
    ])
    expect(missing).toEqual(['Fresh Pond'])
  })

  test('asks for every wanted item in one query, with no duplicate IDs', () => {
    const q = sparqlQuery()
    for (const w of WANTED) expect(q).toContain(`wd:${w.qid} `)
    expect(new Set(WANTED.map((w) => w.qid)).size).toBe(WANTED.length)
  })
})
