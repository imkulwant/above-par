import { describe, expect, it } from 'vitest'
import {
  formatBytes,
  formatDayWithYear,
  formatPrice,
  formatWeekdayDay,
} from './format.ts'

describe('format', () => {
  it('spells out a date with its year', () => {
    expect(formatDayWithYear('2027-01-18')).toBe('18 Jan 2027')
  })
  it.each([
    [512, '512 B'],
    [1536, '1.5 KB'],
    [5 * 1024 * 1024, '5.0 MB'],
  ])('formats %i bytes as %s', (bytes, text) => {
    expect(formatBytes(bytes)).toBe(text)
  })
  it('names the weekday of a date, in any time zone', () => {
    expect(formatWeekdayDay('2026-12-24')).toBe('Thu 24 Dec')
    expect(formatWeekdayDay('2027-01-04')).toBe('Mon 4 Jan')
  })
  it.each([
    [1234.5, '1,234.50'],
    [1000, '1,000.00'],
    [0.05, '0.05'],
    [123456.789, '123,456.79'],
  ])('shows the price %d as %s', (price, text) => {
    expect(formatPrice(price)).toBe(text)
  })
})
