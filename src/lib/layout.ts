import { useSyncExternalStore } from 'react'

export type Layout = 'desktop' | 'mobile'

/**
 * Laptops and desktops get a sidebar; phones (portrait or landscape) keep the bottom sheet.
 * The height check keeps a phone turned sideways (e.g. 932×430) on the mobile layout.
 */
export const DESKTOP_QUERY = '(min-width: 900px) and (min-height: 560px)'

export function layoutFor(matchesDesktop: boolean): Layout {
  return matchesDesktop ? 'desktop' : 'mobile'
}

function subscribe(onChange: () => void) {
  const mql = window.matchMedia(DESKTOP_QUERY)
  mql.addEventListener('change', onChange)
  return () => mql.removeEventListener('change', onChange)
}

/** The current layout, updating live when the window is resized or the phone rotates. */
export function useLayout(): Layout {
  return useSyncExternalStore(
    subscribe,
    () => layoutFor(window.matchMedia(DESKTOP_QUERY).matches),
    () => 'mobile',
  )
}
