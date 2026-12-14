import type { Feature, FeatureCollection, LineString, MultiLineString } from 'geojson'
import { fetchJson } from './errors'

/** One stretch of street with construction, from either city. */
export interface ConstructionProperties {
  city: 'Cambridge' | 'Somerville'
  /** The project, e.g. "Maintenance Paving Program". */
  name: string
  /** Where, e.g. "Broadway from Prospect St to Quincy St". */
  where: string
  /** The city's project page, if it has one (https only). */
  link: string | null
}

export type ConstructionFeature = Feature<LineString | MultiLineString, ConstructionProperties>

// Cambridge: the DPW "Five Year Street Construction Plan" layer; this year's work is YearProposed = year.
const CAMBRIDGE_URL = 'https://gisserver.cambridgema.gov/arcgis/rest/services/DPWAGOLLayers/MapServer/0/query'
// Somerville: the Pavement and Sidewalk Management Program; streets "under contract" are being worked on.
const SOMERVILLE_URL =
  'https://services7.arcgis.com/Tco18eJkayyK2DZU/arcgis/rest/services/FY24_Pavement_and_Sidewalk_Management_Program/FeatureServer/3/query'

export function cambridgeUrl(year: number): string {
  return `${CAMBRIDGE_URL}?${new URLSearchParams({
    where: `YearProposed='${year}'`,
    outFields: 'ConstructionContract,Street_Name,StreetFrom,StreetTo,Webpage',
    outSR: '4326',
    f: 'geojson',
  })}`
}

export const SOMERVILLE_CONSTRUCTION_URL = `${SOMERVILLE_URL}?${new URLSearchParams({
  where: "PlannedPavingYear='Street under contract'",
  outFields: 'STREETNAME,PlannedPavingType',
  outSR: '4326',
  f: 'geojson',
})}`

/** "RUSH ST (S)" → "Rush St (S)" */
export function titleCase(text: string): string {
  return text.toLowerCase().replace(/(^|[\s(-])([a-z])/g, (_, pre: string, c: string) => pre + c.toUpperCase())
}

const text = (v: unknown) => (typeof v === 'string' && v.trim() ? v.trim() : null)
const isLine = (f: Feature): f is Feature<LineString | MultiLineString> =>
  f.geometry?.type === 'LineString' || f.geometry?.type === 'MultiLineString'

export function fromCambridge(fc: FeatureCollection): ConstructionFeature[] {
  return fc.features.filter(isLine).map((f) => {
    const p = f.properties ?? {}
    const street = text(p.Street_Name)
    const from = text(p.StreetFrom)
    const to = text(p.StreetTo)
    const link = text(p.Webpage)
    return {
      type: 'Feature',
      geometry: f.geometry,
      properties: {
        city: 'Cambridge',
        name: text(p.ConstructionContract) ?? 'Street construction',
        where: street ? (from && to ? `${street} from ${from} to ${to}` : street) : '',
        link: link?.startsWith('https://') ? link : null,
      },
    }
  })
}

export function fromSomerville(fc: FeatureCollection): ConstructionFeature[] {
  return fc.features.filter(isLine).map((f) => {
    const p = f.properties ?? {}
    const type = text(p.PlannedPavingType)
    return {
      type: 'Feature',
      geometry: f.geometry,
      properties: {
        city: 'Somerville',
        name: type ? `${type} paving (under contract)` : 'Paving (under contract)',
        where: titleCase(text(p.STREETNAME) ?? ''),
        link: null,
      },
    }
  })
}

/**
 * Both cities' construction. If one city's server is down, the other still shows;
 * `failed` names the cities that didn't load.
 */
export async function loadConstruction(
  year: number,
  signal?: AbortSignal,
): Promise<{ features: ConstructionFeature[]; failed: string[] }> {
  const [cambridge, somerville] = await Promise.allSettled([
    fetchJson('data', cambridgeUrl(year), { signal }).then((fc) => fromCambridge(fc as FeatureCollection)),
    fetchJson('data', SOMERVILLE_CONSTRUCTION_URL, { signal }).then((fc) => fromSomerville(fc as FeatureCollection)),
  ])
  const features: ConstructionFeature[] = []
  const failed: string[] = []
  if (cambridge.status === 'fulfilled') features.push(...cambridge.value)
  else failed.push('Cambridge')
  if (somerville.status === 'fulfilled') features.push(...somerville.value)
  else failed.push('Somerville')
  return { features, failed }
}
