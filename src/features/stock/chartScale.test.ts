import { describe, expect, it } from 'vitest'
import { chartScale } from './chartScale'

describe('chartScale', () => {
  it('puts the highest value at the top padding and the lowest at the bottom', () => {
    const y = chartScale({ values: [950, 1075, 1000], height: 200, pad: 8 })
    expect(y(1075)).toBe(8)
    expect(y(950)).toBe(192)
    expect(y(1012.5)).toBe(100)
  })
  it('draws equal values as a flat line in the middle', () => {
    const y = chartScale({ values: [400, 400], height: 200, pad: 8 })
    expect(y(400)).toBe(100)
  })
})
