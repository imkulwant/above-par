import type { LatestRow } from '../../domain/contract'
import { toLocalDate } from '../../domain/dates'
import { formatDay } from '../../domain/format'

/**
 * Recent headlines from Yahoo's feed. Titles are plain text, and a link opens
 * the site it comes from in a new tab, without telling it where it came from.
 */
export function NewsTab({ items }: { items: LatestRow['news'] }) {
  if (!items?.length)
    return (
      <p className="text-muted">
        No recent headlines. Yahoo's feed has few for many smaller companies.
      </p>
    )
  return (
    <div className="flex flex-col gap-3">
      <ul
        aria-label="Headlines"
        className="flex flex-col divide-y divide-border rounded-card bg-surface"
      >
        {items.map((item, at) => (
          <li key={`${at}-${item.url}`} className="flex flex-col gap-1 p-4">
            {item.url.startsWith('https://') ? (
              <a
                href={item.url}
                target="_blank"
                rel="noopener noreferrer"
                className="font-semibold text-accent-fg underline-offset-2 hover:underline"
              >
                {item.title}
              </a>
            ) : (
              <span className="font-semibold">{item.title}</span>
            )}
            <span className="text-sm text-muted">
              {item.source} ·{' '}
              {formatDay(toLocalDate(Date.parse(item.publishedAt)))}
            </span>
          </li>
        ))}
      </ul>
      <p className="text-sm text-muted">
        From Yahoo's news feed, for the last two weeks. Headlines change no
        chance and no plan.
      </p>
    </div>
  )
}
