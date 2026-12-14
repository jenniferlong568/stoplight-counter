import { useState, type ReactNode } from 'react'
import type { CountTotals, Intersection } from '../lib/countSignals'
import { formatDistance, pinLabels } from '../lib/format'
import type { Layout } from '../lib/layout'
import { BUFFER_MAX, BUFFER_MIN, type Mode, type Settings } from '../lib/storage'
import { formatDuration, LIGHT_WAIT_SECONDS, runSeconds, type Pace } from '../lib/pace'
import { PaceInput } from './PaceInput'
import { MOOD_LINE, routeMood, type Mood } from '../lib/mood'
import type { ConstructionHit } from '../lib/constructionOnRoute'
import { FavoritesPanel } from './FavoritesPanel'
import type { Favorite } from '../lib/favorites'

export interface OptimizeUi {
  /** Starts the search; omit when there's no route to optimize. */
  onStart?: () => void
  /** Why the button is off, e.g. no stoplights to avoid. */
  disabledReason?: string
  /** [done, total] requests while searching. */
  progress: [number, number] | null
  onCancel: () => void
  /** Set once an optimized route is showing. */
  applied: { fewer: number; extraMeters: number } | null
  onUndo: () => void
}

interface Props {
  /** 'desktop' turns the sheet into a fixed sidebar that can't be collapsed. */
  layout: Layout
  /** Start/End inputs, shown inside the panel on a laptop (on a phone they float at the top). */
  addressFields?: ReactNode
  mode: Mode
  onModeChange: (mode: Mode) => void
  intersections: Intersection[]
  totals: CountTotals | null
  distanceMeters: number | null
  /** Shown above the status when part of the route is outside both cities. */
  warning: string | null
  /** What to show under the breakdown: an error, progress, or a hint. */
  status: string
  /** Shows a "Try again" button next to the status. */
  onRetry?: () => void
  loop: boolean
  onLoopChange: (loop: boolean) => void
  /** Omit to hide the Undo button. */
  onUndo?: () => void
  canUndo: boolean
  onClear: () => void
  canClear: boolean
  settings: Settings
  onSettingsChange: (settings: Settings) => void
  /** Flashing beacons + school-zone signals in the whole dataset. */
  specialInData: number
  pace: Pace | null
  onPaceChange: (pace: Pace | null) => void
  optimize: OptimizeUi
  /** Phone only: whether the sheet is expanded. The sidebar is always open. */
  open: boolean
  onOpenChange: (open: boolean) => void
  favorites: Favorite[]
  /** Name to offer for the current route; null when there's nothing to save. */
  suggestedFavoriteName: string | null
  onSaveFavorite: (name: string) => void
  onLoadFavorite: (favorite: Favorite) => void
  onDeleteFavorite: (id: string) => void
  /** Show the runner's location and move the map there. */
  onLocate: () => void
  /** True while the location dot is showing. */
  locating: boolean
  /** Construction the route runs along (empty when none, or when construction is off). */
  constructionHits: ConstructionHit[]
}

/** A small traffic light with the lamp for this route lit. */
function MoodLight({ mood }: { mood: Mood | null }) {
  const lamps: [Mood, number, string][] = [
    ['red', 8, '#dc2626'],
    ['amber', 18, '#f59e0b'],
    ['green', 28, '#16a34a'],
  ]
  return (
    <svg className="mood-light" viewBox="0 0 20 36" width="20" height="36" aria-hidden="true">
      <rect x="1" y="1" width="18" height="34" rx="6" fill="#1e293b" />
      {lamps.map(([m, cy, color]) => (
        <circle key={m} className={m === mood ? 'lamp on' : 'lamp'} cx="10" cy={cy} r="4.2" fill={m === mood ? color : '#475569'} />
      ))}
    </svg>
  )
}

function plural(n: number, word: string) {
  return `${n} ${word}${n === 1 ? '' : 's'}`
}

