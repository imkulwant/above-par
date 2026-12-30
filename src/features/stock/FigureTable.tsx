import { useId } from 'react'
import type { FigureGroup } from '../../domain/companyView'

/** One group of company figures, each with the period it covers. */
export function FigureTable({ group }: { group: FigureGroup }) {
  const id = useId()
  return (
    <section
      aria-labelledby={id}
      className="flex flex-col gap-2 rounded-card bg-surface p-4"
    >
      <h2 id={id} className="font-semibold">
        {group.title}
      </h2>
      <table aria-labelledby={id} className="w-full border-collapse">
        <thead className="sr-only">
          <tr>
            <th scope="col">Figure</th>
            <th scope="col">Value and period</th>
          </tr>
        </thead>
        <tbody>
          {group.lines.map((line) => (
            <tr
              key={line.key}
              className="border-t border-border first:border-t-0"
            >
              <th
                scope="row"
                className="py-2 pr-3 text-left align-top font-normal text-muted"
              >
                {line.label}
              </th>
              <td className="py-2 text-right align-top">
                <span
                  className={`tabular-nums ${line.period ? 'font-semibold' : 'text-muted'}`}
                >
                  {line.value}
                </span>
                {line.period && (
                  <span className="block text-sm text-muted">
                    {line.period}
                  </span>
                )}
              </td>
            </tr>
          ))}
        </tbody>
      </table>
    </section>
  )
}
