import { useId, useState, type FormEvent } from 'react'
import {
  addHolding,
  deleteHolding,
  updateHolding,
  type NewHolding,
} from '../../data/repositories/holdings'
import type { LatestRow, MarketInfo } from '../../domain/contract'
import { toLocalDate } from '../../domain/dates'
import { formatDay, formatMoney } from '../../domain/format'
import { NUMBER_ERRORS, parseNumber } from '../../domain/numbers'
import type { Holding } from '../../domain/types'
import { Button } from '../../ui/Button'
import { Dialog } from '../../ui/Dialog'
import { TextField } from '../../ui/TextField'
import { useNow } from '../../ui/useNow'

type Field =
  | 'name'
  | 'quantity'
  | 'averagePrice'
  | 'currency'
  | 'buyDate'
  | 'fxAtBuy'
  | 'typedPrice'

/** One minute is close enough for the date of a typed price. */
const TODAY_CHECK_MS = 60_000

/** A number above 0 with at most `decimals` decimals, or the reason it is not. */
function positive(
  text: string,
  decimals: number,
): { value: number } | { error: string } {
  const parsed = parseNumber(text, decimals)
  if (!parsed.ok) return { error: NUMBER_ERRORS[parsed.reason] }
  if (parsed.value <= 0) return { error: 'Enter a number above 0.' }
  return { value: parsed.value }
}

const plain = (value: number | null | undefined) =>
  value === null || value === undefined ? '' : String(value)

