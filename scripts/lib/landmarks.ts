// The simple map's landmarks, looked up by their Wikidata IDs (stable, unlike names:
// there is a second "Union Square" in Allston).
import type { Feature, Point } from 'geojson'
import type { LandmarkKind, LandmarkProperties } from '../../src/lib/landmarks.ts'

export interface Wanted {
  /** The label shown on the map. */
  label: string
  /** Wikidata item, e.g. Q1587858 for Harvard Square. */
  qid: string
  kind: LandmarkKind
}

/** Major landmarks for runners in Cambridge and Somerville. */
export const WANTED: Wanted[] = [
  { label: 'Harvard Square', qid: 'Q1587858', kind: 'square' },
  { label: 'Central Square', qid: 'Q5061835', kind: 'square' },
  { label: 'Kendall Square', qid: 'Q6388934', kind: 'square' },
  { label: 'Inman Square', qid: 'Q6035057', kind: 'square' },
  { label: 'Porter Square', qid: 'Q7231656', kind: 'square' },
  { label: 'Davis Square', qid: 'Q5241972', kind: 'square' },
  { label: 'Union Square', qid: 'Q7886041', kind: 'square' },
  { label: 'Teele Square', qid: 'Q7694227', kind: 'square' },
  { label: 'Ball Square', qid: 'Q4851213', kind: 'square' },
  { label: 'Magoun Square', qid: 'Q6732388', kind: 'square' },
  { label: 'Assembly Square', qid: 'Q4808671', kind: 'square' },
  { label: 'Lechmere', qid: 'Q6511624', kind: 'square' },
  { label: 'Fresh Pond', qid: 'Q7331959', kind: 'water' },
  { label: 'Danehy Park', qid: 'Q49523046', kind: 'park' },
  { label: 'Cambridge Common', qid: 'Q5025392', kind: 'park' },
  { label: 'Magazine Beach', qid: 'Q49321911', kind: 'park' },
  { label: 'Harvard Yard', qid: 'Q2838342', kind: 'campus' },
  { label: 'MIT', qid: 'Q49108', kind: 'campus' },
  { label: 'Tufts', qid: 'Q49120', kind: 'campus' },
]

/** One SPARQL query for every landmark's coordinates. */
export function sparqlQuery(wanted: Wanted[] = WANTED): string {
  return `SELECT ?item ?coord WHERE { VALUES ?item { ${wanted.map((w) => `wd:${w.qid}`).join(' ')} } ?item wdt:P625 ?coord . }`
}

export interface SparqlResult {
  results: { bindings: { item: { value: string }; coord: { value: string } }[] }
}

/** "Point(-71.118889 42.373611)" → [lon, lat] */
export function parseWktPoint(wkt: string): [number, number] | null {
  const m = /^Point\(\s*(-?[\d.]+)\s+(-?[\d.]+)\s*\)$/.exec(wkt.trim())
  return m ? [Number(m[1]), Number(m[2])] : null
}

export function toLandmarks(
  result: SparqlResult,
  wanted: Wanted[] = WANTED,
): { features: Feature<Point, LandmarkProperties>[]; missing: string[] } {
  const coords = new Map<string, [number, number]>()
  for (const b of result.results.bindings) {
    const qid = b.item.value.split('/').pop()!
    const p = parseWktPoint(b.coord.value)
    // An item can have more than one coordinate; keep the first.
    if (p && !coords.has(qid)) coords.set(qid, p)
  }
  const features: Feature<Point, LandmarkProperties>[] = []
  const missing: string[] = []
  for (const w of wanted) {
    const p = coords.get(w.qid)
    if (!p) missing.push(w.label)
    else
      features.push({
        type: 'Feature',
        geometry: { type: 'Point', coordinates: [round(p[0]), round(p[1])] },
        properties: { name: w.label, kind: w.kind },
      })
  }
  return { features, missing }
}

const round = (n: number) => Math.round(n * 1e6) / 1e6
