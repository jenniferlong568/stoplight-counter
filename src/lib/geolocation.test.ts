import { describe, expect, test } from 'vitest'
import { locationErrorMessage, locationUnavailableReason } from './geolocation'

describe('location messages', () => {
  test('explains each browser error in plain words', () => {
    expect(locationErrorMessage(1)).toContain('browser settings')
    expect(locationErrorMessage(2)).toContain("Couldn't find your location")
    expect(locationErrorMessage(3)).toContain('too long')
  })

  test('says why location cannot work at all', () => {
    expect(locationUnavailableReason({ hasGeolocation: true, secure: true })).toBeNull()
    expect(locationUnavailableReason({ hasGeolocation: false, secure: true })).toContain("can't share")
    expect(locationUnavailableReason({ hasGeolocation: true, secure: false })).toContain('https://')
  })
})
