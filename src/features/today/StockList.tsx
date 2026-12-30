import type { KeyboardEvent, Ref } from 'react'
import type { PlanView } from '../../domain/planView'
import { StockListRow } from './StockListRow'

export interface ListedPlan {
  view: PlanView
  /** The place in the whole ranking. */
  rank: number
  /** The change since the last list, on the Watchlist. */
  change?: string
}

const ROW = 'a[data-stock-row]'

const rowsOf = (list: HTMLElement) => [
  ...list.querySelectorAll<HTMLElement>(ROW),
]

/** Moves the focus to the first row. Arrow down from search uses it. */
export function focusFirstRow(list: HTMLElement | null): void {
  if (list) rowsOf(list)[0]?.focus()
}

export interface StockListProps {
  items: readonly ListedPlan[]
  /** The symbol of the stock open beside the list, if any. */
  selected: string | null
  /** The list's accessible name. */
  label?: string
  listRef?: Ref<HTMLOListElement>
  /** Kept in the history entry of each stock, such as the list it came from. */
  linkState?: unknown
  /** Arrow up on the first row: return to what came before the list. */
  onLeaveTop?: () => void
}

/**
 * Rows of stocks, each a link to its plan. The arrow keys move between rows,
 * and Enter opens one, as any link does.
 */
export function StockList({
  items,
  selected,
  label = 'Stocks',
  listRef,
  linkState,
  onLeaveTop,
}: StockListProps) {
  function onKeyDown(event: KeyboardEvent<HTMLOListElement>) {
    if (event.key !== 'ArrowDown' && event.key !== 'ArrowUp') return
    const rows = rowsOf(event.currentTarget)
    const at = rows.findIndex((row) => row === document.activeElement)
    if (at < 0) return
    event.preventDefault()
    if (event.key === 'ArrowDown') rows[at + 1]?.focus()
    else if (at > 0) rows[at - 1]?.focus()
    else onLeaveTop?.()
  }

  return (
    // The keys reach the list from its links; the list itself takes no focus.
    <ol
      aria-label={label}
      ref={listRef}
      onKeyDown={onKeyDown}
      className="flex flex-col gap-1"
    >
      {items.map(({ view, rank, change }) => (
        <StockListRow
          key={view.row.symbol}
          view={view}
          rank={rank}
          change={change}
          selected={view.row.symbol === selected}
          linkState={linkState}
        />
      ))}
    </ol>
  )
}
