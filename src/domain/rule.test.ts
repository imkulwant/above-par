import { describe, expect, test } from 'vitest'
import cases from '../../fixtures/rule/cases.json'
import type { Hold } from './contract.ts'
import { follow, type RuleBar, type RulePlan } from './rule.ts'

interface RuleCase {
  name: string
  plan: Omit<RulePlan, 'hold'> & { hold: number }
  sessions: (RuleBar | null)[]
  expected: {
    status: string
    fill: number | null
    exit: number | null
    exit_date: string | null
    reason: string | null
    r: number | null
    session: number
  }
}

describe('fixtures/rule/cases.json, shared with engine/swing/trade.py', () => {
  test.each(cases as RuleCase[])('$name', ({ plan, sessions, expected }) => {
    const out = follow({ ...plan, hold: plan.hold as Hold }, sessions)
    expect(out).toMatchObject({
      status: expected.status,
      fill: expected.fill,
      exit: expected.exit,
      exitDate: expected.exit_date,
      reason: expected.reason,
      session: expected.session,
    })
    if (expected.r === null) expect(out.r).toBeNull()
    else expect(out.r).toBeCloseTo(expected.r, 6)
  })
})

const plan: RulePlan = {
  limit: 1012.5,
  stop: 950,
  target: 1075,
  atr: 25,
  hold: 20,
}
const bar = (
  date: string,
  [open, high, low, close, volume]: [number, number, number, number, number],
): RuleBar => ({ date, open, high, low, close, volume })

test('with a real purchase price, the entry session cannot refuse the trade', () => {
  const never = bar('2027-01-12', [1020, 1030, 1012.6, 1025, 1000])
  expect(follow(plan, [never]).status).toBe('not_filled')
  expect(follow(plan, [never], 1012.5)).toMatchObject({
    status: 'open',
    fill: 1012.5,
    session: 1,
  })
})
