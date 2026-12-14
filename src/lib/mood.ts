/** How the route's stoplight count feels, as a stoplight colour. */
export type Mood = 'green' | 'amber' | 'red'

const METERS_PER_MILE = 1609.344
/** At or above this many lights per mile, the route is a red one. */
export const RED_PER_MILE = 4

export function routeMood(total: number, distanceMeters: number): Mood {
  if (total === 0) return 'green'
  const miles = distanceMeters / METERS_PER_MILE
  // Very short routes: judge by the count, not a jumpy per-mile rate.
  if (miles < 0.5) return total <= 1 ? 'amber' : 'red'
  return total / miles >= RED_PER_MILE ? 'red' : 'amber'
}

export const MOOD_LINE: Record<Mood, string> = {
  green: 'Green lights all the way!',
  amber: 'A few lights. Not bad at all.',
  red: 'Lots of red lights. Try Optimize?',
}
