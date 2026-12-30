import { describe, expect, it } from 'vitest'
import {
  formatBytes,
  formatCrore,
  formatDay,
  formatDayWithYear,
  formatMoney,
  formatMonth,
  formatNumber,
  formatPercent,
  formatPercentage,
  formatR,
  formatRatio,
  formatSignedMoney,
} from './format.ts'

describe('format', () => {
  it('spells out a month of the record', () => {
    expect(formatMonth('2027-01')).toBe('January 2027')
    expect(formatMonth('2026-12')).toBe('December 2026')
  })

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
    expect(formatDay('2026-12-24')).toBe('Thu 24 Dec')
    expect(formatDay('2027-01-04')).toBe('Mon 4 Jan')
    expect(formatDay('2027-01-12')).toBe('Tue 12 Jan')
  })
  it('shows money in rupees and kronor', () => {
    expect(formatMoney(62000, 'INR')).toBe('₹62,000')
    expect(formatMoney(5400, 'SEK')).toBe('5,400 kr')
    expect(formatMoney(1012.5, 'INR', 2)).toBe('₹1,012.50')
    expect(formatMoney(-3249.69, 'INR')).toBe('−₹3,250')
    expect(formatMoney(-456.2, 'SEK')).toBe('−456 kr')
    expect(formatMoney(-0.2, 'INR')).toBe('₹0')
  })
  it('shows a plain number, such as an index, with the same signs', () => {
    expect(formatNumber(23456.7, 2)).toBe('23,456.70')
    expect(formatNumber(23456.7)).toBe('23,457')
    expect(formatNumber(-1.5, 2)).toBe('−1.50')
    expect(formatNumber(-0.001, 2)).toBe('0.00')
  })
  it('shows a chance and a result in R', () => {
    expect(formatPercent(0.4738)).toBe('47%')
    expect(formatR(0.0758)).toBe('+0.08R')
    expect(formatR(-0.0504)).toBe('−0.05R')
    expect(formatR(0.001)).toBe('0.00R')
  })
})

describe('formatSignedMoney', () => {
  it('has a plus above 0, a minus below, and none for 0', () => {
    expect(formatSignedMoney(4811.5)).toBe('+₹4,812')
    expect(formatSignedMoney(-4996)).toBe('−₹4,996')
    expect(formatSignedMoney(0.4)).toBe('₹0')
  })
})

describe('company figures', () => {
  it.each([
    [873_050_000_000, '₹87,305 crore'],
    [2_661_937_005_000, '₹266,194 crore'],
    [-100_820_000_000, '−₹10,082 crore'],
    [45_000_000, '₹4.50 crore'],
    [0, '₹0 crore'],
  ])('rupees in crore: %d is %s', (rupees, text) => {
    expect(formatCrore(rupees)).toBe(text)
  })
  it.each([
    [0.0865, '8.7%'],
    [0.5202, '52.0%'],
    [-0.0344, '−3.4%'],
    [-0.0004, '0.0%'],
  ])('a share or a change: %d is %s', (value, text) => {
    expect(formatPercentage(value)).toBe(text)
  })
  it.each([
    [2.1856, '2.19'],
    [12.6181, '12.62'],
    [-0.2263, '−0.23'],
    [0, '0.00'],
  ])('a ratio: %d is %s', (value, text) => {
    expect(formatRatio(value)).toBe(text)
  })
})
