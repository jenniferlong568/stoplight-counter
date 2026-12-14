import type { FeatureCollection, Point } from 'geojson'

export type LandmarkKind = 'square' | 'park' | 'water' | 'campus'

export interface LandmarkProperties {
  name: string
  kind: LandmarkKind
}

export type Landmarks = FeatureCollection<Point, LandmarkProperties>

/** Escapes a name for a Leaflet divIcon, whose html is set as raw HTML. */
export function escapeHtml(text: string): string {
  return text.replace(/[&<>"']/g, (c) => `&#${c.charCodeAt(0)};`)
}

/** Basemaps: the full OSM map, or Esri's faint gray one (almost no labels) for the simple map. */
export const TILES = {
  full: {
    url: 'https://tile.openstreetmap.org/{z}/{x}/{y}.png',
    attribution: '&copy; <a href="https://www.openstreetmap.org/copyright">OpenStreetMap</a> contributors',
    maxZoom: 19,
    maxNativeZoom: 19,
  },
  simple: {
    // CARTO's no-label tiles now need an API key; this Esri layer doesn't.
    url: 'https://server.arcgisonline.com/ArcGIS/rest/services/Canvas/World_Light_Gray_Base/MapServer/tile/{z}/{y}/{x}',
    attribution: 'Tiles &copy; Esri &mdash; Esri, DeLorme, NAVTEQ',
    maxZoom: 19,
    // Esri draws this layer to zoom 16; closer in, Leaflet enlarges those tiles.
    maxNativeZoom: 16,
  },
} as const
