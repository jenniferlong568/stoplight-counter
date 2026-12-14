import { describe, expect, test } from 'vitest'
import { addFavorite, loadFavorites, MAX_FAVORITES, saveFavorites, suggestName, type Favorite } from './favorites'

function memory() {
  const data = new Map<string, string>()
  return { getItem: (k: string) => data.get(k) ?? null, setItem: (k: string, v: string) => void data.set(k, v) }
}

const central = { label: 'Central Square', detail: 'Cambridge', coordinates: [-71.1037, 42.3655] as [number, number] }
const union = { label: 'Union Square', detail: 'Somerville', coordinates: [-71.0952, 42.3794] as [number, number] }

const drawn: Favorite = {
  id: 'a',
  name: 'River loop',
  mode: 'draw',
  dots: [
    [-71.1, 42.37],
    [-71.09, 42.38],
  ],
  start: null,
  end: null,
  loop: true,
  vias: null,
  before: null,
  distanceMeters: 4800,
  signals: 6,
  savedAt: 1,
}
const addressed: Favorite = {
  ...drawn,
  id: 'b',
  name: 'To Union',
  mode: 'addresses',
  dots: [],
  start: central,
  end: union,
  loop: false,
  vias: [[-71.098, 42.372]],
  before: { signals: 5, distanceMeters: 2000 },
}

describe('favorites storage', () => {
  test('saves and loads draw and address favorites, optimized detours included', () => {
    const storage = memory()
    saveFavorites(storage, [addressed, drawn])
    expect(loadFavorites(storage)).toEqual([addressed, drawn])
  })

  test('nothing saved, bad JSON, or no storage gives an empty list', () => {
    expect(loadFavorites(memory())).toEqual([])
    expect(loadFavorites({ getItem: () => '{oops' })).toEqual([])
    expect(loadFavorites({ getItem: () => '{"a":1}' })).toEqual([])
    expect(loadFavorites(undefined)).toEqual([])
  })

  test('drops favorites that cannot be loaded as a route', () => {
    const raw = [
      drawn,
      { ...drawn, id: 'one-dot', dots: [[-71.1, 42.37]] },
      { ...addressed, id: 'no-end', end: null },
      { ...drawn, id: 'bad-mode', mode: 'bike' },
      { ...drawn, id: 7 },
      null,
    ]
    expect(loadFavorites({ getItem: () => JSON.stringify(raw) }).map((f) => f.id)).toEqual(['a'])
  })

  test('ignores detours without the before numbers, and bad measurements', () => {
    const raw = [{ ...addressed, before: null, distanceMeters: 'far', signals: -1 }]
    const [f] = loadFavorites({ getItem: () => JSON.stringify(raw) })
    expect(f.vias).toBeNull()
    expect(f.before).toBeNull()
    expect(f.distanceMeters).toBeNull()
    expect(f.signals).toBeNull()
  })

  test('saving to full or broken storage does not throw', () => {
    expect(() =>
      saveFavorites(
        {
          setItem: () => {
            throw new Error('QuotaExceeded')
          },
        },
        [drawn],
      ),
    ).not.toThrow()
  })
})

describe('addFavorite', () => {
  test('puts the newest first and replaces one with the same id', () => {
    const list = addFavorite(addFavorite([], drawn), addressed)
    expect(list.map((f) => f.id)).toEqual(['b', 'a'])
    expect(addFavorite(list, { ...drawn, name: 'Renamed' }).map((f) => f.name)).toEqual(['Renamed', 'To Union'])
  })

  test('tidies the name and keeps at most the limit', () => {
    expect(addFavorite([], { ...drawn, name: '   ' })[0].name).toBe('Saved run')
    let list: Favorite[] = []
    for (let i = 0; i < MAX_FAVORITES + 5; i++) list = addFavorite(list, { ...drawn, id: String(i) })
    expect(list).toHaveLength(MAX_FAVORITES)
    expect(list[0].id).toBe(String(MAX_FAVORITES + 4))
  })
})

describe('suggestName', () => {
  test('names an address route by its ends', () => {
    expect(suggestName(addressed)).toBe('Central Square → Union Square')
    expect(suggestName({ ...addressed, loop: true })).toBe('Central Square → Union Square and back')
  })

  test('names a drawn route by its shape and length', () => {
    expect(suggestName(drawn)).toBe('Loop, 2.98 mi')
    expect(suggestName({ ...drawn, loop: false, distanceMeters: null })).toBe('Run')
  })
})
