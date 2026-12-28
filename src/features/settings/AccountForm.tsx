import { useRef, useState, type FormEvent } from 'react'
import { NUMBER_ERRORS, parseNumber } from '../../domain/numbers'
import type { SettingValues } from '../../domain/types'
import { Button } from '../../ui/Button'
import { Choice } from '../../ui/Choice'
import { TextField } from '../../ui/TextField'

type Account = NonNullable<SettingValues['account']>
type Limits = SettingValues['limits']
type Key = 'amount' | 'maxLossPct' | 'maxPositionPct' | 'maxOpenTrades'

const FIELDS: readonly {
  key: Key
  label: string
  hint?: string
  decimals: number
  max: number
}[] = [
  { key: 'amount', label: 'Amount', decimals: 2, max: 1e12 },
  {
    key: 'maxLossPct',
    label: 'Largest loss per trade, %',
    hint: 'Of the account.',
    decimals: 2,
    max: 100,
  },
  {
    key: 'maxPositionPct',
    label: 'Largest position, %',
    hint: 'Of the account.',
    decimals: 2,
    max: 100,
  },
  { key: 'maxOpenTrades', label: 'Most open trades', decimals: 0, max: 100 },
]

/** The account size in rupees or kronor, and the three limits. */
export function AccountForm({
  account,
  limits,
  submitLabel,
  onSubmit,
}: {
  account: Account | null
  limits: Limits
  submitLabel: string
  onSubmit: (account: Account, limits: Limits) => Promise<void>
}) {
  const [currency, setCurrency] = useState<Account['currency']>(
    account?.currency ?? 'INR',
  )
  const [draft, setDraft] = useState<Record<Key, string>>({
    amount: account ? String(account.amount) : '',
    maxLossPct: String(limits.maxLossPct),
    maxPositionPct: String(limits.maxPositionPct),
    maxOpenTrades: String(limits.maxOpenTrades),
  })
  const [errors, setErrors] = useState<Partial<Record<Key, string>>>({})
  const [busy, setBusy] = useState(false)
  const inputs = useRef(new Map<Key, HTMLInputElement>())

  async function submit(event: FormEvent) {
    event.preventDefault()
    const found: Partial<Record<Key, string>> = {}
    const values = {} as Record<Key, number>
    for (const field of FIELDS) {
      const parsed = parseNumber(draft[field.key], field.decimals)
      if (!parsed.ok) found[field.key] = NUMBER_ERRORS[parsed.reason]
      else if (parsed.value <= 0) found[field.key] = 'Enter a number above 0.'
      else if (parsed.value > field.max)
        found[field.key] = `Enter at most ${field.max}.`
      else values[field.key] = parsed.value
    }
    setErrors(found)
    const first = FIELDS.find((f) => found[f.key])
    if (first) {
      inputs.current.get(first.key)?.focus()
      return
    }
    setBusy(true)
    try {
      await onSubmit(
        { amount: values.amount, currency },
        {
          maxLossPct: values.maxLossPct,
          maxPositionPct: values.maxPositionPct,
          maxOpenTrades: values.maxOpenTrades,
        },
      )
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
      <div className="flex flex-col gap-3 rounded-card bg-surface p-4">
        <Choice
          label="Currency"
          options={[
            { value: 'INR', label: 'Rupees' },
            { value: 'SEK', label: 'Kronor' },
          ]}
          value={currency}
          onChange={setCurrency}
        />
        {FIELDS.map((field) => (
          <TextField
            key={field.key}
            label={field.label}
            hint={field.hint}
            decimal={field.decimals > 0}
            value={draft[field.key]}
            onChange={(value) =>
              setDraft((d) => ({ ...d, [field.key]: value }))
            }
            error={errors[field.key]}
            inputRef={(element) => {
              if (element) inputs.current.set(field.key, element)
              else inputs.current.delete(field.key)
            }}
          />
        ))}
      </div>
      <Button type="submit" disabled={busy} aria-busy={busy}>
        {submitLabel}
      </Button>
    </form>
  )
}