export function BottomSheet({
  layout,
  addressFields,
  mode,
  onModeChange,
  intersections,
  totals,
  distanceMeters,
  warning,
  status,
  onRetry,
  loop,
  onLoopChange,
  onUndo,
  canUndo,
  onClear,
  canClear,
  settings,
  onSettingsChange,
  specialInData,
  pace,
  onPaceChange,
  optimize,
  open: openProp,
  onOpenChange,
  favorites,
  suggestedFavoriteName,
  onSaveFavorite,
  onLoadFavorite,
  onDeleteFavorite,
  onLocate,
  locating,
  constructionHits,
}: Props) {
  const desktop = layout === 'desktop'
  // The sidebar always stays open; a collapsed phone sheet re-opens if you widen the window.
  const open = desktop || openProp
  const [showList, setShowList] = useState(desktop)
  const [panel, setPanel] = useState<'settings' | 'favorites' | null>(null)
  const togglePanel = (which: 'settings' | 'favorites') => {
    const showing = open && panel === which
    setPanel(showing ? null : which)
    if (!showing) onOpenChange(true)
  }
  const distance = distanceMeters === null ? null : formatDistance(distanceMeters)
  const special =
    totals && !settings.includeSpecial
      ? [
          totals.flashingBeacons > 0 && plural(totals.flashingBeacons, 'flashing beacon'),
          totals.schoolZones > 0 && plural(totals.schoolZones, 'school zone signal'),
        ].filter(Boolean)
      : []
  const labels = pinLabels(intersections)
  const runTime = pace && distanceMeters !== null ? runSeconds(distanceMeters, pace) : null
  const lights = totals?.total ?? 0
  const mood = totals && distanceMeters !== null ? routeMood(totals.total, distanceMeters) : null

  return (
    <section
      className={`sheet ${desktop ? 'sidebar' : ''} ${open ? 'open' : 'closed'}`}
      aria-label="Route summary and controls"
    >
      {desktop ? (
        <h1 className="sidebar-title">
          <svg viewBox="0 0 32 32" width="20" height="20" aria-hidden="true">
            <rect x="9" y="1" width="14" height="30" rx="4" fill="#111" />
            <circle cx="16" cy="8" r="4" fill="#dc2626" />
            <circle cx="16" cy="16" r="4" fill="#f59e0b" />
            <circle cx="16" cy="24" r="4" fill="#16a34a" />
          </svg>
          Stop Running
        </h1>
      ) : (
        <button
          className="sheet-handle"
          onClick={() => onOpenChange(!open)}
          aria-expanded={open}
          aria-label={open ? 'Collapse panel' : 'Expand panel'}
        />
      )}

      <div className="sheet-top">
        <div className="mode-toggle" role="group" aria-label="How to enter a route">
          {(['addresses', 'draw'] as const).map((m) => (
            <button key={m} aria-pressed={mode === m} onClick={() => onModeChange(m)}>
              {m === 'addresses' ? 'Addresses' : 'Draw'}
            </button>
          ))}
        </div>
        <button
          className={`settings-button ${locating ? 'locating' : ''}`}
          aria-label="Show my location"
          title="Show my location"
          onClick={onLocate}
        >
          <svg viewBox="0 0 24 24" width="22" height="22" aria-hidden="true">
            <path fill="currentColor" d="M21 3 3 10.5v1l7 2.5 2.5 7h1Z" />
          </svg>
        </button>
        <button
          className="settings-button"
          aria-label="Favorite runs"
          aria-expanded={open && panel === 'favorites'}
          aria-controls="favorites-panel"
          onClick={() => togglePanel('favorites')}
        >
          <svg viewBox="0 0 24 24" width="22" height="22" aria-hidden="true">
            <path
              fill="currentColor"
              d="m12 2.8 2.8 5.9 6.4.8-4.7 4.4 1.2 6.4L12 17.2l-5.7 3.1 1.2-6.4-4.7-4.4 6.4-.8Z"
            />
          </svg>
        </button>
        <button
          className="settings-button"
          aria-label="Settings"
          aria-expanded={open && panel === 'settings'}
          aria-controls="settings-panel"
          onClick={() => togglePanel('settings')}
        >
          <svg viewBox="0 0 24 24" width="22" height="22" aria-hidden="true">
            <path
              fill="currentColor"
              d="M19.4 13a7.6 7.6 0 0 0 0-2l2.1-1.6-2-3.5-2.5 1a7.4 7.4 0 0 0-1.7-1L15 3.3h-4l-.4 2.6a7.4 7.4 0 0 0-1.7 1l-2.5-1-2 3.5L6.6 11a7.6 7.6 0 0 0 0 2l-2.1 1.6 2 3.5 2.5-1a7.4 7.4 0 0 0 1.7 1l.4 2.6h4l.4-2.6a7.4 7.4 0 0 0 1.7-1l2.5 1 2-3.5ZM13 15.5a3.5 3.5 0 1 1 0-7 3.5 3.5 0 0 1 0 7Z"
              transform="translate(-1 0)"
            />
          </svg>
        </button>
      </div>

      {open && panel === 'favorites' && (
        <FavoritesPanel
          favorites={favorites}
          suggestedName={suggestedFavoriteName}
          onSave={onSaveFavorite}
          onLoad={(f) => {
            setPanel(null)
            onLoadFavorite(f)
          }}
          onDelete={onDeleteFavorite}
        />
      )}

      {open && panel === 'settings' && (
        <div className="settings" id="settings-panel">
          <label className="setting">
            <span>
              Count signals within <strong>{settings.bufferMeters} m</strong> of the route
            </span>
            <input
              type="range"
              min={BUFFER_MIN}
              max={BUFFER_MAX}
              step={5}
              value={settings.bufferMeters}
              onChange={(e) => onSettingsChange({ ...settings, bufferMeters: Number(e.target.value) })}
            />
          </label>
          <label className="toggle setting">
            <input
              type="checkbox"
              checked={settings.includeSpecial}
              onChange={(e) => onSettingsChange({ ...settings, includeSpecial: e.target.checked })}
            />
            <span>
              Include flashing beacons and school-zone signals
              <span className="muted"> ({specialInData} in the data)</span>
            </span>
          </label>
          <label className="toggle setting">
            <input
              type="checkbox"
              checked={settings.simpleMap}
              onChange={(e) => onSettingsChange({ ...settings, simpleMap: e.target.checked })}
            />
            <span>
              Simple map
              <span className="muted"> (only major landmarks)</span>
            </span>
          </label>
          <label className="toggle setting">
            <input
              type="checkbox"
              checked={settings.showConstruction}
              onChange={(e) => onSettingsChange({ ...settings, showConstruction: e.target.checked })}
            />
            <span>
              Show construction <span className="construction-swatch" aria-hidden="true" />
              <span className="muted"> (this year's street work in both cities; tap a line for details)</span>
            </span>
          </label>
        </div>
      )}

      {addressFields && (
        <section className="address-fields" aria-label="Route addresses">
          {addressFields}
        </section>
      )}

      <div className="summary">
        <div className={`total ${mood ? `mood-${mood}` : ''}`}>
          <MoodLight mood={mood} />
          {/* key: a new count remounts the number, which replays its little bounce */}
          <span key={totals ? totals.total : 'none'} className="total-number">
            {totals ? totals.total : '–'}
          </span>
          <span className="total-label">{totals?.total === 1 ? 'stoplight' : 'stoplights'}</span>
        </div>
        {distance && (
          <div className="distance">
            <div>{distance.mi}</div>
            <div className="muted">{distance.km}</div>
            {runTime !== null && !open && <div className="run-time">≈ {formatDuration(runTime)}</div>}
          </div>
        )}
      </div>

      {!open && constructionHits.length > 0 && (
        <p className="construction-compact">🚧 Runs along {plural(constructionHits.length, 'construction zone')}</p>
      )}

      {!open && (
        <p className="status status-compact" role="status">
          {status}
        </p>
      )}

      {open && (
        <>
          {mood && <p className={`mood-line mood-${mood}`}>{MOOD_LINE[mood]}</p>}
          {totals && (
            <p className="breakdown">
              Cambridge {totals.byCity.Cambridge} · Somerville {totals.byCity.Somerville}
              {special.length > 0 && <span className="muted"> · plus {special.join(', ')} not counted</span>}
            </p>
          )}

          <div className="pace-row">
            <PaceInput pace={pace} onChange={onPaceChange} />
            <p className="pace-result" aria-live="polite">
              {runTime === null ? (
                <span className="muted">{pace ? 'Add a route to see your time.' : 'Enter your pace to see your time.'}</span>
              ) : (
                <>
                  About <strong>{formatDuration(runTime)}</strong>
                  {lights > 0 && (
                    <span className="muted"> · up to +{formatDuration(lights * LIGHT_WAIT_SECONDS)} if every light is red</span>
                  )}
                </>
              )}
            </p>
          </div>

          {optimize.applied ? (
            <div className="optimize-applied" role="status">
              <span>
                <strong>Dodged {plural(optimize.applied.fewer, 'stoplight')}!</strong>
                <span className="muted">
                  {' '}
                  · {optimize.applied.extraMeters >= 0 ? '+' : '−'}
                  {formatDistance(Math.abs(optimize.applied.extraMeters)).mi}
                </span>
              </span>
              <button className="link-button" onClick={optimize.onUndo}>
                Use original
              </button>
            </div>
          ) : optimize.progress ? (
            <div className="optimize-progress">
              <progress
                max={Math.max(1, optimize.progress[1])}
                value={optimize.progress[0]}
                aria-label="Looking for quieter streets"
              />
              <button className="link-button" onClick={optimize.onCancel}>
                Cancel
              </button>
            </div>
          ) : (
            <button
              className="optimize-button"
              onClick={optimize.onStart}
              disabled={!optimize.onStart || !!optimize.disabledReason}
              title={optimize.disabledReason}
            >
              Optimize to avoid stoplights
            </button>
          )}
          {constructionHits.length > 0 && (
            <div className="construction-alert" role="status">
              <strong>🚧 Your route runs along {plural(constructionHits.length, 'construction zone')}</strong>
              <ul>
                {constructionHits.slice(0, 4).map((h) => (
                  <li key={`${h.city}|${h.name}|${h.where}`}>
                    {h.where || h.name}
                    <span className="muted">
                      {' '}
                      · {h.where ? `${h.name} · ` : ''}
                      {formatDistance(h.meters).mi}
                    </span>
                  </li>
                ))}
              </ul>
              {constructionHits.length > 4 && <span className="muted">and {constructionHits.length - 4} more</span>}
            </div>
          )}
          {warning && (
            <p className="warning" role="alert">
              {warning}
            </p>
          )}
          <div className="status-row">
            <p className="status" role="status">
              {status}
            </p>
            {onRetry && (
              <button className="link-button" onClick={onRetry}>
                Try again
              </button>
            )}
          </div>

          <div className="controls">
            {onUndo && (
              <button onClick={onUndo} disabled={!canUndo}>
                Undo
              </button>
            )}
            <button onClick={onClear} disabled={!canClear}>
              Clear
            </button>
            <label className="toggle">
              <input type="checkbox" checked={loop} onChange={(e) => onLoopChange(e.target.checked)} />
              <span>{mode === 'addresses' ? 'Out and back' : 'Loop back to start'}</span>
            </label>
          </div>

          {intersections.length > 0 && (
            <div className="disclosure">
              <button aria-expanded={showList} onClick={() => setShowList(!showList)}>
                Signals on this route ({intersections.length})
              </button>
              {showList && (
                <ol className="signal-list">
                  {intersections.map((x, i) => (
                    <li key={x.signalIds.join(',')} className={x.counted ? '' : 'not-counted'}>
                      <span className={`badge ${x.type === 'signal' ? '' : 'special'}`}>{labels[i]}</span>
                      <span className="signal-text">
                        <span className="signal-name">{x.location}</span>
                        <span className="muted">
                          {x.city} · {formatDistance(x.distanceAlongRoute).mi}
                          {!x.counted && ` · ${x.type === 'school_zone' ? 'school zone' : 'beacon'}, not counted`}
                        </span>
                      </span>
                      {x.passes > 1 && (
                        <span className="passes" aria-label={`passed ${x.passes} times`}>
                          ×{x.passes}
                        </span>
                      )}
                    </li>
                  ))}
                </ol>
              )}
            </div>
          )}

          <p className="data-note">
            Data: Cambridge{' '}
            <a href="https://github.com/cambridgegis/cambridgegis_data" target="_blank" rel="noreferrer">
              city GIS
            </a>{' '}
            (official, 2020) · Somerville{' '}
            <a href="https://www.openstreetmap.org/copyright" target="_blank" rel="noreferrer">
              OpenStreetMap
            </a>
          </p>
        </>
      )}
    </section>
  )
}
