import { useEffect, useRef, useState, type RefObject } from 'react'
import type { PriceRow } from '../../domain/contract'
import { formatDay, formatMoney } from '../../domain/format'
import type { RulePlan } from '../../domain/rule'
import type { PricesState } from '../today/usePrices'
import { chartScale } from './chartScale'

const HEIGHT = 200
/** Room above the top line for its label. */
const PAD = 18
/** About six months of sessions. */
const SESSIONS = 120

/** The plan's three prices, each with its own colour, dash and text. */
const LINES = [
  { key: 'target', label: 'Target', stroke: 'stroke-success', dash: undefined },
  {
    key: 'limit',
    label: 'Highest price',
    stroke: 'stroke-accent-fg',
    dash: '6 4',
  },
  { key: 'stop', label: 'Stop', stroke: 'stroke-danger', dash: undefined },
] as const

/** The width of an element, followed as it changes. 0 until it is known. */
function useWidth(ref: RefObject<HTMLElement | null>): number {
  const [width, setWidth] = useState(0)
  useEffect(() => {
    const element = ref.current
    if (!element) return
    // The observer also reports the first size, right after it starts.
    const observer = new ResizeObserver(() => setWidth(element.clientWidth))
    observer.observe(element)
    return () => observer.disconnect()
  }, [ref])
  return width
}

/** The closing prices as an SVG path. A session without a price breaks the line. */
function closePath(
  closes: readonly (number | null)[],
  x: (i: number) => number,
  y: (value: number) => number,
): string {
  let path = ''
  let drawing = false
  closes.forEach((close, i) => {
    if (close === null) {
      drawing = false
      return
    }
    path += `${drawing ? 'L' : 'M'}${x(i).toFixed(1)} ${y(close).toFixed(1)}`
    drawing = true
  })
  return path
}

function Chart({
  name,
  row,
  plan,
  width,
}: {
  name: string
  row: PriceRow
  plan: Pick<RulePlan, 'limit' | 'stop' | 'target'>
  width: number
}) {
  const bars = row.bars.slice(-SESSIONS)
  const sessions = row.sessions.slice(-SESSIONS)
  // A bar with volume 0 is a missing price, not a real one.
  const closes = bars.map(([, , , close, volume]) =>
    volume > 0 ? close : null,
  )
  const known = closes.filter((close) => close !== null)
  const y = chartScale({
    values: [...known, plan.limit, plan.stop, plan.target],
    height: HEIGHT,
    pad: PAD,
  })
  const step = bars.length > 1 ? width / (bars.length - 1) : 0
  const x = (i: number) => i * step
  const first = sessions[0]
  const last = sessions.at(-1)

  return (
    <figure className="flex flex-col gap-1">
      <svg
        role="img"
        aria-label={`Price of ${name}, last ${bars.length} sessions`}
        width={width}
        height={HEIGHT}
        viewBox={`0 0 ${width} ${HEIGHT}`}
        className="block overflow-visible"
      >
        {LINES.map((line) => {
          const level = y(plan[line.key])
          return (
            <g key={line.key}>
              <line
                x1={0}
                x2={width}
                y1={level}
                y2={level}
                strokeWidth={1.5}
                strokeDasharray={line.dash}
                className={line.stroke}
              />
              <text
                x={4}
                y={level - 5}
                className="fill-muted stroke-bg text-xs [paint-order:stroke]"
                strokeWidth={3}
              >
                {line.label} {formatMoney(plan[line.key], 'INR', 2)}
              </text>
            </g>
          )
        })}
        <path
          d={closePath(closes, x, y)}
          fill="none"
          strokeWidth={2}
          strokeLinejoin="round"
          className="stroke-text"
        />
      </svg>
      {first && last && (
        <figcaption className="flex justify-between text-xs text-muted">
          <span>{formatDay(first)}</span>
          <span>{formatDay(last)}</span>
        </figcaption>
      )}
    </figure>
  )
}

/** Six months of closing prices, with the highest price, the stop and the target. */
export function PriceChart({
  name,
  symbol,
  prices,
  plan,
}: {
  name: string
  symbol: string
  prices: PricesState
  plan: Pick<RulePlan, 'limit' | 'stop' | 'target'>
}) {
  const box = useRef<HTMLDivElement>(null)
  const width = useWidth(box)
  const row = prices.status === 'ready' ? prices.bySymbol.get(symbol) : null
  const note =
    prices.status === 'loading'
      ? 'Loading the chart…'
      : prices.status === 'error'
        ? 'The chart could not be loaded.'
        : !row || row.bars.length === 0
          ? 'No prices for this stock.'
          : null

  return (
    // The height is kept while the width is measured, so nothing jumps.
    <div ref={box} className="min-h-[200px] w-full">
      {note || !row ? (
        <p className="flex h-[200px] items-center justify-center rounded-card bg-surface text-sm text-muted">
          {note}
        </p>
      ) : (
        width > 0 && <Chart name={name} row={row} plan={plan} width={width} />
      )}
    </div>
  )
}
