import { describe, expect, it } from 'vitest'
import { hint } from './hint'
import { layoutFor } from './layout'

const base = { mode: 'draw' as const, dotCount: 0, hasStart: false, hasEnd: false, bufferMeters: 20 }

describe('layoutFor', () => {
  it('maps the media query result to a layout', () => {
    expect(layoutFor(true)).toBe('desktop')
    expect(layoutFor(false)).toBe('mobile')
  })
})

describe('hint', () => {
  it('says tap on a phone and click on a laptop', () => {
    expect(hint({ ...base, layout: 'mobile' })).toBe('Tap the map to add your start.')
    expect(hint({ ...base, layout: 'desktop' })).toBe('Click the map to add your start.')
    expect(hint({ ...base, dotCount: 1, layout: 'desktop' })).toBe('Click again to add the next dot.')
  })

  it('mentions the undo shortcut only on a laptop', () => {
    expect(hint({ ...base, dotCount: 3, layout: 'desktop' })).toContain('Ctrl+Z')
    expect(hint({ ...base, dotCount: 3, layout: 'mobile' })).not.toContain('Ctrl+Z')
  })

  it('words address mode the same on both', () => {
    const a = { ...base, mode: 'addresses' as const, hasStart: true, hasEnd: true }
    expect(hint({ ...a, layout: 'mobile' })).toBe(hint({ ...a, layout: 'desktop' }))
    expect(hint({ ...a, hasEnd: false, layout: 'desktop' })).toBe('Choose an end address.')
  })
})
