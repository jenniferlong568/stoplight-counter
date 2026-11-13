import type { Layout } from './layout'
import type { Mode } from './storage'

interface HintInput {
  mode: Mode
  dotCount: number
  hasStart: boolean
  hasEnd: boolean
  bufferMeters: number
  layout: Layout
}

/** The one-line instruction under the count, worded for a mouse or a finger. */
export function hint({ mode, dotCount, hasStart, hasEnd, bufferMeters, layout }: HintInput): string {
  if (mode === 'addresses') {
    if (!hasStart && !hasEnd) return 'Enter a start and an end address.'
    if (!hasStart) return 'Choose a start address.'
    if (!hasEnd) return 'Choose an end address.'
    return `Signals within ${bufferMeters} m of the route are counted.`
  }
  const tap = layout === 'desktop' ? 'Click' : 'Tap'
  if (dotCount === 0) return `${tap} the map to add your start.`
  if (dotCount === 1) return `${tap} again to add the next dot.`
  return layout === 'desktop'
    ? 'Drag a dot to move it, click to add another, or press ⌘Z / Ctrl+Z to undo.'
    : 'Drag a dot to move it, or tap to add another.'
}
