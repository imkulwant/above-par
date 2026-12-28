import { useId, type Ref } from 'react'

export interface TextFieldProps {
  label: string
  hint?: string
  value: string
  onChange: (value: string) => void
  error?: string
  /** Opens the number keyboard with a decimal mark on a phone. */
  decimal?: boolean
  inputRef?: Ref<HTMLInputElement>
}

/** A labelled text field with an optional hint and an error linked to it. */
export function TextField({
  label,
  hint,
  value,
  onChange,
  error,
  decimal = true,
  inputRef,
}: TextFieldProps) {
  const id = useId()
  const described = [hint && `${id}-hint`, error && `${id}-error`]
    .filter(Boolean)
    .join(' ')
  return (
    <div className="flex flex-col gap-1">
      <label htmlFor={id} className="font-semibold">
        {label}
      </label>
      {hint && (
        <p id={`${id}-hint`} className="text-sm text-muted">
          {hint}
        </p>
      )}
      <input
        id={id}
        ref={inputRef}
        type="text"
        inputMode={decimal ? 'decimal' : 'numeric'}
        autoComplete="off"
        value={value}
        onChange={(event) => onChange(event.target.value)}
        aria-invalid={error ? true : undefined}
        aria-describedby={described || undefined}
        className="tap-target rounded-control border border-border bg-bg px-3 text-text tabular-nums aria-invalid:border-danger"
      />
      {error && (
        <p id={`${id}-error`} className="text-sm text-danger">
          {error}
        </p>
      )}
    </div>
  )
}
