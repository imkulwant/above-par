import { useId, useState, type FormEvent } from 'react'
import { updateTrade } from '../../data/repositories/trades'
import type { Advice } from '../../domain/advice'
import type { MarketInfo } from '../../domain/contract'
import { toLocalDate } from '../../domain/dates'
import { formatDay } from '../../domain/format'
import { NUMBER_ERRORS, parseNumber } from '../../domain/numbers'
import type { Trade } from '../../domain/types'
import { Button } from '../../ui/Button'
import { Choice } from '../../ui/Choice'
import { Sheet } from '../../ui/Sheet'
import { TextField } from '../../ui/TextField'
import { useNow } from '../../ui/useNow'
import { REASON_NAMES } from './figures'

type Reason = NonNullable<Trade['exitReason']>

/** What the form starts with: the rule's exit, or the sale being corrected. */
export interface SalePreset {
  price: number | null
  date: string | null
  reason: Reason
}

const REASONS = (Object.keys(REASON_NAMES) as Reason[]).map((value) => ({
  value,
  label: REASON_NAMES[value],
}))

const ADVICE_REASONS: Partial<Record<Advice['kind'], Reason>> = {
  exit_target: 'target',
  exit_stop: 'stop',
  exit_locked: 'stop',
  exit_time: 'time',
}

/** The sale the advice saw, so "Yes" needs only a check. */
export function presetFromAdvice(advice: Advice): SalePreset {
  return {
    price: advice.price,
    date: advice.since,
    reason: ADVICE_REASONS[advice.kind] ?? 'other',
  }
}

export function presetFromTrade(t: Trade): SalePreset {
  return { price: t.exit, date: t.exitDate, reason: t.exitReason ?? 'other' }
}

/** One minute is close enough for the last day that can be chosen. */
const TODAY_CHECK_MS = 60_000

function SoldForm({
  trade,
  market,
  preset,
  onDone,
}: {
  trade: Trade
  market: MarketInfo
  preset: SalePreset
  onDone: () => void
}) {
  const dayId = useId()
  const today = toLocalDate(useNow(TODAY_CHECK_MS))
  // A session from the entry to today. A corrected sale keeps its own day.
  const days = market.sessions.filter(
    (d) => d >= trade.plan.entryDate && d <= today,
  )
  if (trade.exitDate && !days.includes(trade.exitDate))
    days.push(trade.exitDate)
  days.sort()
  const [price, setPrice] = useState(preset.price?.toFixed(2) ?? '')
  const [day, setDay] = useState(
    preset.date && days.includes(preset.date)
      ? preset.date
      : (days.at(-1) ?? trade.plan.entryDate),
  )
  const [reason, setReason] = useState<Reason>(preset.reason)
  const [charges, setCharges] = useState(
    trade.realCosts === null ? '' : String(trade.realCosts),
  )
  const [errors, setErrors] = useState<{ price?: string; charges?: string }>({})
  const [busy, setBusy] = useState(false)

  async function save(event: FormEvent) {
    event.preventDefault()
    const sold = parseNumber(price, 2)
    const paid = charges.trim() === '' ? null : parseNumber(charges, 2)
    const next: typeof errors = {}
    if (!sold.ok) next.price = NUMBER_ERRORS[sold.reason]
    else if (sold.value <= 0) next.price = 'Enter a price above 0.'
    if (paid && !paid.ok) next.charges = NUMBER_ERRORS[paid.reason]
    setErrors(next)
    if (!sold.ok || next.price || (paid && !paid.ok)) return
    setBusy(true)
    try {
      await updateTrade(trade.id, {
        status: 'closed',
        exit: sold.value,
        exitDate: day,
        exitReason: reason,
        realCosts: paid ? paid.value : null,
        // Kronor for one rupee on the day it is sold. A correction keeps it.
        fxAtSell: trade.fxAtSell ?? 1 / market.perSek,
      })
      onDone()
    } finally {
      setBusy(false)
    }
  }

  return (
    <form
      noValidate
      onSubmit={(event) => void save(event)}
      className="flex flex-col gap-4"
    >
      <p className="text-muted">
        Record the sale your broker made. The app sells nothing.
      </p>
      <TextField
        label="Price per share"
        value={price}
        onChange={setPrice}
        error={errors.price}
      />
      <div className="flex flex-col gap-1">
        <label htmlFor={dayId} className="font-semibold">
          Day
        </label>
        <select
          id={dayId}
          value={day}
          onChange={(event) => setDay(event.target.value)}
          className="tap-target rounded-control border border-border bg-bg px-3 text-text"
        >
          {days.map((d) => (
            <option key={d} value={d}>
              {formatDay(d)}
            </option>
          ))}
        </select>
      </div>
      <Choice
        label="Reason"
        options={REASONS}
        value={reason}
        onChange={setReason}
      />
      <TextField
        label="All charges for buying and selling, if you know them"
        hint="In rupees. Left empty, the costs saved with the trade are used."
        value={charges}
        onChange={setCharges}
        error={errors.charges}
      />
      <Button type="submit" disabled={busy}>
        Save
      </Button>
    </form>
  )
}

/** "I sold this": records the sale of a trade, or corrects one. */
export function SoldSheet({
  open,
  onClose,
  ...form
}: {
  open: boolean
  onClose: () => void
  trade: Trade
  market: MarketInfo
  preset: SalePreset
}) {
  return (
    <Sheet open={open} onClose={onClose} title="I sold this">
      {open && <SoldForm {...form} onDone={onClose} />}
    </Sheet>
  )
}
