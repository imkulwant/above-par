import { useId, useState, type KeyboardEvent } from 'react'
import { useParams } from 'react-router'
import { formatDay } from '../../domain/format'
import { staleText } from '../../domain/marketTime'
import { Loading } from '../../ui/Loading'
import { Screen } from '../../ui/Screen'
import { usePlans } from '../today/usePlans'
import { WatchButton } from '../today/WatchButton'
import { CompanyTab } from './CompanyTab'
import { NewsTab } from './NewsTab'
import { PlanTab } from './PlanTab'
import { WhatIfTab } from './WhatIfTab'

/** The list is beside the stock from 1024 px, so Back is needed only below that. */
const BACK = { back: '/', backClassName: 'lg:hidden' } as const

type TabId = 'plan' | 'what-if' | 'company' | 'news'

const TABS: readonly { id: TabId; label: string }[] = [
  { id: 'plan', label: 'Plan' },
  { id: 'what-if', label: 'What-if' },
  { id: 'company', label: 'Company' },
  { id: 'news', label: 'News' },
]

/** Tabs as ARIA describes them: only the open tab is in the Tab order, and the arrows move between tabs. */
function Tabs({
  value,
  onChange,
  idOf,
}: {
  value: TabId
  onChange: (tab: TabId) => void
  idOf: (part: 'tab' | 'panel', tab: TabId) => string
}) {
  function onKeyDown(event: KeyboardEvent<HTMLButtonElement>, at: number) {
    const step =
      event.key === 'ArrowRight' ? 1 : event.key === 'ArrowLeft' ? -1 : 0
    if (step === 0) return
    event.preventDefault()
    const next = TABS[(at + step + TABS.length) % TABS.length]!
    onChange(next.id)
    document.getElementById(idOf('tab', next.id))?.focus()
  }

  return (
    // With large text the four tabs wrap rather than widen the screen.
    <div role="tablist" className="flex flex-wrap gap-1 border-b border-border">
      {TABS.map((tab, at) => {
        const open = tab.id === value
        return (
          <button
            key={tab.id}
            id={idOf('tab', tab.id)}
            type="button"
            role="tab"
            aria-selected={open}
            aria-controls={idOf('panel', tab.id)}
            tabIndex={open ? 0 : -1}
            onClick={() => onChange(tab.id)}
            onKeyDown={(event) => onKeyDown(event, at)}
            className={`tap-target -mb-px border-b-2 px-3 font-semibold sm:px-4 ${
              open
                ? 'border-accent-fg text-accent-fg'
                : 'border-transparent text-muted'
            }`}
          >
            {tab.label}
          </button>
        )
      })}
    </div>
  )
}

/** One stock: its chance against par, the plan, what-if, the company and its headlines. */
export function StockScreen() {
  const { symbol = '' } = useParams()
  const state = usePlans()
  const [tab, setTab] = useState<TabId>('plan')
  const base = useId()
  const idOf = (part: 'tab' | 'panel', id: TabId) => `${base}-${part}-${id}`

  if (state.status !== 'ready')
    return (
      <Screen title={symbol} {...BACK}>
        {state.status === 'loading' ? (
          <Loading />
        ) : (
          <p className="text-danger">{state.message}</p>
        )}
      </Screen>
    )

  const view = state.plans.find((plan) => plan.row.symbol === symbol)
  if (!view)
    return (
      <Screen title={symbol} {...BACK}>
        <p>{symbol} is not in today's list.</p>
      </Screen>
    )

  const { row } = view
  const { market } = state
  // The whole list is old, or only this stock's price is.
  const stale = state.stale
    ? staleText(market.signalDate)
    : row.oldSignalDate &&
      `This plan is from ${formatDay(row.oldSignalDate)}, because the newest price was missing. Prices have moved, so do not buy from it.`

  return (
    <Screen
      title={row.name}
      {...BACK}
      action={<WatchButton symbol={row.symbol} name={row.name} />}
    >
      <p className="-mt-3 text-muted">
        {row.symbol} · {row.industry}
      </p>
      {stale && (
        <p className="rounded-card border border-warning p-3 font-semibold text-warning">
          {stale}
        </p>
      )}
      <Tabs value={tab} onChange={setTab} idOf={idOf} />
      <div
        role="tabpanel"
        id={idOf('panel', tab)}
        aria-labelledby={idOf('tab', tab)}
      >
        {tab === 'plan' && (
          <PlanTab
            view={view}
            market={market}
            inputs={state.inputs}
            stale={state.stale}
          />
        )}
        {tab === 'what-if' && (
          <WhatIfTab
            row={row}
            market={market}
            inputs={state.inputs}
            planShares={view.shares}
          />
        )}
        {tab === 'company' && (
          <CompanyTab
            symbol={row.symbol}
            resultsOn={row.resultsOn}
            resultsChecked={state.resultsChecked}
          />
        )}
        {tab === 'news' && <NewsTab items={row.news} />}
      </div>
    </Screen>
  )
}
