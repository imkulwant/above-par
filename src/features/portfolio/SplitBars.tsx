import { useId } from 'react'
import { formatPercent } from '../../domain/format'

/** Shares of the whole as bars, each with its name and percentage as text. */
export function SplitBars({
  title,
  parts,
}: {
  title: string
  parts: readonly { name: string; share: number }[]
}) {
  const id = useId()
  return (
    <div className="flex flex-col gap-2">
      <h3 id={id} className="font-semibold">
        {title}
      </h3>
      <ul aria-labelledby={id} className="flex flex-col gap-2">
        {parts.map((part) => (
          <li key={part.name} className="flex flex-col gap-1">
            <div className="flex justify-between gap-3">
              <span>{part.name}</span>
              <span className="tabular-nums">{formatPercent(part.share)}</span>
            </div>
            {/* An SVG attribute, because the page allows no inline style. */}
            <svg
              aria-hidden="true"
              className="h-2 w-full overflow-hidden rounded-full"
            >
              <rect width="100%" height="100%" className="fill-surface-2" />
              <rect
                width={`${Math.max(0, Math.min(1, part.share)) * 100}%`}
                height="100%"
                className="fill-accent"
              />
            </svg>
          </li>
        ))}
      </ul>
    </div>
  )
}
