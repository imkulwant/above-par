import type { Odds } from '../../domain/contract'
import { formatPercent } from '../../domain/format'

/** The three ways a trade ends, in the order of the bar. Each has its text, so colour is never the only sign. */
const PARTS = [
  {
    key: 'target',
    label: 'Target',
    fill: 'fill-success',
    swatch: 'bg-success',
  },
  { key: 'time', label: 'Last day', fill: 'fill-muted', swatch: 'bg-muted' },
  { key: 'stop', label: 'Stop', fill: 'fill-danger', swatch: 'bg-danger' },
] as const

/**
 * How trades like this ended in testing, before costs: at the target, on the
 * last day, or at the stop. Drawn in SVG, because the CSP allows no inline
 * style for the widths. Whole percentages, so they may add up to 101.
 */
export function OddsBar({ odds }: { odds: Odds }) {
  const widths = PARTS.map((part) => odds[part.key] * 100)
  const starts = widths.map((_, i) =>
    widths.slice(0, i).reduce((sum, w) => sum + w, 0),
  )
  return (
    <figure className="flex flex-col gap-2">
      <figcaption className="text-sm text-muted">
        How trades like this ended, before costs
      </figcaption>
      <svg
        viewBox="0 0 100 4"
        preserveAspectRatio="none"
        aria-hidden="true"
        className="h-3 w-full rounded-full"
      >
        {PARTS.map((part, i) => (
          <rect
            key={part.key}
            x={starts[i]}
            width={widths[i]}
            height={4}
            className={part.fill}
          />
        ))}
      </svg>
      <ul className="flex flex-wrap justify-between gap-x-4 text-sm">
        {PARTS.map((part) => (
          <li key={part.key} className="flex items-center gap-1.5">
            <span
              aria-hidden="true"
              className={`size-2.5 rounded-full ${part.swatch}`}
            />
            {part.label} {formatPercent(odds[part.key])}
          </li>
        ))}
      </ul>
    </figure>
  )
}
