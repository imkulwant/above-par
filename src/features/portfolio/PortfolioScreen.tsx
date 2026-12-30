import { useLiveQuery } from 'dexie-react-hooks'
import { useId, useState, type FormEvent } from 'react'
import { dataClient } from '../../data/dataFiles/client'
import { listHoldings } from '../../data/repositories/holdings'
import { getSetting, setSetting } from '../../data/repositories/settings'
import { listTrades } from '../../data/repositories/trades'
import { watchedSymbols } from '../../data/repositories/watchlist'
import { upcomingResults } from '../../domain/companyView'
import type { Latest } from '../../domain/contract'
import { toLocalDate } from '../../domain/dates'
import { formatDay, formatMoney } from '../../domain/format'
import { NUMBER_ERRORS, parseNumber } from '../../domain/numbers'
import { portfolio, type Portfolio } from '../../domain/portfolio'
import type { Holding, SettingValues, Trade } from '../../domain/types'
import { Button } from '../../ui/Button'
import { Choice } from '../../ui/Choice'
import { EmptyState } from '../../ui/EmptyState'
import { Loading } from '../../ui/Loading'
import { Screen } from '../../ui/Screen'
import { Sheet } from '../../ui/Sheet'
import { TextField } from '../../ui/TextField'
import { useAsync } from '../../ui/useAsync'
import { useNow } from '../../ui/useNow'
import { HoldingForm } from './HoldingForm'
import { ResultsCalendar } from './ResultsCalendar'
import { SplitBars } from './SplitBars'

const KINDS = [
  { value: 'real', label: 'Real money' },
  { value: 'paper', label: 'Paper' },
] as const

const kronor = (value: number) => formatMoney(value, 'SEK')

/** One minute is close enough for the date of a typed rate. */
const TODAY_CHECK_MS = 60_000

const readDevice = async () => {
  const [trades, holdings, rates, watched] = await Promise.all([
    listTrades(),
    listHoldings(),
    getSetting('rates'),
    watchedSymbols(),
  ])
  return { trades, holdings, rates, watched }
}

/** Stocks in an ordered or open trade of either kind, held or starred. */
function followedSymbols(device: Awaited<ReturnType<typeof readDevice>>) {
  return [
    ...device.trades
      .filter((t) => t.status === 'ordered' || t.status === 'open')
      .map((t) => t.symbol),
    ...device.holdings.flatMap((h) => (h.symbol ? [h.symbol] : [])),
    ...device.watched,
  ]
}

/** Kronor for one unit of `currency` today, typed by Kul. */
function RateForm({
  currency,
  rates,
  today,
  onDone,
}: {
  currency: string
  rates: SettingValues['rates']
  today: string
  onDone?: () => void
}) {
  const [text, setText] = useState(String(rates[currency]?.sek ?? ''))
  const [error, setError] = useState<string>()

  async function save(event: FormEvent) {
    event.preventDefault()
    const parsed = parseNumber(text, 4)
    if (!parsed.ok || parsed.value <= 0) {
      setError(
        parsed.ok ? 'Enter a number above 0.' : NUMBER_ERRORS[parsed.reason],
      )
      return
    }
    setError(undefined)
    await setSetting('rates', {
      ...rates,
      [currency]: { sek: parsed.value, date: today },
    })
    onDone?.()
  }

  return (
    <form
      noValidate
      onSubmit={(event) => void save(event)}
      className="flex flex-col gap-2"
    >
      <TextField
        label={`Kronor for one ${currency} today`}
        value={text}
        onChange={setText}
        error={error}
      />
      <Button type="submit" variant="secondary" className="self-start">
        Save the rate
      </Button>
    </form>
  )
}

