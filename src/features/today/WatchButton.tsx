import { useLiveQuery } from 'dexie-react-hooks'
import { isWatched, toggleWatched } from '../../data/repositories/watchlist'

/** A star that adds the stock to the watchlist or removes it. Its name says which. */
export function WatchButton({
  symbol,
  name,
}: {
  symbol: string
  name: string
}) {
  const watched = useLiveQuery(() => isWatched(symbol), [symbol])
  const label = watched
    ? `Remove ${name} from the watchlist`
    : `Add ${name} to the watchlist`

  return (
    <button
      type="button"
      aria-label={label}
      disabled={watched === undefined}
      onClick={() => void toggleWatched(symbol)}
      className="tap-target ml-auto flex shrink-0 items-center justify-center rounded-control text-accent-fg active:bg-surface-2 disabled:opacity-40"
    >
      <svg
        width="24"
        height="24"
        viewBox="0 0 24 24"
        fill={watched ? 'currentColor' : 'none'}
        stroke="currentColor"
        strokeWidth="2"
        strokeLinejoin="round"
        aria-hidden="true"
      >
        <path d="M12 3.5l2.6 5.3 5.9.9-4.25 4.1 1 5.85L12 16.9l-5.25 2.75 1-5.85L3.5 9.7l5.9-.9z" />
      </svg>
    </button>
  )
}
