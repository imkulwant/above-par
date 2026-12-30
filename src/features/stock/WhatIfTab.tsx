import { useState } from 'react'
import type { Hold, LatestRow, MarketInfo } from '../../domain/contract'
import { costDraftOf, type CostSettings } from '../../domain/costs'
import { formatMoney } from '../../domain/format'
import { NUMBER_ERRORS, parseNumber } from '../../domain/numbers'
import { planView, type PlanInputs } from '../../domain/planView'
import { Button } from '../../ui/Button'
import { TextField } from '../../ui/TextField'
import { CostForm } from '../settings/CostForm'
import { HoldSwitch } from '../today/HoldSwitch'
import { ChanceCard } from './ChanceCard'
import { PlanFigures } from './PlanFigures'
import { planSentence } from './PlanTab'

/** The whole shares an amount buys at the highest price. The small margin keeps 24,300 / 1,012.50 at 24. */
const sharesFor = (amount: number, limit: number) =>
  Math.floor(amount / limit + 1e-9)

interface WhatIfProps {
  row: LatestRow
  market: MarketInfo
  inputs: PlanInputs
  /** The shares of the plan, which the amount starts from. */
  planShares: number
  onStartAgain: () => void
}

function WhatIf({
  row,
  market,
  inputs,
  planShares,
  onStartAgain,
}: WhatIfProps) {
  // Rounded up, so the amount still buys the plan's shares.
  const [amount, setAmount] = useState(() =>
    String(Math.ceil(planShares * row.limit)),
  )
  const [hold, setHold] = useState<Hold>(inputs.hold)
  const [costs, setCosts] = useState<CostSettings>(inputs.costs)
  const [costsOpen, setCostsOpen] = useState(false)

  const parsed = parseNumber(amount, 2)
  const bought = parsed.ok ? sharesFor(parsed.value, row.limit) : 0
  // Below one share, the figures are for one share.
  const view = planView(
    row,
    market,
    { ...inputs, hold, costs },
    Math.max(1, bought),
  )

  return (
    <div className="flex flex-col gap-5">
      <p className="text-sm text-muted">
        Nothing here is saved. Change the amount, the holding time or the costs
        to see what they do.
      </p>
      <div className="flex flex-col gap-1">
        <TextField
          label="Amount"
          hint="In rupees, at the highest price."
          value={amount}
          onChange={setAmount}
          error={parsed.ok ? undefined : NUMBER_ERRORS[parsed.reason]}
        />
        {parsed.ok && (
          <p className="tabular-nums">
            {bought === 0
              ? `One share costs ${formatMoney(row.limit, 'INR', 2)}.`
              : `${bought} ${bought === 1 ? 'share' : 'shares'}, ${formatMoney(bought * row.limit, 'INR')}`}
          </p>
        )}
      </div>
      <HoldSwitch value={hold} onChange={setHold} />
      <div className="flex flex-col gap-3">
        <Button
          variant="secondary"
          aria-expanded={costsOpen}
          onClick={() => setCostsOpen(!costsOpen)}
        >
          Costs
        </Button>
        {costsOpen && (
          <CostForm
            initial={costDraftOf(costs)}
            submitLabel="Use these costs"
            onSubmit={async (next) => setCosts(next)}
          />
        )}
      </div>
      {parsed.ok && (
        <>
          <ChanceCard view={view} />
          <div className="flex flex-col gap-1">
            <p className="text-lg">{planSentence(view, market)}</p>
            <p className="text-sm text-muted">
              The stop and target are fixed, because the chances are only tested
              for this rule.
            </p>
          </div>
          <PlanFigures view={view} perSek={market.perSek} />
        </>
      )}
      <Button variant="ghost" onClick={onStartAgain}>
        Start again
      </Button>
    </div>
  )
}

/**
 * The plan with another amount, holding time or costs. Nothing is stored:
 * "Start again", another tab or another screen brings back the plan.
 */
export function WhatIfTab(props: Omit<WhatIfProps, 'onStartAgain'>) {
  const [round, setRound] = useState(0)
  return (
    <WhatIf key={round} {...props} onStartAgain={() => setRound(round + 1)} />
  )
}
