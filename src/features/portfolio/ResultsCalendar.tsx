import { useId } from 'react'
import { Link } from 'react-router'
import type { upcomingResults } from '../../domain/companyView'
import { formatDay } from '../../domain/format'

/**
 * The announced result dates of everything Kul owns or watches. A date is
 * never estimated, and when the NSE's calendar could not be read the list
 * says so instead of claiming that no date is announced.
 */
export function ResultsCalendar({
  items,
  checked,
}: {
  items: ReturnType<typeof upcomingResults>
  checked: boolean
}) {
  const id = useId()
  return (
    <section aria-labelledby={id} className="flex flex-col gap-2">
      <h2 id={id} className="text-sm text-muted">
        Result dates
      </h2>
      {!checked ? (
        <p className="text-warning">
          Result dates unavailable: the NSE's calendar could not be read for
          this list.
        </p>
      ) : items.length === 0 ? (
        <p className="text-muted">
          No date announced yet for what you own or watch.
        </p>
      ) : (
        <ul className="flex flex-col divide-y divide-border rounded-card bg-surface">
          {items.map((item) => (
            <li
              key={item.symbol}
              className="flex flex-wrap items-baseline justify-between gap-x-3 p-3"
            >
              <Link
                to={`/stock/${item.symbol}`}
                className="tap-target font-semibold text-accent-fg"
              >
                {item.name}
              </Link>
              <span className="tabular-nums">
                Results on {formatDay(item.resultsOn)}
              </span>
            </li>
          ))}
        </ul>
      )}
    </section>
  )
}
