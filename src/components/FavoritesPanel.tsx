import { useEffect, useState } from 'react'
import type { Favorite } from '../lib/favorites'
import { formatDistance } from '../lib/format'

interface Props {
  favorites: Favorite[]
  /** The name to offer for the current route; null when there's no route to save. */
  suggestedName: string | null
  onSave: (name: string) => void
  onLoad: (favorite: Favorite) => void
  onDelete: (id: string) => void
}

function details(f: Favorite): string {
  const parts = [
    f.distanceMeters !== null && formatDistance(f.distanceMeters).mi,
    f.signals !== null && `${f.signals} ${f.signals === 1 ? 'stoplight' : 'stoplights'}`,
    f.vias && 'optimized',
  ]
  return parts.filter(Boolean).join(' · ')
}

export function FavoritesPanel({ favorites, suggestedName, onSave, onLoad, onDelete }: Props) {
  const [name, setName] = useState(suggestedName ?? '')
  const [justSaved, setJustSaved] = useState(false)

  // Offer a fresh name whenever the route changes.
  useEffect(() => {
    setName(suggestedName ?? '')
    setJustSaved(false)
  }, [suggestedName])

  return (
    <div className="favorites" id="favorites-panel">
      {suggestedName !== null &&
        (justSaved ? (
          <p className="favorites-saved" role="status">
            Saved to favorites.
          </p>
        ) : (
          <form
            className="favorite-save"
            onSubmit={(e) => {
              e.preventDefault()
              onSave(name)
              setJustSaved(true)
            }}
          >
            <input
              type="text"
              aria-label="Name for this run"
              value={name}
              maxLength={80}
              enterKeyHint="done"
              onChange={(e) => setName(e.target.value)}
            />
            <button type="submit">Save run</button>
          </form>
        ))}

      {favorites.length === 0 ? (
        <p className="muted favorites-empty">
          {suggestedName === null ? 'No favorite runs yet. Make a route, then save it here.' : 'No favorite runs yet.'}
        </p>
      ) : (
        <ul className="favorite-list" aria-label="Favorite runs">
          {favorites.map((f) => (
            <li key={f.id}>
              <button className="favorite-load" onClick={() => onLoad(f)}>
                <span className="favorite-name">{f.name}</span>
                <span className="muted">{details(f)}</span>
              </button>
              <button
                className="favorite-delete"
                aria-label={`Delete ${f.name}`}
                onClick={() => {
                  if (window.confirm(`Delete “${f.name}” from your favorites?`)) onDelete(f.id)
                }}
              >
                ×
              </button>
            </li>
          ))}
        </ul>
      )}
    </div>
  )
}
