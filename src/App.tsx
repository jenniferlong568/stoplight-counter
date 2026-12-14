import { useEffect, useMemo, useRef, useState } from 'react'
import type { FeatureCollection, MultiPolygon, Point } from 'geojson'
import { MapView } from './components/MapView'
import { BottomSheet } from './components/BottomSheet'
import { AddressInput } from './components/AddressInput'
import { countSignals, type Signal, type SignalProperties } from './lib/countSignals'
import { routeAlternatives, routeThrough, waypointsFor, type LonLat, type RouteResult } from './lib/routing'
import { MAX_LEGS, optimizeRoute, routeKey, TooManyLegsError, withVias } from './lib/optimize'
import type { Pace } from './lib/pace'
import type { Place } from './lib/geocoding'
import { distanceOutside } from './lib/coverage'
import { fetchJson, friendlyMessage, isAbort } from './lib/errors'
import { formatDistance } from './lib/format'
import { browserStorage, loadState, saveState, type Mode, type Settings } from './lib/storage'
import { hint } from './lib/hint'
import { useLayout } from './lib/layout'
import { useGeolocation } from './lib/geolocation'
import type { Landmarks } from './lib/landmarks'
import { loadConstruction, type ConstructionFeature } from './lib/construction'
import { constructionOnRoute } from './lib/constructionOnRoute'
import { addFavorite, loadFavorites, newId, saveFavorites, suggestName, type Favorite } from './lib/favorites'

const DATA_URL = `${import.meta.env.BASE_URL}data/`
// Ignore the odd stretch along a border street; warn about anything longer.
const OUTSIDE_WARNING_METERS = 50

const saved = loadState(browserStorage())
const savedFavorites = loadFavorites(browserStorage())

