import { useCallback, useEffect, useRef, useState } from 'react'
import type { LonLat } from './routing'

/** Where the runner is, from the phone's GPS (or Wi-Fi on a laptop). */
export interface Fix {
  coordinates: LonLat
  accuracyMeters: number
}

/** A request to move the map to the runner; `id` changes on every tap of the button. */
export interface CenterRequest {
  coordinates: LonLat
  id: number
}

const ERROR_SHOWN_MS = 8000

/** Plain words for a GeolocationPositionError code (1 denied, 2 unavailable, 3 timeout). */
export function locationErrorMessage(code: number): string {
  if (code === 1) return 'Location is off for this site. Allow it in your browser settings to see where you are.'
  if (code === 3) return 'Finding your location took too long. Try again.'
  return "Couldn't find your location. Try again in a minute, or with Wi-Fi turned on."
}

/** Why location can't work here at all, or null if it can. */
export function locationUnavailableReason(env: { hasGeolocation: boolean; secure: boolean }): string | null {
  if (!env.hasGeolocation) return "This browser can't share your location."
  if (!env.secure) return 'Your location only works on the https:// version of the site.'
  return null
}

export function useGeolocation() {
  const [fix, setFix] = useState<Fix | null>(null)
  const [error, setError] = useState<string | null>(null)
  const [watching, setWatching] = useState(false)
  const [centerOn, setCenterOn] = useState<CenterRequest | null>(null)
  const watchId = useRef<number | null>(null)
  // Set when the button is tapped before the first fix arrives.
  const centerOnNextFix = useRef(false)
  const fixRef = useRef<Fix | null>(null)

  const recenter = useCallback((coordinates: LonLat) => {
    setCenterOn((c) => ({ coordinates, id: (c?.id ?? 0) + 1 }))
  }, [])

  const start = useCallback(() => {
    const reason = locationUnavailableReason({
      hasGeolocation: typeof navigator !== 'undefined' && 'geolocation' in navigator,
      secure: typeof window !== 'undefined' && window.isSecureContext,
    })
    if (reason) {
      setError(reason)
      return
    }
    if (watchId.current !== null) return
    watchId.current = navigator.geolocation.watchPosition(
      (p) => {
        const next: Fix = { coordinates: [p.coords.longitude, p.coords.latitude], accuracyMeters: p.coords.accuracy }
        fixRef.current = next
        setFix(next)
        setError(null)
        if (centerOnNextFix.current) {
          centerOnNextFix.current = false
          recenter(next.coordinates)
        }
      },
      (e) => {
        setError(locationErrorMessage(e.code))
        if (e.code === 1 && watchId.current !== null) {
          // Denied: stop, so a later tap (after allowing it) asks again.
          navigator.geolocation.clearWatch(watchId.current)
          watchId.current = null
          centerOnNextFix.current = false
          setWatching(false)
        }
      },
      { enableHighAccuracy: true, maximumAge: 10_000, timeout: 20_000 },
    )
    setWatching(true)
  }, [recenter])

  /** The button: show the dot and move the map to it. */
  const locate = useCallback(() => {
    setError(null)
    if (fixRef.current) recenter(fixRef.current.coordinates)
    else centerOnNextFix.current = true
    start()
  }, [recenter, start])

  // If the runner already allowed location, show the dot straight away (no prompt, no map jump).
  useEffect(() => {
    navigator.permissions
      ?.query({ name: 'geolocation' })
      .then((status) => {
        if (status.state === 'granted') start()
      })
      .catch(() => {})
  }, [start])

  useEffect(
    () => () => {
      if (watchId.current !== null) navigator.geolocation.clearWatch(watchId.current)
    },
    [],
  )

  // Errors are a passing note, not a permanent status.
  useEffect(() => {
    if (!error) return
    const t = setTimeout(() => setError(null), ERROR_SHOWN_MS)
    return () => clearTimeout(t)
  }, [error])

  return { fix, error, watching, centerOn, locate }
}
