import { useId, type ReactNode } from 'react'
import { formatMoney, formatR } from '../../domain/format'
import type { PlanView } from '../../domain/planView'

/** Rupees with a sign when above 0: +₹4,619, −₹4,996, ₹0. */
function signed(amount: number): string {
  const text = formatMoney(amount, 'INR')
  return amount > 0 && text !== '₹0' ? `+${text}` : text
}

/** The same amount in kronor, without a sign: the rupees beside it carry it. */
const kronor = (rupees: number, perSek: number) =>
  formatMoney(Math.abs(rupees) / perSek, 'SEK')

function Figure({ label, children }: { label: string; children: ReactNode }) {
  return (
    <div className="flex justify-between gap-4 py-1">
      <dt className="text-muted">{label}</dt>{' '}
      <dd className="text-right tabular-nums">{children}</dd>
    </div>
  )
}

function Block({ title, children }: { title: string; children: ReactNode }) {
  const id = useId()
  return (
    <section aria-labelledby={id} className="flex flex-col gap-1">
      <h2 id={id} className="font-semibold">
        {title}
      </h2>
      <dl className="flex flex-col divide-y divide-border">{children}</dl>
    </section>
  )
}

/** What the plan costs, and what it gains or loses after those costs. */
export function PlanFigures({
  view,
  perSek,
}: {
  view: PlanView
  perSek: number
}) {
  const { costs } = view
  return (
    <>
      <Block title="Costs">
        <Figure label="To buy">{formatMoney(costs.buy, 'INR')}</Figure>
        <Figure label="To sell">{formatMoney(costs.sell, 'INR')}</Figure>
        {costs.custody > 0 && (
          <Figure label="Custody">{formatMoney(costs.custody, 'INR')}</Figure>
        )}
        <Figure label="In all">
          {formatMoney(costs.total, 'INR')}, or {kronor(costs.total, perSek)}
        </Figure>
        <Figure label="Break-even">
          {formatMoney(view.breakEven, 'INR', 2)}
        </Figure>
      </Block>
      <Block title="Result after costs">
        <Figure label="If the target is reached">
          {signed(view.gainAtTarget)}, or {kronor(view.gainAtTarget, perSek)}
        </Figure>
        <Figure label="If the stop is reached">
          {signed(-view.lossAtStop)}, or {kronor(view.lossAtStop, perSek)}
        </Figure>
        <Figure label="On average">
          {signed(view.averageResult)}, or {kronor(view.averageResult, perSek)}{' '}
          ({formatR(view.chance.avgR)})
        </Figure>
      </Block>
    </>
  )
}
