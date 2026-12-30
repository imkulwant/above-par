import { useState } from 'react'
import { updateTrade } from '../../data/repositories/trades'
import type { Advice } from '../../domain/advice'
import { formatMoney } from '../../domain/format'
import { roundToTick } from '../../domain/rule'
import type { Trade } from '../../domain/types'
import { Button } from '../../ui/Button'
import { BoughtQuestion } from './BoughtQuestion'

/** A stop order can trigger and not sell: its limit goes half an ATR below the stop. */
function stopLimit(t: Trade): string {
  const { stop, atr, tick } = t.plan
  return formatMoney(roundToTick(stop - atr / 2, tick, 'down'), 'INR', 2)
}

function StandingOrder({ trade }: { trade: Trade }) {
  return (
    <>
      <p className="text-sm">
        Your broker may need a signed DDPI, or the order is rejected.
      </p>
      <p className="text-sm">
        Choose a market order with price protection if your broker has it.
        Otherwise set the limit at {stopLimit(trade)}.
      </p>
      <Button
        variant="secondary"
        onClick={() => void updateTrade(trade.id, { exitsSetAt: Date.now() })}
        className="self-start"
      >
        I have set it
      </Button>
    </>
  )
}

function SoldQuestion({
  advice,
  onYes,
}: {
  advice: Advice
  onYes: () => void
}) {
  // No changes nothing stored: the question stays until it is answered Yes.
  const [no, setNo] = useState(false)
  return (
    <>
      <div className="flex flex-wrap gap-2">
        <Button onClick={onYes}>Yes</Button>
        <Button variant="secondary" onClick={() => setNo(true)}>
          No
        </Button>
      </div>
      {no && advice.ifNo && (
        <p role="status" className="font-semibold">
          {advice.ifNo}
        </p>
      )}
    </>
  )
}

/** What to do today, and the question that goes with it. */
export function AdviceCard({
  trade,
  advice,
  perSek,
  onSold,
}: {
  trade: Trade
  advice: Advice
  perSek: number
  /** Opens "I sold this" with the sale the advice saw. */
  onSold: () => void
}) {
  // "Not bought" from the rule leaves the trade ordered, so it can still be corrected.
  const asksBought =
    advice.asks === 'bought' ||
    (advice.kind === 'not_filled' && trade.status === 'ordered')
  return (
    <div className="flex flex-col gap-3">
      <p className="text-lg">{advice.text}</p>
      {advice.earnings && <p className="text-warning">{advice.earnings}</p>}
      {advice.asks === 'exits_set' && <StandingOrder trade={trade} />}
      {asksBought && (
        <BoughtQuestion trade={trade} advice={advice} perSek={perSek} />
      )}
      {advice.asks === 'sold' && (
        <SoldQuestion key={advice.kind} advice={advice} onYes={onSold} />
      )}
    </div>
  )
}
