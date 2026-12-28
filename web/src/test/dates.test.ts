import { describe, expect, it } from 'vitest'
import { addDays, duration, endTime, longDay, money, openDay, shopClock, shopDate } from '../lib/dates'

describe('shop dates and times', () => {
  it('shows the shop day whatever time zone the visitor is in', () => {
    expect(longDay('2026-12-28')).toBe('Monday 28 December')
    expect(addDays('2026-12-31', 1)).toBe('2027-01-01')
    expect(addDays('2027-03-27', 2)).toBe('2027-03-29') // across the clock change
  })

  it('skips closed days', () => {
    expect(openDay('2027-01-03', [0])).toBe('2027-01-04')
    expect(openDay('2027-01-04', [0])).toBe('2027-01-04')
  })

  it('shows a moment on the shop clock', () => {
    expect(shopClock('2027-07-01T11:30:00Z', 'Europe/London')).toBe('12:30')
    expect(shopDate('2027-07-01T23:30:00Z', 'Europe/London')).toBe('2027-07-02')
  })

  it('writes times, lengths and prices the short way', () => {
    expect(endTime('11:30', 90)).toBe('13:00')
    expect([30, 60, 90].map(duration)).toEqual(['30 min', '1 h', '1 h 30 min'])
    expect([42, 42.5].map(money)).toEqual(['£42', '£42.50'])
  })
})