function DeleteHolding({
  holding,
  onDone,
}: {
  holding: Holding
  onDone: () => void
}) {
  const [asking, setAsking] = useState(false)
  return (
    <>
      <Button
        variant="ghost"
        onClick={() => setAsking(true)}
        className="self-start text-danger"
      >
        Delete this holding
      </Button>
      <Dialog
        open={asking}
        onClose={() => setAsking(false)}
        title="Delete this holding?"
      >
        <p className="mb-4 text-muted">
          {holding.name} is removed from this device.
        </p>
        <div className="flex flex-col gap-2">
          <Button
            variant="danger"
            onClick={() => void deleteHolding(holding.id).then(onDone)}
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

/**
 * Something Kul already owns. A stock in today's list gets its price from
 * the list; anything else needs the price typed, and today is its date.
 */
export function HoldingForm({
  holding,
  rows,
  market,
  onDone,
}: {
  /** The holding to change, or null for a new one. */
  holding: Holding | null
  rows: readonly LatestRow[]
  market: MarketInfo
  onDone: () => void
}) {
  const dateId = useId()
  const today = toLocalDate(useNow(TODAY_CHECK_MS))
  const [name, setName] = useState(holding?.symbol ?? holding?.name ?? '')
  const [quantity, setQuantity] = useState(plain(holding?.quantity))
  const [averagePrice, setAveragePrice] = useState(plain(holding?.averagePrice))
  const [currency, setCurrency] = useState(holding?.currency ?? 'SEK')
  const [sector, setSector] = useState(holding?.sector ?? '')
  const [buyDate, setBuyDate] = useState(holding?.buyDate ?? '')
  const [fxAtBuy, setFxAtBuy] = useState(plain(holding?.fxAtBuy))
  const [typedPrice, setTypedPrice] = useState(plain(holding?.typedPrice))
  const [errors, setErrors] = useState<Partial<Record<Field, string>>>({})
  const [failed, setFailed] = useState<string>()
  const [busy, setBusy] = useState(false)

  const listed = rows.find(
    (row) => row.symbol.toLowerCase() === name.trim().toLowerCase(),
  )
  const code = listed ? 'INR' : currency.trim().toUpperCase()
  const close = listed && {
    price: listed.close,
    date: listed.oldSignalDate ?? market.signalDate,
  }

  async function save(event: FormEvent) {
    event.preventDefault()
    const next: Partial<Record<Field, string>> = {}
    const read = (field: Field, text: string, decimals: number) => {
      const result = positive(text, decimals)
      if ('error' in result) next[field] = result.error
      return 'value' in result ? result.value : 0
    }
    if (name.trim() === '') next.name = 'Enter a name or an NSE symbol.'
    const q = read('quantity', quantity, 4)
    const a = read('averagePrice', averagePrice, 4)
    if (!/^[A-Z]{3}$/.test(code))
      next.currency = 'Three letters, such as SEK, INR or USD.'
    if (!buyDate) next.buyDate = 'Enter the day it was bought.'
    else if (buyDate > today) next.buyDate = 'The day cannot be after today.'
    const f0 = code === 'SEK' ? 1 : read('fxAtBuy', fxAtBuy, 4)
    const x = listed ? null : read('typedPrice', typedPrice, 4)
    setErrors(next)
    if (Object.keys(next).length > 0) return
    const value: NewHolding = {
      symbol: listed?.symbol ?? null,
      name: listed?.name ?? name.trim(),
      quantity: q,
      averagePrice: a,
      currency: code,
      sector: sector.trim() || listed?.industry || '',
      buyDate,
      fxAtBuy: f0,
      typedPrice: x,
      // A price kept unchanged keeps its date.
      typedPriceDate:
        x === null
          ? null
          : holding?.typedPrice === x && holding.typedPriceDate
            ? holding.typedPriceDate
            : today,
    }
    setBusy(true)
    try {
      if (holding) await updateHolding(holding.id, value)
      else await addHolding(value)
      onDone()
    } catch (error) {
      setFailed(error instanceof Error ? error.message : String(error))
    } finally {
      setBusy(false)
    }
  }

  return (
    <div className="flex flex-col gap-4">
      <form
        noValidate
        onSubmit={(event) => void save(event)}
        className="flex flex-col gap-4"
      >
        <TextField
          label="Name or symbol"
          hint="An NSE symbol from today's list gets its price by itself."
          value={name}
          onChange={setName}
          text
          error={errors.name}
        />
        <TextField
          label="Number"
          value={quantity}
          onChange={setQuantity}
          error={errors.quantity}
        />
        <TextField
          label="Average price"
          hint="In the currency of the holding."
          value={averagePrice}
          onChange={setAveragePrice}
          error={errors.averagePrice}
        />
        <TextField
          label="Currency"
          value={listed ? 'INR' : currency}
          onChange={setCurrency}
          text
          readOnly={Boolean(listed)}
          error={errors.currency}
        />
        <TextField
          label="Sector"
          hint={listed ? `Left empty: ${listed.industry}.` : undefined}
          value={sector}
          onChange={setSector}
          text
        />
        <div className="flex flex-col gap-1">
          <label htmlFor={dateId} className="font-semibold">
            Purchase date
          </label>
          <input
            id={dateId}
            type="date"
            max={today}
            value={buyDate}
            onChange={(event) => setBuyDate(event.target.value)}
            aria-invalid={errors.buyDate ? true : undefined}
            aria-describedby={errors.buyDate ? `${dateId}-error` : undefined}
            className="tap-target rounded-control border border-border bg-bg px-3 text-text aria-invalid:border-danger"
          />
          {errors.buyDate && (
            <p id={`${dateId}-error`} className="text-sm text-danger">
              {errors.buyDate}
            </p>
          )}
        </div>
        {code !== 'SEK' && (
          <TextField
            label="Kronor for one unit that day"
            value={fxAtBuy}
            onChange={setFxAtBuy}
            error={errors.fxAtBuy}
          />
        )}
        {close ? (
          <p>
            Price now {formatMoney(close.price, 'INR', 2)}, from{' '}
            {formatDay(close.date)}
          </p>
        ) : (
          <TextField
            label="Price now"
            hint={`Dated today, ${formatDay(today)}. Change it when the price moves.`}
            value={typedPrice}
            onChange={setTypedPrice}
            error={errors.typedPrice}
          />
        )}
        {failed && (
          <p role="alert" className="text-danger">
            {failed}
          </p>
        )}
        <Button type="submit" disabled={busy}>
          Save
        </Button>
      </form>
      {holding && <DeleteHolding holding={holding} onDone={onDone} />}
    </div>
  )
}
