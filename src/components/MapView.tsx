import { useEffect } from 'react'
import L from 'leaflet'
import type { FeatureCollection } from 'geojson'
import {
  AttributionControl,
  Circle,
  GeoJSON,
  MapContainer,
  Marker,
  Polyline,
  Popup,
  TileLayer,
  useMap,
  useMapEvents,
} from 'react-leaflet'
import type { Intersection } from '../lib/countSignals'
import type { LonLat, RouteResult } from '../lib/routing'
import { formatDistance, pinLabels } from '../lib/format'
import type { Layout } from '../lib/layout'
import type { CenterRequest, Fix } from '../lib/geolocation'
import { escapeHtml, TILES, type Landmarks } from '../lib/landmarks'
import type { ConstructionFeature } from '../lib/construction'

// Between Union Square and Inman Square.
const CENTER: [number, number] = [42.3765, -71.0975]

const iconCache = new Map<string, L.DivIcon>()
function labelIcon(className: string, label: string, size: number): L.DivIcon {
  const key = `${className}|${label}`
  let icon = iconCache.get(key)
  if (!icon) {
    icon = L.divIcon({ className, html: `<span>${label}</span>`, iconSize: [size, size] })
    iconCache.set(key, icon)
  }
  return icon
}

const SOURCE_LABEL = { 'cambridge-gis': 'Cambridge GIS', osm: 'OpenStreetMap' } as const
const TYPE_LABEL = { signal: '', flashing_beacon: 'Flashing beacon', school_zone: 'School zone signal' } as const

function ClickToAdd({ onAdd }: { onAdd: (p: LonLat) => void }) {
  useMapEvents({ click: (e) => onAdd([e.latlng.lng, e.latlng.lat]) })
  return null
}

/** Zooms to each new route, leaving room for the one-line address card and the small bottom sheet. */
function FitToRoute({ route, layout }: { route: RouteResult | null; layout: Layout }) {
  const map = useMap()
  useEffect(() => {
    if (!route) return
    const bounds = L.latLngBounds(route.line.coordinates.map(([lon, lat]) => [lat, lon] as [number, number]))
    // On a laptop nothing covers the map; on a phone the address card and sheet do.
    const padding: Pick<L.FitBoundsOptions, 'paddingTopLeft' | 'paddingBottomRight'> =
      layout === 'desktop'
        ? { paddingTopLeft: [48, 48], paddingBottomRight: [48, 48] }
        : { paddingTopLeft: [24, 90], paddingBottomRight: [24, 210] }
    map.fitBounds(bounds, { ...padding, maxZoom: 17 })
  }, [map, route, layout])
  return null
}

function landmarkIcon(name: string, kind: string): L.DivIcon {
  const key = `landmark|${kind}|${name}`
  let icon = iconCache.get(key)
  if (!icon) {
    icon = L.divIcon({ className: `landmark landmark-${kind}`, html: `<span>${escapeHtml(name)}</span>`, iconSize: [0, 0] })
    iconCache.set(key, icon)
  }
  return icon
}

function constructionPopup(p: ConstructionFeature['properties']): string {
  const link = p.link ? `<br><a href="${escapeHtml(p.link)}" target="_blank" rel="noreferrer">Project page</a>` : ''
  return `<strong>🚧 ${escapeHtml(p.name)}</strong>${p.where ? `<br>${escapeHtml(p.where)}` : ''}<br><span class="muted">${p.city}</span>${link}`
}

const HERE_ICON = L.divIcon({ className: 'here-dot', html: '<span></span>', iconSize: [20, 20] })

/** Moves the map to the runner each time they tap the location button. */
function CenterOn({ request }: { request: CenterRequest | null }) {
  const map = useMap()
  useEffect(() => {
    if (!request) return
    const [lon, lat] = request.coordinates
    map.flyTo([lat, lon], Math.max(map.getZoom(), 16), { duration: 0.8 })
    // Only a new tap (a new id) moves the map; the dot moving on its own doesn't.
  }, [map, request?.id])
  return null
}

/** Leaflet only measures its container on window resize; re-measure when the layout flips. */
function ResizeOnLayout({ layout }: { layout: Layout }) {
  const map = useMap()
  useEffect(() => {
    map.invalidateSize()
  }, [map, layout])
  return null
}

interface Props {
  /** Route dots (draw mode) or start/end places (address mode). */
  dots: LonLat[]
  dotLabels?: string[]
  route: RouteResult | null
  intersections: Intersection[]
  boundaries: FeatureCollection | null
  /** Tap to add a dot; omit to turn tapping off. */
  onAdd?: (p: LonLat) => void
  /** Drag to move a dot; omit to make dots fixed. */
  onMove?: (index: number, p: LonLat) => void
  fitToRoute: boolean
  layout: Layout
  /** The runner's location, shown as a pulsing dot. */
  here: Fix | null
  centerOn: CenterRequest | null
  /** Plain basemap with only the landmarks labelled. */
  simpleMap: boolean
  landmarks: Landmarks | null
  /** Streets with construction; null hides them. */
  construction: ConstructionFeature[] | null
}

