import { useRef, useState, type FormEvent } from 'react'
import {
  COST_FIELDS,
  INDIA_STANDARD,
  readCostDraft,
  type CostDraft,
  type CostKey,
  type CostSettings,
} from '../../domain/costs'
import { formatDayWithYear } from '../../domain/format'
import { Button } from '../../ui/Button'
import { Choice } from '../../ui/Choice'
import { TextField } from '../../ui/TextField'

const EMPTY_DRAFT = {
  ...Object.fromEntries(COST_FIELDS.map((f) => [f.key, ''])),
  feeCurrency: 'trade',
} as CostDraft

const INDIA_KEYS = ['feeTaxPct', 'buyPct', 'sellPct', 'sellFixed'] as const

/** Every cost field, empty until Kul fills it: a wrong guess would make every chance wrong. */
export function CostForm({
  initial,
  submitLabel,
  onSubmit,
}: {
  initial: CostDraft | null
  submitLabel: string
  onSubmit: (costs: CostSettings) => Promise<void>
}) {
  const [draft, setDraft] = useState<CostDraft>(initial ?? EMPTY_DRAFT)
  const [errors, setErrors] = useState<Partial<Record<CostKey, string>>>({})
  const [indiaFilled, setIndiaFilled] = useState(false)
  const [busy, setBusy] = useState(false)
  const inputs = useRef(new Map<CostKey, HTMLInputElement>())

  const set = (key: CostKey, value: string) =>
    setDraft((d) => ({ ...d, [key]: value }))

  function fillIndia() {
    setDraft((d) => {
      const next = { ...d }
      for (const key of INDIA_KEYS) next[key] = String(INDIA_STANDARD[key])
      return next
    })
    setIndiaFilled(true)
  }

  function fillZeros() {
    setDraft((d) => {
      const next = { ...d }
      for (const { key } of COST_FIELDS)
        if (next[key].trim() === '') next[key] = '0'
      return next
    })
  }

  async function submit(event: FormEvent) {
    event.preventDefault()
    const result = readCostDraft(draft)
    if (!result.ok) {
      setErrors(result.errors)
      const first = COST_FIELDS.find((f) => result.errors[f.key])
      if (first) inputs.current.get(first.key)?.focus()
      return
    }
    setErrors({})
    setBusy(true)
    try {
      await onSubmit(result.costs)
    } finally {
      setBusy(false)
    }
  }

  return (
    <form
      noValidate
      onSubmit={(event) => void submit(event)}
      className="flex max-w-xl flex-col gap-4"
    >
      <p className="font-semibold">
        Enter 0 for anything your broker does not charge.
      </p>
      <div className="flex flex-wrap gap-2">
        <Button variant="secondary" onClick={fillIndia}>
          Fill in India&apos;s standard charges
        </Button>
        <Button variant="secondary" onClick={fillZeros}>
          Set empty fields to 0
        </Button>
      </div>
      {indiaFilled && (
        <p role="status" className="text-muted">
          Checked on {formatDayWithYear(INDIA_STANDARD.checkedOn)}. You can
          change them.
        </p>
      )}
      <div className="flex flex-col gap-3 rounded-card bg-surface p-4">
        {COST_FIELDS.map((field) => (
          <TextField
            key={field.key}
            label={field.label}
            hint={field.hint}
            value={draft[field.key]}
            onChange={(value) => set(field.key, value)}
            error={errors[field.key]}
            inputRef={(element) => {
              if (element) inputs.current.set(field.key, element)
              else inputs.current.delete(field.key)
            }}
          />
        ))}
        <Choice
          label="Currency of the fixed commissions"
          options={[
            { value: 'trade', label: "The trade's own" },
            { value: 'SEK', label: 'Kronor' },
          ]}
          value={draft.feeCurrency}
          onChange={(feeCurrency) => setDraft((d) => ({ ...d, feeCurrency }))}
        />
      </div>
      <p className="text-sm text-muted">
        Income tax and yearly account fees are not included.
      </p>
      <p className="text-sm text-muted">
        Ask your broker for a signed DDPI, or your sell orders can be rejected.
      </p>
      <Button type="submit" disabled={busy} aria-busy={busy}>
        {submitLabel}
      </Button>
    </form>
  )
}
