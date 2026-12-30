import type { LocalDate } from './types.ts'

const MONTHS = [
  'Jan',
  'Feb',
  'Mar',
  'Apr',
  'May',
  'Jun',
  'Jul',
  'Aug',
  'Sep',
  'Oct',
  'Nov',
  'Dec',
]

const MONTH_NAMES = [
  'January',
  'February',
  'March',
  'April',
  'May',
  'June',
  'July',
  'August',
  'September',
  'October',
  'November',
  'December',
]

/** A month of the record, `YYYY-MM`, spelled out: "January 2027". */
export function formatMonth(month: string): string {
  const [year, number] = month.split('-').map(Number) as [number, number]
  return `${MONTH_NAMES[number - 1]} ${year}`
}

/** A day with its year: "9 Nov 2026". Spelled out so it never depends on the device's locale. */
export function formatDayWithYear(date: LocalDate): string {
  const [year, month, day] = date.split('-').map(Number) as [
    number,
    number,
    number,
  ]
  return `${day} ${MONTHS[month - 1]} ${year}`
}

/** A size in bytes, as KB, MB or GB with one decimal: 1.5 MB. */
export function formatBytes(bytes: number): string {
  if (bytes < 1024) return `${Math.max(0, Math.round(bytes))} B`
  const units = ['KB', 'MB', 'GB', 'TB']
  let value = bytes / 1024
  let unit = 0
  while (value >= 1024 && unit < units.length - 1) {
    value /= 1024
    unit++
  }
  return `${value.toFixed(1)} ${units[unit]}`
}

const WEEKDAYS = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat']

/** A day with its weekday: "Thu 24 Dec". Read from the text, so no time zone can shift it. */
export function formatDay(date: LocalDate): string {
  const [year, month, day] = date.split('-').map(Number) as [
    number,
    number,
    number,
  ]
  const weekday = new Date(Date.UTC(year, month - 1, day)).getUTCDay()
  return `${WEEKDAYS[weekday]} ${day} ${MONTHS[month - 1]}`
}

const MINUS = '\u2212'

const WHOLE = new Intl.NumberFormat('en-GB', { maximumFractionDigits: 0 })
const CENTS = new Intl.NumberFormat('en-GB', {
  minimumFractionDigits: 2,
  maximumFractionDigits: 2,
})

/** The sign and the digits apart, so a currency sign can go between them. */
function signAndDigits(value: number, decimals: 0 | 2): [string, string] {
  const step = decimals === 2 ? 100 : 1
  const rounded = Math.round(Math.abs(value) * step) / step
  const text = (decimals === 2 ? CENTS : WHOLE).format(rounded)
  return [value < 0 && rounded > 0 ? MINUS : '', text]
}

/** A plain number, such as an index: 23,456.70. No minus on a value that rounds to 0. */
export function formatNumber(value: number, decimals: 0 | 2 = 0): string {
  const [sign, text] = signAndDigits(value, decimals)
  return `${sign}${text}`
}

/** Money in rupees or kronor: ₹62,000, 5,400 kr, −₹3,250. No minus on a sum that rounds to 0. */
export function formatMoney(
  amount: number,
  currency: 'INR' | 'SEK',
  decimals: 0 | 2 = 0,
): string {
  const [sign, text] = signAndDigits(amount, decimals)
  return currency === 'INR' ? `${sign}₹${text}` : `${sign}${text} kr`
}

/** Whole rupees with a sign when above 0: +₹4,619, −₹4,996, ₹0. */
export function formatSignedMoney(amount: number): string {
  const text = formatMoney(amount, 'INR')
  return amount > 0 && text !== '₹0' ? `+${text}` : text
}

/** A chance as a whole percentage: 0.4738 -> 47%. */
export function formatPercent(chance: number): string {
  return `${Math.round(chance * 100)}%`
}

/** A result in R with two decimals and a sign: +0.08R, −0.05R, 0.00R. */
export function formatR(r: number): string {
  const rounded = Math.round(Math.abs(r) * 100) / 100
  const sign = rounded === 0 ? '' : r < 0 ? MINUS : '+'
  return `${sign}${rounded.toFixed(2)}R`
}

const CRORE = 10_000_000

/** Rupees in crore, whole from 100 crore: 873_050_000_000 -> ₹87,305 crore. */
export function formatCrore(rupees: number): string {
  const crore = rupees / CRORE
  return `${formatMoney(crore, 'INR', Math.abs(crore) >= 100 || crore === 0 ? 0 : 2)} crore`
}

/** A share or a change with one decimal: 0.0865 -> 8.7%, −0.0344 -> −3.4%. */
export function formatPercentage(value: number): string {
  const tenths = Math.round(Math.abs(value) * 1000) / 10
  return `${value < 0 && tenths > 0 ? MINUS : ''}${tenths.toFixed(1)}%`
}

/** A ratio with two decimals: 2.1856 -> 2.19. */
export function formatRatio(value: number): string {
  const rounded = Math.round(Math.abs(value) * 100) / 100
  return `${value < 0 && rounded > 0 ? MINUS : ''}${rounded.toFixed(2)}`
}