function TypedRate({
  currency,
  rates,
  today,
}: {
  currency: string
  rates: SettingValues['rates']
  today: string
}) {
  const [changing, setChanging] = useState(false)
  const rate = rates[currency]
  if (!rate) return null
  return (
    <li className="flex flex-col gap-2">
      <div className="flex flex-wrap items-center gap-x-3">
        <span className="tabular-nums">
          1 {currency} = {rate.sek} kr, typed {formatDay(rate.date)}
        </span>
        <Button
          variant="ghost"
          aria-expanded={changing}
          onClick={() => setChanging(!changing)}
        >
          Change the rate for {currency}
        </Button>
      </div>
      {changing && (
        <RateForm
          currency={currency}
          rates={rates}
          today={today}
          onDone={() => setChanging(false)}
        />
      )}
    </li>
  )
}

function Totals({ p }: { p: Portfolio }) {
  return (
    <section aria-label="Value" className="flex flex-col gap-1">
      <p className="text-3xl font-bold tabular-nums">{kronor(p.valueSek)}</p>
      <p className="tabular-nums text-muted">
        {formatMoney(p.valueInr, 'INR')}
      </p>
      <p className="tabular-nums">Profit after costs {kronor(p.profitSek)}</p>
      <p className="text-sm tabular-nums text-muted">
        of which exchange rate {kronor(p.fromRateSek)}
      </p>
    </section>
  )
}

function Risk({ p }: { p: Portfolio }) {
  const listId = useId()
  const withStop = p.positions.some((x) => x.lossAtStopSek !== null)
  if (!withStop && p.withoutStop.length === 0) return null
  return (
    <section aria-label="Risk" className="flex flex-col gap-1">
      {withStop && (
        <p className="tabular-nums">
          If every stop is hit: {kronor(-p.riskSek)}, compared with what you
          paid
        </p>
      )}
      {p.withoutStop.length > 0 && (
        <>
          <p id={listId} className="text-sm text-muted">
            Without a stop
          </p>
          <ul aria-labelledby={listId} className="flex flex-col text-sm">
            {p.withoutStop.map((name, i) => (
              <li key={`${name}-${i}`}>{name}</li>
            ))}
          </ul>
        </>
      )}
    </section>
  )
}

function Positions({
  p,
  holdings,
  onEdit,
}: {
  p: Portfolio
  holdings: readonly Holding[]
  onEdit: (h: Holding) => void
}) {
  // The largest first, so the five largest lead the list.
  const rows = [...p.positions].sort((a, b) => b.valueSek - a.valueSek)
  return (
    <table aria-label="Positions" className="w-full border-collapse">
      <thead>
        <tr className="text-left text-sm text-muted">
          <th scope="col" className="py-2 pr-2 font-normal">
            Position
          </th>
          <th scope="col" className="py-2 pr-2 text-right font-normal">
            Value
          </th>
          <th scope="col" className="py-2 text-right font-normal">
            Profit
          </th>
        </tr>
      </thead>
      <tbody>
        {rows.map((x) => {
          const holding =
            x.source === 'holding'
              ? holdings.find((h) => h.id === x.id)
              : undefined
          return (
            <tr key={`${x.source}-${x.id}`} className="border-t border-border">
              <td className="py-2 pr-2 align-top">
                <div className="font-semibold">{x.name}</div>
                <div className="text-sm text-muted">
                  {x.sector} · {x.currency}
                </div>
                <div className="text-sm text-muted">
                  Price from {formatDay(x.priceDate)}
                </div>
                {holding && (
                  <Button
                    variant="ghost"
                    onClick={() => onEdit(holding)}
                    aria-label={`Edit ${holding.name}`}
                    className="-ml-4"
                  >
                    Edit
                  </Button>
                )}
              </td>
              <td className="py-2 pr-2 text-right align-top tabular-nums">
                {kronor(x.valueSek)}
              </td>
              <td className="py-2 text-right align-top tabular-nums">
                {kronor(x.profitSek)}
              </td>
            </tr>
          )
        })}
      </tbody>
    </table>
  )
}

