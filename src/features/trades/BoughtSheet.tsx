import { useLiveQuery } from 'dexie-react-hooks'
import { useId, useState, type FormEvent } from 'react'
import { useNavigate } from 'react-router'
import {
  addTrade,
  listTrades,
  openTradeCount,
} from '../../data/repositories/trades'
import type { MarketInfo } from '../../domain/contract'
import type { CostSettings } from '../../domain/costs'
import { parseNumber } from '../../domain/numbers'
import { planView, type PlanInputs, type PlanView } from '../../domain/planView'
import { freeCash } from '../../domain/portfolio'
import type { Trade } from '../../domain/types'
import { Button } from '../../ui/Button'
import { Choice } from '../../ui/Choice'
import { Sheet } from '../../ui/Sheet'
import { TextField } from '../../ui/TextField'
import { TradeCosts } from './TradeCosts'

const KINDS = [
  { value: 'paper', label: 'Paper' },
  { value: 'real', label: 'Real money' },
] as const

const SHARES_ERROR = 'Enter a whole number of shares, 1 or more.'

function BoughtForm({
  view,
  market,
  inputs,
}: {
  view: PlanView
  market: MarketInfo
  inputs: PlanInputs
}) {
  const navigate = useNavigate()
  const formId = useId()
  const [kind, setKind] = useState<Trade['kind']>('paper')
  // Untouched, the shares follow the free cash of the chosen kind.
  const [typed, setTyped] = useState<string | null>(null)
  const trades = useLiveQuery(listTrades)
  const cash = trades
    ? freeCash(kind, trades, inputs.limits.account, market.perSek)
    : inputs.freeCash
  const shares =
    typed ??
    String(planView(view.row, market, { ...inputs, freeCash: cash }).shares)
  const [costs, setCosts] = useState<CostSettings>(inputs.costs)
  const [error, setError] = useState<string>()
  const [busy, setBusy] = useState(false)
  const open = useLiveQuery(() => openTradeCount(kind), [kind])
  const limit = inputs.limits.maxOpenTrades
  const { row } = view

  async function save(event: FormEvent) {
    event.preventDefault()
    const parsed = parseNumber(shares, 0)
    if (!parsed.ok || parsed.value < 1) {
      setError(SHARES_ERROR)
      return
    }
    setError(undefined)
    setBusy(true)
    try {
      await addTrade({
        planId: `${market.entryDate}-${row.symbol}-${view.hold}`,
        kind,
        symbol: row.symbol,
        name: row.name,
        status: 'ordered',
        // A copy, so a later list or setting never changes this trade.
        plan: {
          ...view.plan,
          tick: row.tick,
          signalDate: market.signalDate,
          entryDate: market.entryDate,
          lastExitDate: view.lastExitDate,
        },
        shares: parsed.value,
        fill: null,
        fillDate: null,
        exit: null,
        exitDate: null,
        exitReason: null,
        costs,
        realCosts: null,
        fxAtBuy: null,
        fxAtSell: null,
        exitsSetAt: null,
        notes: '',
        splitsApplied: [],
      })
      void navigate('/trades')
    } finally {
      setBusy(false)
    }
  }

  return (
    <div className="flex flex-col gap-4">
      <p className="text-muted">
        Record the order you placed at your broker. The app places no order.
      </p>
      <form
        id={formId}
        noValidate
        onSubmit={(event) => void save(event)}
        className="flex flex-col gap-4"
      >
        <Choice
          label="Kind of trade"
          options={KINDS}
          value={kind}
          onChange={setKind}
        />
        <TextField
          label="Shares"
          value={shares}
          onChange={setTyped}
          decimal={false}
          error={error}
        />
      </form>
      {open !== undefined && open >= limit && (
        <p className="text-warning">
          You already have {open} open {open === 1 ? 'trade' : 'trades'}, your
          own limit.
        </p>
      )}
      <TradeCosts costs={costs} onChange={setCosts} />
      <Button type="submit" form={formId} disabled={busy}>
        Save as ordered
      </Button>
    </div>
  )
}

/** "I bought this": records the order as a trade, from a copy of the plan. */
export function BoughtButton(props: {
  view: PlanView
  market: MarketInfo
  inputs: PlanInputs
}) {
  const [open, setOpen] = useState(false)
  return (
    <>
      <Button
        variant="secondary"
        onClick={() => setOpen(true)}
        className="self-start"
      >
        I bought this
      </Button>
      <Sheet open={open} onClose={() => setOpen(false)} title="I bought this">
        {open && <BoughtForm {...props} />}
      </Sheet>
    </>
  )
}
