export interface ChartScaleInput {
  /** Every value the chart must fit: prices and the plan's lines. */
  values: readonly number[]
  height: number
  /** Room kept free at the top and the bottom. */
  pad: number
}

/**
 * Maps a value to a y position, highest value at the top. When every value is
 * the same, they all sit on one line in the middle.
 */
export function chartScale({
  values,
  height,
  pad,
}: ChartScaleInput): (value: number) => number {
  const low = Math.min(...values)
  const high = Math.max(...values)
  if (!(high > low)) return () => height / 2
  const span = height - 2 * pad
  return (value) => pad + ((high - value) / (high - low)) * span
}