export function MapView({
  dots,
  dotLabels,
  route,
  intersections,
  boundaries,
  onAdd,
  onMove,
  fitToRoute,
  layout,
  here,
  centerOn,
  simpleMap,
  landmarks,
  construction,
}: Props) {
  const tiles = simpleMap ? TILES.simple : TILES.full
  const labels = pinLabels(intersections)
  return (
    <MapContainer
      center={CENTER}
      zoom={15}
      className="map"
      doubleClickZoom={false}
      attributionControl={false}
    >
      {/* key: Leaflet won't swap a tile layer's URL in place, so switching remounts it */}
      <TileLayer
        key={simpleMap ? 'simple' : 'full'}
        url={tiles.url}
        attribution={tiles.attribution}
        maxZoom={tiles.maxZoom}
        maxNativeZoom={tiles.maxNativeZoom}
      />
      {simpleMap &&
        landmarks?.features.map((f) => (
          <Marker
            key={f.properties.name}
            position={[f.geometry.coordinates[1], f.geometry.coordinates[0]]}
            icon={landmarkIcon(f.properties.name, f.properties.kind)}
            interactive={false}
            keyboard={false}
            zIndexOffset={-1000}
          />
        ))}
      <AttributionControl position="topright" />
      {boundaries && (
        <GeoJSON
          data={boundaries}
          interactive={false}
          style={{ color: '#475569', weight: 2, opacity: 0.4, dashArray: '6 6', fillOpacity: 0.03 }}
        />
      )}
      {onAdd && <ClickToAdd onAdd={onAdd} />}
      <ResizeOnLayout layout={layout} />
      {construction && construction.length > 0 && (
        <GeoJSON
          // While drawing, taps must reach the map to add dots, so the lines don't take them.
          key={`construction-${construction.length}-${onAdd ? 'draw' : 'view'}`}
          data={{ type: 'FeatureCollection', features: construction } as FeatureCollection}
          interactive={!onAdd}
          style={{ color: '#ea580c', weight: 6, opacity: 0.85, dashArray: '8 6', lineCap: 'butt' }}
          onEachFeature={(feature, layer) => {
            const p = (feature as ConstructionFeature).properties
            layer.bindPopup(constructionPopup(p))
          }}
        />
      )}
      {fitToRoute && <FitToRoute route={route} layout={layout} />}
      <CenterOn request={centerOn} />
      {here && (
        <>
          {here.accuracyMeters < 1000 && (
            <Circle
              center={[here.coordinates[1], here.coordinates[0]]}
              radius={here.accuracyMeters}
              interactive={false}
              pathOptions={{ color: '#1d4ed8', weight: 1, opacity: 0.25, fillColor: '#3b82f6', fillOpacity: 0.1 }}
            />
          )}
          <Marker
            position={[here.coordinates[1], here.coordinates[0]]}
            icon={HERE_ICON}
            interactive={false}
            keyboard={false}
            zIndexOffset={500}
          />
        </>
      )}
      {route && (
        <Polyline
          positions={route.line.coordinates.map(([lon, lat]) => [lat, lon] as [number, number])}
          pathOptions={{ color: '#2563eb', weight: 5, opacity: 0.75 }}
          interactive={false}
        />
      )}
      {intersections.map((x, i) => {
        const special = x.type !== 'signal'
        return (
          <Marker
            key={x.signalIds.join(',')}
            position={[x.coordinates[1], x.coordinates[0]]}
            icon={labelIcon(special ? 'signal-pin special' : 'signal-pin', labels[i], 24)}
          >
            <Popup>
              <strong>{x.location}</strong>
              <br />
              {x.city} · {SOURCE_LABEL[x.source]}
              {special && (
                <>
                  <br />
                  {TYPE_LABEL[x.type]}
                  {!x.counted && ' (not in the total)'}
                </>
              )}
              <br />
              At {formatDistance(x.distanceAlongRoute).mi}
              {x.passes > 1 && ` · passed ${x.passes}×`}
            </Popup>
          </Marker>
        )
      })}
      {dots.map(([lon, lat], i) => (
        <Marker
          key={i}
          position={[lat, lon]}
          draggable={!!onMove}
          zIndexOffset={1000}
          icon={labelIcon('route-dot', dotLabels?.[i] ?? String(i + 1), 28)}
          eventHandlers={{
            dragend: (e) => {
              const ll = (e.target as L.Marker).getLatLng()
              onMove?.(i, [ll.lng, ll.lat])
            },
          }}
        />
      ))}
    </MapContainer>
  )
}
