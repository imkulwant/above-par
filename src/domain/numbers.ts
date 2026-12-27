// Numbers typed by Kul: a comma or a point as the decimal mark, and spaces
// between thousands, as a Swedish keyboard writes them.

export type ParsedNumber =
  | { ok: true; value: number }
  | { ok: false; reason: 'empty' | 'format' | 'decimals' }

export const NUMBER_ERRORS: Record<'empty' | 'format' | 'decimals', string> = {
  empty: 'Enter a number.',
  format:
    'Use one decimal mark, and only a space between thousands. Example: 1 012,50',
  decimals: 'Too many decimals.',
}

// Digits, or 1 to 3 digits followed by groups of a space and 3 digits; then an
// optional decimal mark with digits. A space is U+0020, U+00A0 or U+202F.
const NUMBER = /^(\d+|\d{1,3}(?:[ \u00a0\u202f]\d{3})+)(?:[.,](\d+))?$/

export function parseNumber(text: string, maxDecimals: number): ParsedNumber {
  const trimmed = text.trim()
  if (trimmed === '') return { ok: false, reason: 'empty' }
  const match = NUMBER.exec(trimmed)
  if (!match) return { ok: false, reason: 'format' }
  const whole = match[1]!.replace(/[ \u00a0\u202f]/g, '')
  const decimals = match[2] ?? ''
  if (decimals.length > maxDecimals) return { ok: false, reason: 'decimals' }
  return { ok: true, value: Number(decimals ? `${whole}.${decimals}` : whole) }
}
