import { useId } from 'react'
import type { Hold } from '../../domain/contract'
import { HOLD_OPTIONS } from '../settings/holds'

export interface HoldSwitchProps {
  value: Hold
  onChange: (hold: Hold) => void
}

/**
 * The five holding times side by side. Radio buttons, so the arrow keys move
 * between them. Each button is transparent and covers its whole segment, so
 * a tap anywhere on it reaches the button itself.
 */
export function HoldSwitch({ value, onChange }: HoldSwitchProps) {
  const id = useId()
  return (
    <div role="radiogroup" aria-labelledby={id} className="flex flex-col gap-1">
      <p id={id} className="text-sm text-muted">
        Holding time
      </p>
      <div className="grid grid-cols-5 gap-1 rounded-control bg-surface p-1">
        {HOLD_OPTIONS.map((option) => (
          <label
            key={option.value}
            className="tap-target relative flex items-center justify-center rounded-lg px-1 text-center text-sm font-medium whitespace-nowrap has-checked:bg-accent has-checked:text-on-accent has-focus-visible:outline-2 has-focus-visible:outline-offset-1 has-focus-visible:outline-accent-fg"
          >
            <input
              type="radio"
              name={id}
              checked={option.value === value}
              onChange={() => onChange(option.value)}
              className="absolute inset-0 m-0 cursor-pointer appearance-none rounded-lg opacity-0"
            />
            {option.label}
          </label>
        ))}
      </div>
    </div>
  )
}
