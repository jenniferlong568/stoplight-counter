import { describe, expect, test } from 'vitest'
import { convertPace, formatDuration, isValidPace, paceFromParts, paceParts, runSeconds } from './pace'

describe('paceFromParts', () => {
  test('reads minutes and seconds', () => {
    expect(paceFromParts('9', '30')).toBe(570)
    expect(paceFromParts(' 10 ', '05')).toBe(605)
  })

  test('an empty seconds box means :00', () => {
    expect(paceFromParts('8', '')).toBe(480)
  })

  test('rejects nonsense and out-of-range paces', () => {
    expect(paceFromParts('', '30')).toBeNull()
    expect(paceFromParts('9', '60')).toBeNull()
    expect(paceFromParts('9.5', '')).toBeNull()
    expect(paceFromParts('a', '1')).toBeNull()
    expect(paceFromParts('1', '59')).toBeNull() // faster than 2:00
    expect(paceFromParts('31', '')).toBeNull() // slower than 30:00
  })
})

describe('paceParts', () => {
  test('pads the seconds', () => {
    expect(paceParts(570)).toEqual(['9', '30'])
    expect(paceParts(605)).toEqual(['10', '05'])
  })
})

describe('convertPace', () => {
  test('converts between per-mile and per-km', () => {
    // 8:00/mi is about 4:58/km.
    expect(convertPace({ secondsPerUnit: 480, unit: 'mi' }, 'km')).toEqual({ secondsPerUnit: 298, unit: 'km' })
    expect(convertPace({ secondsPerUnit: 300, unit: 'km' }, 'mi')).toEqual({ secondsPerUnit: 483, unit: 'mi' })
  })

  test('same unit is unchanged', () => {
    const p = { secondsPerUnit: 500, unit: 'km' as const }
    expect(convertPace(p, 'km')).toBe(p)
  })
})

describe('runSeconds', () => {
  test('distance times pace', () => {
    expect(runSeconds(1609.344 * 3, { secondsPerUnit: 600, unit: 'mi' })).toBeCloseTo(1800)
    expect(runSeconds(5000, { secondsPerUnit: 300, unit: 'km' })).toBeCloseTo(1500)
  })
})

describe('formatDuration', () => {
  test('m:ss under an hour, h:mm:ss after', () => {
    expect(formatDuration(0)).toBe('0:00')
    expect(formatDuration(1394.4)).toBe('23:14')
    expect(formatDuration(4000)).toBe('1:06:40')
  })
})

describe('isValidPace', () => {
  test('accepts a sensible saved pace and rejects the rest', () => {
    expect(isValidPace({ secondsPerUnit: 570, unit: 'mi' })).toBe(true)
    expect(isValidPace({ secondsPerUnit: 570, unit: 'furlong' })).toBe(false)
    expect(isValidPace({ secondsPerUnit: 5, unit: 'km' })).toBe(false)
    expect(isValidPace(null)).toBe(false)
  })
})
