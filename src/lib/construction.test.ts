import { describe, expect, test } from 'vitest'
import type { FeatureCollection } from 'geojson'
import { cambridgeUrl, fromCambridge, fromSomerville, titleCase } from './construction'

const line = { type: 'LineString' as const, coordinates: [[-71.1, 42.37], [-71.09, 42.38]] }

describe('construction data', () => {
  test('asks Cambridge for this year only', () => {
    expect(decodeURIComponent(cambridgeUrl(2026))).toContain("YearProposed='2026'")
  })

  test('reads Cambridge projects, with a link only when it is https', () => {
    const fc: FeatureCollection = {
      type: 'FeatureCollection',
      features: [
        {
          type: 'Feature',
          geometry: line,
          properties: {
            ConstructionContract: 'Maintenance Paving Program',
            Street_Name: 'Broadway',
            StreetFrom: 'Prospect St',
            StreetTo: 'Quincy St',
            Webpage: 'https://www.cambridgema.gov/theworks',
          },
        },
        { type: 'Feature', geometry: line, properties: { Street_Name: 'Ashburton', Webpage: 'javascript:alert(1)' } },
        { type: 'Feature', geometry: { type: 'Point', coordinates: [-71.1, 42.37] }, properties: {} },
      ],
    }
    expect(fromCambridge(fc).map((f) => f.properties)).toEqual([
      {
        city: 'Cambridge',
        name: 'Maintenance Paving Program',
        where: 'Broadway from Prospect St to Quincy St',
        link: 'https://www.cambridgema.gov/theworks',
      },
      { city: 'Cambridge', name: 'Street construction', where: 'Ashburton', link: null },
    ])
  })

  test('reads Somerville streets under contract, tidying the shouty names', () => {
    const fc: FeatureCollection = {
      type: 'FeatureCollection',
      features: [{ type: 'Feature', geometry: line, properties: { STREETNAME: 'RUSH ST (S)', PlannedPavingType: 'Full Street' } }],
    }
    expect(fromSomerville(fc)[0].properties).toEqual({
      city: 'Somerville',
      name: 'Full Street paving (under contract)',
      where: 'Rush St (S)',
      link: null,
    })
  })

  test('title-cases street names', () => {
    expect(titleCase('GRANDVIEW AVE')).toBe('Grandview Ave')
    expect(titleCase('MACARTHUR ST')).toBe('Macarthur St')
  })
})
