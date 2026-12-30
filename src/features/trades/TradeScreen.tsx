import { useId, useState, type ReactNode } from 'react'
import { useNavigate, useParams } from 'react-router'
import { deleteTrade, updateTrade } from '../../data/repositories/trades'
import type { MarketInfo } from '../../domain/contract'
import {
  formatDay,
  formatMoney,
  formatR,
  formatSignedMoney,
} from '../../domain/format'
import type { Trade } from '../../domain/types'
import { Button } from '../../ui/Button'
import { Dialog } from '../../ui/Dialog'
import { EmptyState } from '../../ui/EmptyState'
import { Loading } from '../../ui/Loading'
import { Screen } from '../../ui/Screen'
import { AdviceCard } from './AdviceCard'
import { BoughtForm } from './BoughtQuestion'
import { closedResult, KIND_NAMES, REASON_NAMES } from './figures'
import {
  presetFromAdvice,
  presetFromTrade,
  SoldSheet,
  type SalePreset,
} from './SoldSheet'
import { OpenFigures } from './TradesScreen'
import { useTrades, type TradeItem } from './useTrades'

const price = (value: number) => formatMoney(value, 'INR', 2)

function Row({ label, children }: { label: string; children: ReactNode }) {
  return (
    <div className="flex flex-col">
      <dt className="text-sm text-muted">{label}</dt>
      <dd className="tabular-nums">{children}</dd>
    </div>
  )
}

/** The plan as it was recorded, and what really happened. */
function Details({ trade, market }: { trade: Trade; market: MarketInfo }) {
  const { plan } = trade
  const result = closedResult(trade, market)
  return (
    <dl className="grid grid-cols-1 gap-3 rounded-card bg-surface p-4 sm:grid-cols-2">
      <Row label="Plan">
        Buy at {price(plan.limit)} or less on {formatDay(plan.entryDate)}
      </Row>
      <Row label="Stop and target">
        {price(plan.stop)} and {price(plan.target)}
      </Row>
      <Row label="Last day">{formatDay(plan.lastExitDate)}</Row>
      <Row label="Shares">{trade.shares}</Row>
      {trade.fill !== null && trade.fillDate && (
        <Row label="Bought">
          {price(trade.fill)} on {formatDay(trade.fillDate)}
        </Row>
      )}
      {trade.exit !== null && trade.exitDate && (
        <Row label="Sold">
          {price(trade.exit)} on {formatDay(trade.exitDate)}
          {trade.exitReason &&
            `, ${REASON_NAMES[trade.exitReason].toLowerCase()}`}
        </Row>
      )}
      {result && (
        <Row label="Result after costs">
          {formatSignedMoney(result.profit)}, {formatR(result.r)}
        </Row>
      )}
      {result && (
        <Row label="Costs">
          {formatMoney(result.costs, 'INR')}
          {trade.realCosts === null ? ', worked out' : ', as you entered them'}
        </Row>
      )}
    </dl>
  )
}

function Notes({ trade }: { trade: Trade }) {
  const id = useId()
  const [text, setText] = useState(trade.notes)
  const [saved, setSaved] = useState(false)
  return (
    <div className="flex flex-col gap-2">
      <label htmlFor={id} className="font-semibold">
        Notes
      </label>
      <textarea
        id={id}
        value={text}
        maxLength={5000}
        rows={4}
        onChange={(event) => {
          setText(event.target.value)
          setSaved(false)
        }}
        className="rounded-control border border-border bg-bg p-3 text-text"
      />
      <div className="flex items-center gap-3">
        <Button
          variant="secondary"
          onClick={() =>
            void updateTrade(trade.id, { notes: text }).then(() =>
              setSaved(true),
            )
          }
        >
          Save notes
        </Button>
        <p role="status" className="text-sm text-muted">
          {saved ? 'Saved.' : ''}
        </p>
      </div>
    </div>
  )
}

function DeleteTrade({ trade }: { trade: Trade }) {
  const navigate = useNavigate()
  const [asking, setAsking] = useState(false)
  return (
    <>
      <Button
        variant="ghost"
        onClick={() => setAsking(true)}
        className="self-start text-danger"
      >
        Delete this trade
      </Button>
      <Dialog
        open={asking}
        onClose={() => setAsking(false)}
        title="Delete this trade?"
      >
        <p className="mb-4 text-muted">
          {trade.name} and its notes are removed from this device. A backup
          saved before keeps them.
        </p>
        <div className="flex flex-col gap-2">
          <Button
            variant="danger"
            onClick={() =>
              void deleteTrade(trade.id).then(() =>
                navigate('/trades', { replace: true }),
              )
            }
          >
            Delete
          </Button>
          <Button variant="ghost" onClick={() => setAsking(false)}>
            Cancel
          </Button>
        </div>
      </Dialog>
    </>
  )
}

function TradeView({ item, market }: { item: TradeItem; market: MarketInfo }) {
  const { trade, advice } = item
  const [selling, setSelling] = useState<SalePreset | null>(null)
  const [editing, setEditing] = useState(false)
  const bought = trade.status === 'open' || trade.status === 'closed'
  return (
    <div className="flex flex-col gap-5">
      <p className="text-muted">
        {KIND_NAMES[trade.kind]} · {trade.symbol}
      </p>
      {(trade.status === 'ordered' || trade.status === 'open') && (
        <AdviceCard
          trade={trade}
          advice={advice}
          perSek={market.perSek}
          onSold={() => setSelling(presetFromAdvice(advice))}
        />
      )}
      {trade.status === 'not_filled' && (
        <p className="text-lg">{advice.text}</p>
      )}
      {trade.status === 'open' && <OpenFigures item={item} market={market} />}
      <Details trade={trade} market={market} />
      <div className="flex flex-wrap gap-2">
        {trade.status === 'open' && (
          <Button
            variant="secondary"
            onClick={() =>
              setSelling({ price: null, date: null, reason: 'other' })
            }
          >
            I sold this
          </Button>
        )}
        {trade.status === 'closed' && (
          <Button
            variant="secondary"
            onClick={() => setSelling(presetFromTrade(trade))}
          >
            Edit the sale
          </Button>
        )}
        {bought && (
          <Button
            variant="secondary"
            aria-expanded={editing}
            onClick={() => setEditing(!editing)}
          >
            Edit the purchase
          </Button>
        )}
      </div>
      {editing && (
        <BoughtForm
          trade={trade}
          answer="edit"
          rulePrice={null}
          perSek={market.perSek}
          onCancel={() => setEditing(false)}
        />
      )}
      <Notes key={trade.id} trade={trade} />
      <DeleteTrade trade={trade} />
      {bought && (
        <SoldSheet
          open={selling !== null}
          onClose={() => setSelling(null)}
          trade={trade}
          market={market}
          preset={selling ?? presetFromTrade(trade)}
        />
      )}
    </div>
  )
}

/** One trade: its advice, the plan as recorded, the result, and notes. */
export function TradeScreen() {
  const { id } = useParams()
  const state = useTrades()
  const item =
    state.status === 'ready'
      ? state.trades.find((i) => i.trade.id === id)
      : undefined
  return (
    <Screen title={item?.trade.name ?? 'Trade'} back="/trades">
      {state.status === 'loading' && <Loading />}
      {state.status === 'error' && (
        <p role="alert" className="text-danger">
          {state.message}
        </p>
      )}
      {state.status === 'ready' &&
        (item ? (
          <TradeView item={item} market={state.market} />
        ) : (
          <EmptyState
            title="This trade is not here"
            description="It may have been deleted on this device."
          />
        ))}
    </Screen>
  )
}