export default function App() {
  const [mode, setMode] = useState<Mode>(saved.mode)
  const [dots, setDots] = useState<LonLat[]>(saved.dots)
  const [start, setStart] = useState<Place | null>(saved.start)
  const [end, setEnd] = useState<Place | null>(saved.end)
  const [loop, setLoop] = useState(saved.loop)
  const [settings, setSettings] = useState<Settings>(saved.settings)
  const [signals, setSignals] = useState<Signal[]>([])
  const [boundaries, setBoundaries] = useState<FeatureCollection<MultiPolygon> | null>(null)
  const [dataError, setDataError] = useState<string | null>(null)
  const [landmarks, setLandmarks] = useState<Landmarks | null>(null)
  const [construction, setConstruction] = useState<ConstructionFeature[] | null>(null)
  const [constructionNote, setConstructionNote] = useState<string | null>(null)
  const [route, setRoute] = useState<RouteResult | null>(null)
  const [routing, setRouting] = useState(false)
  const [routeError, setRouteError] = useState<string | null>(null)
  const [retries, setRetries] = useState(0)
  const [pace, setPace] = useState<Pace | null>(saved.pace)
  // The optimized detours belong to one exact set of waypoints (`key`); edit the route and they lapse.
  const [optimized, setOptimized] = useState<{
    key: string
    vias: (LonLat | null)[]
    before: { signals: number; distanceMeters: number }
  } | null>(null)
  const [optimizeProgress, setOptimizeProgress] = useState<[number, number] | null>(null)
  const [optimizeNote, setOptimizeNote] = useState<{ key: string; text: string } | null>(null)
  const optimizeController = useRef<AbortController | null>(null)
  // Routes the optimizer already has (the winner and the original), so switching between
  // them doesn't ask the server again. Keyed by the exact waypoints.
  const routeCache = useRef(new Map<string, RouteResult>())
  const [favorites, setFavorites] = useState<Favorite[]>(savedFavorites)
  // Phone: the sheet starts small so the map has room; tap the handle for the details.
  const [sheetOpen, setSheetOpen] = useState(false)
  // Phone: once both addresses are picked the card shrinks to one line until tapped.
  const [editingAddresses, setEditingAddresses] = useState(false)
  const location = useGeolocation()

  useEffect(() => {
    fetchJson('data', DATA_URL + 'signals.geojson')
      .then((fc) => setSignals((fc as FeatureCollection<Point, SignalProperties>).features))
      .catch((e: unknown) => setDataError(friendlyMessage(e, 'data')))
    fetchJson('data', DATA_URL + 'boundaries.geojson')
      .then((fc) => setBoundaries(fc as FeatureCollection<MultiPolygon>))
      .catch((e: unknown) => setDataError(friendlyMessage(e, 'data')))
    // Only the simple map uses these; without them it is just a plainer map, so no error.
    fetchJson('data', DATA_URL + 'landmarks.geojson')
      .then((fc) => setLandmarks(fc as Landmarks))
      .catch(() => {})
  }, [])

  // Construction is fetched the first time it's switched on, then kept for the visit.
  const wantConstruction = settings.showConstruction
  const haveConstruction = construction !== null
  useEffect(() => {
    if (!wantConstruction || haveConstruction) return
    const controller = new AbortController()
    setConstructionNote('Loading construction…')
    loadConstruction(new Date().getFullYear(), controller.signal).then(({ features, failed }) => {
      if (controller.signal.aborted) return
      setConstruction(features)
      setConstructionNote(
        failed.length === 2
          ? "Couldn't load construction right now. Turn it off and on to try again."
          : failed.length === 1
            ? `Couldn't load ${failed[0]}'s construction right now; showing the other city.`
            : null,
      )
      if (failed.length === 2) setConstruction(null)
    })
    return () => controller.abort()
  }, [wantConstruction, haveConstruction])

  // A passing note: clear it after a few seconds.
  useEffect(() => {
    if (!constructionNote || constructionNote.startsWith('Loading')) return
    const t = setTimeout(() => setConstructionNote(null), 8000)
    return () => clearTimeout(t)
  }, [constructionNote])

  useEffect(() => {
    saveState(browserStorage(), { mode, dots, loop, start, end, settings, pace })
  }, [mode, dots, loop, start, end, settings, pace])

  useEffect(() => {
    saveFavorites(browserStorage(), favorites)
  }, [favorites])

  // Picking the second address shrinks the card back to one line.
  useEffect(() => {
    if (start && end) setEditingAddresses(false)
  }, [start, end])

  const places = useMemo(() => [start, end].filter((p): p is Place => p !== null), [start, end])
  // What the runner chose: their dots, or start and end (plus the way back).
  const baseWaypoints = useMemo(() => {
    if (mode === 'draw') return waypointsFor(dots, loop)
    return places.length === 2 ? waypointsFor(places.map((p) => p.coordinates), loop) : []
  }, [mode, dots, places, loop])
  const baseKey = useMemo(() => routeKey(baseWaypoints), [baseWaypoints])
  const activeVias = optimized?.key === baseKey ? optimized.vias : null
  // What gets routed: the runner's points plus any optimized detours.
  const waypoints = useMemo(
    () => (activeVias ? withVias(baseWaypoints, activeVias) : baseWaypoints),
    [baseWaypoints, activeVias],
  )

  // Editing the route cancels a search in progress.
  useEffect(() => {
    optimizeController.current?.abort()
  }, [baseKey])

  // One routing request per change to the waypoints; a newer change cancels the older request.
  useEffect(() => {
    setRouteError(null)
    if (waypoints.length < 2) {
      setRoute(null)
      setRouting(false)
      return
    }
    const cached = routeCache.current.get(routeKey(waypoints))
    if (cached) {
      setRoute(cached)
      setRouting(false)
      return
    }
    const controller = new AbortController()
    const timer = setTimeout(() => {
      setRouting(true)
      routeThrough(waypoints, controller.signal)
        .then(setRoute)
        .catch((e: unknown) => {
          if (isAbort(e)) return
          setRoute(null)
          setRouteError(friendlyMessage(e, 'routing'))
        })
        .finally(() => {
          if (!controller.signal.aborted) setRouting(false)
        })
    }, 250)
    return () => {
      clearTimeout(timer)
      controller.abort()
    }
  }, [waypoints, retries])

  // Don't show the other mode's route while this one loads.
  useEffect(() => setRoute(null), [mode])

  const result = useMemo(
    () =>
      route
        ? countSignals(route.line, signals, {
            bufferMeters: settings.bufferMeters,
            includeSpecial: settings.includeSpecial,
          })
        : null,
    [route, signals, settings],
  )

  const constructionHits = useMemo(
    () => (route && construction && settings.showConstruction ? constructionOnRoute(route.line, construction) : []),
    [route, construction, settings.showConstruction],
  )

  const warning = useMemo(() => {
    if (!route || !boundaries) return null
    const { outsideMeters } = distanceOutside(route.line, boundaries.features)
    if (outsideMeters < OUTSIDE_WARNING_METERS) return null
    return `About ${formatDistance(outsideMeters).mi} of this route is outside Cambridge and Somerville. Signals there aren't counted.`
  }, [route, boundaries])

  const specialInData = useMemo(
    () => new Set(signals.filter((s) => s.properties.type !== 'signal').map((s) => s.properties.id)).size,
    [signals],
  )

  async function startOptimize() {
    if (!route || !result) return
    optimizeController.current?.abort()
    const controller = new AbortController()
    optimizeController.current = controller
    const key = baseKey
    const base = baseWaypoints
    const before = { signals: result.totals.total, distanceMeters: route.distanceMeters }
    const original = route
    const countOptions = { bufferMeters: settings.bufferMeters, includeSpecial: settings.includeSpecial }
    setOptimizeNote(null)
    setOptimizeProgress([0, 1])
    try {
      const found = await optimizeRoute(
        base,
        {
          alternatives: routeAlternatives,
          route: routeThrough,
          count: (line) => countSignals(line, signals, countOptions).totals.total,
          onProgress: (done, total) => setOptimizeProgress([done, total]),
        },
        controller.signal,
      )
      if (!found || found.signals >= before.signals) {
        setOptimizeNote({ key, text: "Couldn't find a nearby route with fewer stoplights. This one is already the quietest." })
        return
      }
      const cache = routeCache.current
      if (cache.size > 20) cache.clear()
      cache.set(key, original)
      cache.set(routeKey(withVias(base, found.vias)), found.route)
      setOptimized({ key, vias: found.vias, before })
    } catch (e) {
      if (isAbort(e)) return
      const text =
        e instanceof TooManyLegsError
          ? `Optimizing works on routes with up to ${MAX_LEGS + 1} dots. Remove a few and try again.`
          : friendlyMessage(e, 'routing')
      setOptimizeNote({ key, text })
    } finally {
      if (optimizeController.current === controller) {
        optimizeController.current = null
        setOptimizeProgress(null)
      }
    }
  }

  const optimizeDisabledReason =
    routing || !result
      ? 'Make a route first'
      : result.totals.total === 0
        ? 'No stoplights to avoid'
        : baseWaypoints.length - 1 > MAX_LEGS
          ? `Works on routes with up to ${MAX_LEGS + 1} dots`
          : undefined

  const routeReady = route !== null && result !== null && !routing && waypoints.length >= 2
  const favoriteDraft = routeReady
    ? {
        mode,
        dots: mode === 'draw' ? dots : [],
        start: mode === 'addresses' ? start : null,
        end: mode === 'addresses' ? end : null,
        loop,
        vias: activeVias,
        before: activeVias && optimized ? optimized.before : null,
        distanceMeters: route.distanceMeters,
        signals: result.totals.total,
      }
    : null
  const suggestedFavoriteName = favoriteDraft ? suggestName(favoriteDraft) : null

  function saveFavorite(name: string) {
    if (!favoriteDraft) return
    setFavorites((list) => addFavorite(list, { ...favoriteDraft, name, id: newId(), savedAt: Date.now() }))
  }

  function loadFavorite(f: Favorite) {
    optimizeController.current?.abort()
    setMode(f.mode)
    setLoop(f.loop)
    if (f.mode === 'draw') setDots(f.dots)
    else {
      setStart(f.start)
      setEnd(f.end)
    }
    const points = f.mode === 'draw' ? f.dots : [f.start, f.end].flatMap((p) => (p ? [p.coordinates] : []))
    setOptimized(
      f.vias && f.before ? { key: routeKey(waypointsFor(points, f.loop)), vias: f.vias, before: f.before } : null,
    )
    setOptimizeNote(null)
    setSheetOpen(false)
  }

  const layout = useLayout()
  const desktop = layout === 'desktop'
  const drawing = mode === 'draw'
  const status =
    dataError ??
    routeError ??
    location.error ??
    (settings.showConstruction ? constructionNote : null) ??
    (optimizeProgress
      ? `Looking for quieter streets nearby… (${optimizeProgress[0]} of ${optimizeProgress[1]})`
      : routing
        ? 'Finding a walking route…'
        : optimizeNote?.key === baseKey
          ? optimizeNote.text
          : hint({
              mode,
              dotCount: dots.length,
              hasStart: start !== null,
              hasEnd: end !== null,
              bufferMeters: settings.bufferMeters,
              layout,
            }))

  // On a laptop, ⌘Z / Ctrl+Z removes the last dot (but not while typing in a field).
  useEffect(() => {
    if (!desktop || !drawing) return
    const onKey = (e: KeyboardEvent) => {
      if (e.key.toLowerCase() !== 'z' || !(e.metaKey || e.ctrlKey) || e.shiftKey) return
      const t = e.target as HTMLElement | null
      if (t && (t.tagName === 'INPUT' || t.tagName === 'TEXTAREA' || t.isContentEditable)) return
      e.preventDefault()
      setDots((d) => d.slice(0, -1))
    }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [desktop, drawing])

  const addressFields = (
    <>
      <AddressInput label="Start" placeholder="e.g. Central Square, Cambridge" value={start} onChange={setStart} />
      <AddressInput label="End" placeholder="e.g. Union Square, Somerville" value={end} onChange={setEnd} />
    </>
  )

  return (
    <div className={`app mode-${mode} layout-${layout}${settings.simpleMap ? ' map-simple' : ''}`}>
      <MapView
        dots={drawing ? dots : places.map((p) => p.coordinates)}
        dotLabels={drawing ? undefined : [start ? 'A' : 'B', 'B']}
        route={route}
        intersections={result?.intersections ?? []}
        boundaries={boundaries}
        onAdd={
          drawing
            ? (p) => {
                setDots((d) => [...d, p])
                setSheetOpen(false)
              }
            : undefined
        }
        onMove={drawing ? (i, p) => setDots((d) => d.map((q, j) => (j === i ? p : q))) : undefined}
        fitToRoute={!drawing}
        layout={layout}
        here={location.fix}
        centerOn={location.centerOn}
        simpleMap={settings.simpleMap}
        landmarks={landmarks}
        construction={settings.showConstruction ? construction : null}
      />
      {!drawing &&
        !desktop &&
        (start && end && !editingAddresses ? (
          <button
            className="address-card address-summary"
            onClick={() => setEditingAddresses(true)}
            aria-label={`Route from ${start.label} to ${end.label}. Tap to change.`}
          >
            <span className="address-ends">
              <span className="address-end">{start.label}</span>
              <span className="muted" aria-hidden="true">
                {loop ? '⇄' : '→'}
              </span>
              <span className="address-end">{end.label}</span>
            </span>
            <span className="address-edit">Edit</span>
          </button>
        ) : (
          <section className="address-card" aria-label="Route addresses">
            {addressFields}
            {start && end && (
              <button className="link-button address-done" onClick={() => setEditingAddresses(false)}>
                Done
              </button>
            )}
          </section>
        ))}
      <BottomSheet
        layout={layout}
        addressFields={!drawing && desktop ? addressFields : undefined}
        mode={mode}
        onModeChange={(m) => {
          setMode(m)
          // Give the map room: drawing needs it, and new address results show up there.
          setSheetOpen(false)
        }}
        intersections={result?.intersections ?? []}
        totals={result?.totals ?? null}
        distanceMeters={route?.distanceMeters ?? null}
        warning={warning}
        status={status}
        onRetry={routeError && !dataError ? () => setRetries((n) => n + 1) : undefined}
        loop={loop}
        onLoopChange={setLoop}
        onUndo={drawing ? () => setDots((d) => d.slice(0, -1)) : undefined}
        canUndo={dots.length > 0}
        onClear={() => {
          if (drawing) setDots([])
          else {
            setStart(null)
            setEnd(null)
          }
        }}
        canClear={drawing ? dots.length > 0 : places.length > 0}
        settings={settings}
        onSettingsChange={setSettings}
        specialInData={specialInData}
        pace={pace}
        onPaceChange={setPace}
        optimize={{
          onStart: activeVias ? undefined : startOptimize,
          disabledReason: optimizeDisabledReason,
          progress: optimizeProgress,
          onCancel: () => optimizeController.current?.abort(),
          applied:
            activeVias && optimized && result && route
              ? {
                  fewer: optimized.before.signals - result.totals.total,
                  extraMeters: route.distanceMeters - optimized.before.distanceMeters,
                }
              : null,
          onUndo: () => setOptimized(null),
        }}
        open={sheetOpen}
        onOpenChange={setSheetOpen}
        favorites={favorites}
        suggestedFavoriteName={suggestedFavoriteName}
        onSaveFavorite={saveFavorite}
        onLoadFavorite={loadFavorite}
        onDeleteFavorite={(id) => setFavorites((list) => list.filter((f) => f.id !== id))}
        onLocate={location.locate}
        locating={location.watching}
        constructionHits={constructionHits}
      />
    </div>
  )
}
