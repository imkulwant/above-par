import { useState } from 'react'
import { costDraftOf, type CostSettings } from '../../domain/costs'
import { Button } from '../../ui/Button'
import { CostForm } from '../settings/CostForm'

/**
 * The costs saved with one trade, opened on demand. It sits outside any other
 * form, because the cost form is a form of its own.
 */
export function TradeCosts({
  costs,
  onChange,
}: {
  costs: CostSettings
  onChange: (costs: CostSettings) => void
}) {
  const [open, setOpen] = useState(false)
  return (
    <div className="flex flex-col gap-3">
      <Button
        variant="secondary"
        aria-expanded={open}
        onClick={() => setOpen(!open)}
        className="self-start"
      >
        Costs for this trade
      </Button>
      {open && (
        <>
          <p className="text-sm text-muted">
            A change applies to this trade only.
          </p>
          <CostForm
            initial={costDraftOf(costs)}
            submitLabel="Use these costs for this trade"
            onSubmit={async (next) => {
              onChange(next)
              setOpen(false)
            }}
          />
        </>
      )}
    </div>
  )
}
