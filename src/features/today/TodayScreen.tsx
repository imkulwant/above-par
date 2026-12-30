import { useEffect, useId, useRef, useState } from 'react'
import { Link } from 'react-router'
import { setSetting } from '../../data/repositories/settings'
import type { Hold } from '../../domain/contract'
import { formatDay } from '../../domain/format'
import { staleText } from '../../domain/marketTime'
import { parNotice } from '../../domain/planView'
import { Button } from '../../ui/Button'
import { Loading } from '../../ui/Loading'
import { Screen } from '../../ui/Screen'
import { BackupReminder } from './BackupReminder'
import { HoldSwitch } from './HoldSwitch'
import { MarketLine } from './MarketLine'
import { focusFirstRow, StockList } from './StockList'
import { usePlans } from './usePlans'
import { WatchlistTab } from './WatchlistTab'

/** Rows shown before "Show all". */
const TOP = 10

/** Fields where `/` is typed, not a shortcut. */
const TEXT_FIELD =
  'input:not([type="radio"]):not([type="checkbox"]), textarea, select, [contenteditable]:not([contenteditable="false"])'

const isTyping = (target: EventTarget | null) =>
  target instanceof Element && target.matches(TEXT_FIELD)

export type TodayList = 'ranking' | 'watchlist'

const LISTS: readonly { id: TodayList; to: string; label: string }[] = [
  { id: 'ranking', to: '/', label: 'Ranking' },
  { id: 'watchlist', to: '/watchlist', label: 'Watchlist' },
]

/** The two lists of Today. They are addresses, `/` and `/watchlist`, so they are links. */
function ListSwitch({ list }: { list: TodayList }) {
  return (
    <nav
      aria-label="Lists"
      className="grid grid-cols-2 gap-1 rounded-control bg-surface p-1"
    >
      {LISTS.map((item) => (
        <Link
          key={item.id}
          to={item.to}
          aria-current={item.id === list ? 'page' : undefined}
          className={`tap-target flex items-center justify-center rounded-lg text-sm font-medium ${
            item.id === list ? 'bg-accent text-on-accent' : 'text-text'
          }`}
        >
          {item.label}
        </Link>
      ))}
    </nav>
  )
}

/**
 * The ranked list: the top 10, all stocks, or those that match a search. Or
 * the Watchlist, with the stocks Kul has starred.
 */
export function TodayScreen({
  selected,
  list,
}: {
  selected: string | null
  list: TodayList
}) {
  const state = usePlans()
  const [query, setQuery] = useState('')
  const [showAll, setShowAll] = useState(false)
  // The switch shows a choice at once. The stored setting, which ranks the
  // list, follows a moment later.
  const [chosenHold, setChosenHold] = useState<Hold | null>(null)
  const searchRef = useRef<HTMLInputElement>(null)
  const listRef = useRef<HTMLOListElement>(null)
  const listHeading = useId()

  // `/` goes to search from anywhere on the page, as on many sites.
  useEffect(() => {
    function onKeyDown(event: KeyboardEvent) {
      if (event.key !== '/' || event.metaKey || event.ctrlKey || event.altKey)
        return
      if (isTyping(event.target)) return
      event.preventDefault()
      searchRef.current?.focus()
    }
    document.addEventListener('keydown', onKeyDown)
    return () => document.removeEventListener('keydown', onKeyDown)
  }, [])

  if (state.status === 'loading')
    return (
      <Screen title="Today">
        <Loading />
      </Screen>
    )
  if (state.status === 'error')
    return (
      <Screen title="Today">
        <p className="text-danger">{state.message}</p>
      </Screen>
    )

  const { plans, market, inputs, stale, saved } = state
  const ranked = plans.map((view, i) => ({ view, rank: i + 1 }))
  const typed = query.trim()
  const needle = typed.toLowerCase()
  const items = needle
    ? ranked.filter(
        ({ view }) =>
          view.row.symbol.toLowerCase().includes(needle) ||
          view.row.name.toLowerCase().includes(needle),
      )
    : showAll
      ? ranked
      : ranked.slice(0, TOP)
  const title = needle
    ? `${items.length} ${items.length === 1 ? 'match' : 'matches'}`
    : showAll
      ? `All ${plans.length} stocks`
      : `Top ${items.length}`
  const notice = parNotice(market)

  return (
    <Screen title="Today">
      <div className="flex flex-col gap-2">
        <p className="text-muted">Prices from {formatDay(market.signalDate)}</p>
        {saved && (
          <p className="text-warning">
            The newest data could not be loaded. This is the last saved copy.
          </p>
        )}
        {stale && (
          <p className="rounded-card border border-warning p-3 font-semibold text-warning">
            {staleText(market.signalDate)}
          </p>
        )}
      </div>
      <BackupReminder />
      <MarketLine market={market} />
      <HoldSwitch
        value={chosenHold ?? inputs.hold}
        onChange={(hold) => {
          setChosenHold(hold)
          void setSetting('hold', hold)
        }}
      />
      <ListSwitch list={list} />
      {notice && <p className="text-muted">{notice}</p>}
      {list === 'watchlist' ? (
        <WatchlistTab plans={plans} market={market} selected={selected} />
      ) : (
        <>
          <input
            ref={searchRef}
            type="search"
            aria-label="Search stocks"
            placeholder="Search by name or symbol"
            autoComplete="off"
            spellCheck={false}
            value={query}
            onChange={(event) => setQuery(event.target.value)}
            onKeyDown={(event) => {
              if (event.key !== 'ArrowDown') return
              event.preventDefault()
              focusFirstRow(listRef.current)
            }}
            className="tap-target rounded-control border border-border bg-bg px-3 text-text"
          />
          {needle && items.length === 0 ? (
            <p>No stock in the Nifty 500 matches “{typed}”.</p>
          ) : (
            <section
              aria-labelledby={listHeading}
              className="flex flex-col gap-1"
            >
              <h2 id={listHeading} className="text-sm font-semibold text-muted">
                {title}
              </h2>
              <StockList
                items={items}
                selected={selected}
                listRef={listRef}
                onLeaveTop={() => searchRef.current?.focus()}
              />
            </section>
          )}
          {!needle && plans.length > TOP && (
            <Button variant="secondary" onClick={() => setShowAll(!showAll)}>
              {showAll ? `Show the top ${TOP}` : `Show all ${plans.length}`}
            </Button>
          )}
        </>
      )}
    </Screen>
  )
}
