import { describe, expect, test } from 'vitest'
import { routeMood } from './mood'

const MILE = 1609.344

describe('routeMood', () => {
  test('no lights is green, however long the route', () => {
    expect(routeMood(0, 5 * MILE)).toBe('green')
    expect(routeMood(0, 100)).toBe('green')
  })

  test('judges by lights per mile', () => {
    expect(routeMood(3, 2 * MILE)).toBe('amber') // 1.5 / mi
    expect(routeMood(8, 2 * MILE)).toBe('red') // 4 / mi
    expect(routeMood(8, 1.13 * MILE)).toBe('red') // Central → Union
  })

  test('short routes go by the count', () => {
    expect(routeMood(1, 0.2 * MILE)).toBe('amber')
    expect(routeMood(2, 0.2 * MILE)).toBe('red')
  })
})
