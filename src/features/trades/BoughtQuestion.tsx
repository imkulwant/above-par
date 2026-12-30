import { useId, useState, type FormEvent } from 'react'
import { updateTrade } from '../../data/repositories/trades'
import type { Advice } from '../../domain/advice'
import type { CostSettings } from '../../domain/costs'
import { NUMBER_ERRORS, parseNumber } from '../../domain/numbers'
import type { Trade } from '../../domain/types'
import { Button } from '../../ui/Button'
import { TextField } from '../../ui/TextField'
import { TradeCosts } from './TradeCosts'

type Answer = 'yes' | 'partly' | 'did_buy' | 'edit'

/**
 * The real price, and for a partial purchase the shares, of an ordered trade.
 * `edit` corrects a trade already bought, and changes nothing else.
 */
export function BoughtForm({
  trade,
  answer,
  rulePrice,
  perSek,
  onCancel,
}: {
  trade: Trade
  answer: Answer
  rulePrice: number | null
  perSek: number
  onCancel: () => void
}) {
  const editing = answer === 'edit'
  const formId = useId()
  const askShares = answer !== 'yes'
  const [price, setPrice] = useState(
    (editing ? trade.fill : rulePrice)?.toFixed(2) ?? '',
  )
  const [shares, setShares] = useState(
    answer === 'partly' ? '' : String(trade.shares),
  )
  // A partial purchase is at most the shares ordered. A correction can be more.
  const most = editing ? Infinity : trade.shares
  const [costs, setCosts] = useState<CostSettings>(trade.costs)
  const [errors, setErrors] = useState<{ price?: string; shares?: string }>({})
  const [busy, setBusy] = useState(false)

  async function save(event: FormEvent) {
    event.preventDefault()
    const paid = parseNumber(price, 2)
    const count = askShares
      ? parseNumber(shares, 0)
      : { ok: true as const, value: trade.shares }
    const next: typeof errors = {}
    if (!paid.ok) next.price = NUMBER_ERRORS[paid.reason]
    else if (paid.value <= 0) next.price = 'Enter a price above 0.'
    if (!count.ok || count.value < 1 || count.value > most)
      next.shares = editing
        ? 'Enter a whole number of shares, 1 or more.'
        : `Enter a whole number from 1 to ${trade.shares}.`
    setErrors(next)
    if (!paid.ok || !count.ok || next.price || next.shares) return
    setBusy(true)
    try {
      const bought = { fill: paid.value, shares: count.value, costs }
      await updateTrade(
        trade.id,
        editing
          ? bought
          : {
              ...bought,
              status: 'open',
              fillDate: trade.plan.entryDate,
              // Kronor for one rupee on the day it is answered.
              fxAtBuy: 1 / perSek,
            },
      )
      if (editing) onCancel()
    } finally {
      setBusy(false)
    }
  }

  return (
    <div className="flex flex-col gap-4">
      <form
        id={formId}
        noValidate
        onSubmit={(event) => void save(event)}
        className="flex flex-col gap-4"
      >
        <TextField
          label="Price paid per share"
          value={price}
          onChange={setPrice}
          error={errors.price}
        />
        {askShares && (
          <TextField
            label="Shares bought"
            value={shares}
            onChange={setShares}
            decimal={false}
            error={errors.shares}
          />
        )}
      </form>
      <TradeCosts costs={costs} onChange={setCosts} />
      <div className="flex flex-wrap gap-2">
        <Button type="submit" form={formId} disabled={busy}>
          Save
        </Button>
        <Button variant="ghost" onClick={onCancel}>
          Cancel
        </Button>
      </div>
    </div>
  )
}

/**
 * Was it bought? Yes, Partly or No after the entry session, or "I did buy it"
 * when the rule found that the price never came down to the limit.
 */
export function BoughtQuestion({
  trade,
  advice,
  perSek,
}: {
  trade: Trade
  advice: Advice
  perSek: number
}) {
  const [answer, setAnswer] = useState<Answer | null>(null)

  if (answer)
    return (
      <BoughtForm
        trade={trade}
        answer={answer}
        rulePrice={advice.price}
        perSek={perSek}
        onCancel={() => setAnswer(null)}
      />
    )
  if (advice.kind === 'not_filled')
    return (
      <Button
        variant="secondary"
        onClick={() => setAnswer('did_buy')}
        className="self-start"
      >
        I did buy it
      </Button>
    )
  return (
    <div className="flex flex-wrap gap-2">
      <Button onClick={() => setAnswer('yes')}>Yes</Button>
      <Button variant="secondary" onClick={() => setAnswer('partly')}>
        Partly
      </Button>
      <Button
        variant="secondary"
        onClick={() => void updateTrade(trade.id, { status: 'not_filled' })}
      >
        No
      </Button>
    </div>
  )
}
