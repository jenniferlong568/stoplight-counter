// Builds public/data/landmarks.geojson: the labels on the simple map.
//
//   node scripts/prepare-landmarks.ts            # uses the cached download if present
//   node scripts/prepare-landmarks.ts --refresh  # asks Wikidata again (one request)
//
// The list of landmarks is WANTED in scripts/lib/landmarks.ts; to add one, find its
// Wikidata ID (the Q number on its Wikidata page) and add a line there.

import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'
import { sparqlQuery, toLandmarks, type SparqlResult } from './lib/landmarks.ts'

const ROOT = join(import.meta.dirname, '..')
const CACHE_DIR = join(ROOT, 'scripts', '.cache')
const CACHE = join(CACHE_DIR, 'landmarks-wikidata.json')
const OUT = join(ROOT, 'public', 'data', 'landmarks.geojson')
const SPARQL_URL = 'https://query.wikidata.org/sparql'

const contact = process.env.STOPLIGHT_CONTACT
const userAgent = `stoplight-counter-dataprep/0.1${contact ? ` (${contact})` : ''}`

let raw: string
if (!process.argv.includes('--refresh') && existsSync(CACHE)) raw = readFileSync(CACHE, 'utf8')
else {
  console.log('Downloading landmark coordinates from Wikidata…')
  const res = await fetch(`${SPARQL_URL}?${new URLSearchParams({ query: sparqlQuery() })}`, {
    headers: { 'User-Agent': userAgent, Accept: 'application/sparql-results+json' },
  })
  raw = await res.text()
  if (!res.ok) throw new Error(`Wikidata: HTTP ${res.status}. Try again later.\n${raw.slice(0, 300)}`)
  mkdirSync(CACHE_DIR, { recursive: true })
  writeFileSync(CACHE, raw)
}

const { features, missing } = toLandmarks(JSON.parse(raw) as SparqlResult)
writeFileSync(OUT, JSON.stringify({ type: 'FeatureCollection', features }, null, 1))
console.log(`landmarks.geojson: ${features.length} landmarks`)
if (missing.length) console.log(`No coordinates on Wikidata for: ${missing.join(', ')}`)