function PortfolioView({
  latest,
  device,
}: {
  latest: Latest
  device: Awaited<ReturnType<typeof readDevice>>
}) {
  const [kind, setKind] = useState<Trade['kind']>('real')
  const [sheet, setSheet] = useState<{ holding: Holding | null } | null>(null)
  const today = toLocalDate(useNow(TODAY_CHECK_MS))
  const market = latest.markets.NSE
  const { trades, holdings, rates } = device
  const closes = Object.fromEntries(
    latest.rows.map((row) => [
      row.symbol,
      { price: row.close, date: row.oldSignalDate ?? market.signalDate },
    ]),
  )
  const industries = Object.fromEntries(
    latest.rows.map((row) => [row.symbol, row.industry]),
  )
  const p = portfolio(kind, {
    trades,
    holdings,
    closes,
    industries,
    perSek: market.perSek,
    rates,
  })
  const foreign = [
    ...new Set(
      holdings.map((h) => h.currency).filter((c) => c !== 'INR' && c !== 'SEK'),
    ),
  ]
  const missing = kind === 'real' ? foreign.filter((c) => !rates[c]) : []
  const typed = kind === 'real' ? foreign.filter((c) => rates[c]) : []
  const empty = p.positions.length === 0 && p.missingRate.length === 0

  return (
    <div className="flex flex-col gap-5">
      <div className="flex flex-wrap items-end justify-between gap-3">
        <Choice label="Show" options={KINDS} value={kind} onChange={setKind} />
        <Button variant="secondary" onClick={() => setSheet({ holding: null })}>
          Add a holding
        </Button>
      </div>
      {empty ? (
        <EmptyState
          title="Nothing here yet"
          description="Open trades appear here by themselves. Add what you already own."
        />
      ) : (
        <>
          <Totals p={p} />
          {missing.map((currency) => (
            <div key={currency} className="flex flex-col gap-2">
              <p className="text-warning">
                Enter today's rate for {currency} to include it.
              </p>
              <RateForm currency={currency} rates={rates} today={today} />
            </div>
          ))}
          {typed.length > 0 && (
            <ul className="flex flex-col gap-2 text-sm">
              {typed.map((currency) => (
                <TypedRate
                  key={currency}
                  currency={currency}
                  rates={rates}
                  today={today}
                />
              ))}
            </ul>
          )}
          <Risk p={p} />
          <div className="flex flex-col gap-6 lg:grid lg:grid-cols-[minmax(0,3fr)_minmax(0,2fr)] lg:items-start">
            <Positions
              p={p}
              holdings={holdings}
              onEdit={(holding) => setSheet({ holding })}
            />
            <section
              aria-label="Split by sector and currency"
              className="flex flex-col gap-5"
            >
              <SplitBars title="By sector" parts={p.bySector} />
              <SplitBars title="By currency" parts={p.byCurrency} />
            </section>
          </div>
        </>
      )}
      <ResultsCalendar
        items={upcomingResults(latest.rows, followedSymbols(device), today)}
        checked={latest.resultsChecked}
      />
      <Sheet
        open={sheet !== null}
        onClose={() => setSheet(null)}
        title={sheet?.holding ? 'Change the holding' : 'Add a holding'}
      >
        {sheet && (
          <HoldingForm
            holding={sheet.holding}
            rows={latest.rows}
            market={market}
            onDone={() => setSheet(null)}
          />
        )}
      </Sheet>
    </div>
  )
}

/** Open trades and holdings, in kronor: paper and real money never added together. */
export function PortfolioScreen() {
  const latest = useAsync(() => dataClient.latest(), 'latest')
  const device = useLiveQuery(readDevice)
  const file = latest.status === 'ready' ? latest.value : null
  return (
    <Screen title="Portfolio">
      {(latest.status === 'loading' || !device) &&
        latest.status !== 'error' && <Loading />}
      {(latest.status === 'error' || (file && file.status !== 'ready')) && (
        <p role="alert" className="text-danger">
          The list could not be read, so there are no prices.
        </p>
      )}
      {file?.status === 'ready' && device && (
        <PortfolioView latest={file.value} device={device} />
      )}
    </Screen>
  )
}
