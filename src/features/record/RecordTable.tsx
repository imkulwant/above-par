import { useId } from 'react'
import { formatMonth, formatPercent, formatR } from '../../domain/format'
import {
  MIN_CLOSED,
  SIDE_COST,
  type RecordLine,
  type RecordView,
} from '../../domain/trackRecord'

/** "0.15% cost per side", from the cost the sums use. */
export const COST_TEXT = `${(SIDE_COST * 100).toFixed(2)}% cost per side`

const trades = (n: number) => `${n} closed trade${n === 1 ? '' : 's'}`

/**
 * Every closed plan of one holding time: the chance that was published, par
 * beside it, and what happened. Below 30 closed plans no rate is shown.
 */
export function RecordTable({ view }: { view: RecordView }) {
  const id = useId()
  const { total, months, counts } = view
  return (
    <section
      aria-labelledby={id}
      className="flex flex-col gap-3 rounded-card bg-surface p-4"
    >
      <h2 id={id} className="font-semibold">
        All closed trades
      </h2>
      {total.enough ? (
        <>
          <p className="text-2xl font-bold tabular-nums">
            {trades(total.closed)}
          </p>
          <ul className="flex flex-col gap-1 tabular-nums">
            <li>Predicted {formatPercent(total.predicted)}</li>
            <li>Par {formatPercent(total.par)}</li>
            <li className="font-semibold">
              Made a profit {formatPercent(total.actual)}
            </li>
          </ul>
          <p className="tabular-nums">
            Average {formatR(total.averageR)} after {COST_TEXT}
          </p>
        </>
      ) : (
        <p className="tabular-nums">
          {total.closed} of {MIN_CLOSED} closed trades. Too early to say.
        </p>
      )}
      <p className="text-sm text-muted">
        Not closed yet: {counts.waiting} waiting, {counts.open} open. Left out:{' '}
        {counts.notFilled} not filled, {counts.paused} paused, {counts.void}{' '}
        void.
      </p>
      {months.length > 0 && <MonthTable months={months} />}
    </section>
  )
}

function MonthTable({ months }: { months: RecordLine[] }) {
  const id = useId()
  return (
    <>
      <h3 id={id} className="text-sm text-muted">
        By month
      </h3>
      {/* With large text the table is wider than a phone. It scrolls on its
          own then, and the screen does not. */}
      <div className="overflow-x-auto">
        <table aria-labelledby={id} className="w-full border-collapse">
          <thead className="sr-only">
            <tr>
              <th scope="col">Month of the signal</th>
              <th scope="col">Closed trades</th>
              <th scope="col">Result</th>
            </tr>
          </thead>
          <tbody>
            {months.map((line) => (
              <tr
                key={line.month}
                className="border-t border-border first:border-t-0"
              >
                <th
                  scope="row"
                  className="py-2 pr-3 text-left align-top font-normal"
                >
                  {formatMonth(line.month!)}
                </th>
                <td className="py-2 pr-3 align-top tabular-nums">
                  {trades(line.closed)}
                </td>
                <td className="py-2 text-right align-top tabular-nums">
                  {line.enough ? (
                    <>
                      Made a profit {formatPercent(line.actual)}, predicted{' '}
                      {formatPercent(line.predicted)}, par{' '}
                      {formatPercent(line.par)}, average{' '}
                      {formatR(line.averageR)}
                    </>
                  ) : (
                    <span className="text-muted">Too few to say</span>
                  )}
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </>
  )
}
