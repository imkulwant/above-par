import { useId } from 'react'
import type { CompanyRow } from '../../domain/contract'

export const GRADE_SENTENCE =
  'This describes the company. It does not predict the next few weeks.'

const GRADES = [
  ['price', 'Price'],
  ['growth', 'Growth'],
  ['profitability', 'Profitability'],
  ['health', 'Health'],
  ['overall', 'Overall'],
] as const

/**
 * The four grades and the overall grade, as words and letters. The fixed
 * sentence goes wherever a grade is shown.
 */
export function GradeList({
  grades,
  group,
}: {
  grades: CompanyRow['grades']
  group: string
}) {
  const id = useId()
  return (
    <section
      aria-labelledby={id}
      className="flex flex-col gap-3 rounded-card bg-surface p-4"
    >
      <h2 id={id} className="font-semibold">
        Rating
      </h2>
      <p className="text-sm text-muted">
        Compared with {group}. A is the best fifth of them, E the weakest.
      </p>
      <ul className="grid grid-cols-1 gap-1 sm:grid-cols-2">
        {GRADES.map(([key, label]) => {
          const letter = grades[key]
          return (
            <li
              key={key}
              className={letter ? 'font-semibold tabular-nums' : 'text-muted'}
            >
              {label}: {letter ?? 'Not enough data'}
            </li>
          )
        })}
      </ul>
      <p className="text-sm">{GRADE_SENTENCE}</p>
    </section>
  )
}
