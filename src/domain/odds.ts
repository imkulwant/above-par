// The chance of a profit after costs, with its range and par beside it.
import type { Odds } from './contract.ts'

/** How far the chance can be off: 1.64 standard errors, a 90% range. */
const RANGE = 1.64

export interface Chance {
  profit: number
  low: number
  high: number
  par: number
  avgR: number
  abovePar: boolean
}

/** The share of last-day results above x, from 0 to 1. timeQ[i] is the
 * (i × 10)th percentile; between two points the share is interpolated. */
export function shareAbove(timeQ: readonly number[], x: number): number {
  const last = timeQ.length - 1
  if (x < timeQ[0]!) return 1
  if (x >= timeQ[last]!) return 0
  for (let i = 0; i < last; i++) {
    const below = timeQ[i]!
    const above = timeQ[i + 1]!
    if (x < above) {
      const part = above > below ? (x - below) / (above - below) : 0
      return 1 - (i + part) / last
    }
  }
  return 0
}

const clamp = (x: number) => Math.min(1, Math.max(0, x))

const profitOf = (odds: Odds, costR: number) =>
  odds.target + odds.time * shareAbove(odds.timeQ, costR)

/** Par uses the same costs, so the two are compared on equal terms. */
export function chanceOf(odds: Odds, par: Odds, costR: number): Chance {
  const profit = profitOf(odds, costR)
  const low = clamp(profit - RANGE * odds.se)
  const parChance = profitOf(par, costR)
  return {
    profit,
    low,
    high: clamp(profit + RANGE * odds.se),
    par: parChance,
    avgR: odds.avgR - costR,
    abovePar: low > parChance,
  }
}

/** Best first: the higher chance, then the higher average result. */
export function compareChances(a: Chance, b: Chance): number {
  return b.profit - a.profit || b.avgR - a.avgR
}
