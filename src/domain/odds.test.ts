import { expect, test } from 'vitest'
import { chanceOf, compareChances, shareAbove } from './odds.ts'

const timeQ = [
  -0.95, -0.62, -0.41, -0.22, -0.05, 0.1, 0.28, 0.47, 0.7, 0.98, 1.45,
]
const odds = {
  target: 0.33,
  stop: 0.4,
  time: 0.27,
  avgR: 0.127,
  se: 0.011,
  timeQ,
}
const par = {
  target: 0.32,
  stop: 0.42,
  time: 0.26,
  avgR: 0.086,
  se: 0.004,
  timeQ: timeQ.map((q) => q - 0.02),
}

test('interpolates between the points', () => {
  expect(shareAbove(timeQ, 0.051172)).toBeCloseTo(0.532552, 6)
  expect(shareAbove(timeQ, -1)).toBe(1)
  expect(shareAbove(timeQ, 1.45)).toBe(0)
})

test('chance, range, par and average after costs', () => {
  const c = chanceOf(odds, par, 0.051172)
  expect(c.profit).toBeCloseTo(0.473789, 6)
  expect(c.low).toBeCloseTo(0.455749, 6)
  expect(c.high).toBeCloseTo(0.491829, 6)
  expect(c.par).toBeCloseTo(0.454997, 6)
  expect(c.avgR).toBeCloseTo(0.075828, 6)
  // low is above par
  expect(c.abovePar).toBe(true)
  expect(chanceOf(odds, par, 0.219872).abovePar).toBe(false)
})

test('sorts by chance, then by average result', () => {
  const at = (profit: number, avgR: number) => ({
    profit,
    avgR,
    low: 0,
    high: 0,
    par: 0,
    abovePar: false,
  })
  expect(
    [at(0.46, 0.2), at(0.48, 0.01), at(0.48, 0.05)]
      .sort(compareChances)
      .map((c) => c.avgR),
  ).toEqual([0.05, 0.01, 0.2])
})
