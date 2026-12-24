const eur = new Intl.NumberFormat('it-IT', { style: 'currency', currency: 'EUR', useGrouping: 'always' } as Intl.NumberFormatOptions)
const eur0 = new Intl.NumberFormat('it-IT', { style: 'currency', currency: 'EUR', maximumFractionDigits: 0, useGrouping: 'always' } as Intl.NumberFormatOptions)

export const fmt = (cents: number) => eur.format(cents / 100).replace(/^-/, '−')
export const fmt0 = (cents: number) => eur0.format(Math.round(cents / 100) || 0).replace(/^-/, '−')
export const fmtSigned = (cents: number) => (cents > 0 ? '+' : '') + fmt(cents)
/** Valore da rimettere in un campo di testo: 1234,5 -> "1234,50" */
export const toInput = (cents: number) => (cents / 100).toFixed(2).replace('.', ',')

/** Legge importi scritti all'italiana o all'inglese. Restituisce centesimi, o null se non è un importo. */
export function parseMoney(input: string | number | null | undefined): number | null {
  if (typeof input === 'number') return Number.isFinite(input) ? Math.round(input * 100) : null
  if (!input) return null
  let s = input.replace(/[\s\u00a0\u202f']/g, '').replace(/[−–]/g, '-').replace(/€|eur(o)?/gi, '')
  let neg = false
  if (/^\(.*\)$/.test(s)) { neg = true; s = s.slice(1, -1) }
  if (s.endsWith('-')) { neg = true; s = s.slice(0, -1) }
  if (s[0] === '-') { neg = !neg; s = s.slice(1) } else if (s[0] === '+') s = s.slice(1)
  if (!/^[\d.,]*\d[\d.,]*$/.test(s)) return null
  const comma = s.lastIndexOf(','), dot = s.lastIndexOf('.')
  let dec = -1
  if (comma >= 0 && dot >= 0) dec = Math.max(comma, dot)
  else if (comma >= 0) dec = s.indexOf(',') === comma ? comma : -1
  else if (dot >= 0) dec = s.indexOf('.') === dot && s.length - dot - 1 !== 3 ? dot : -1
  const whole = dec >= 0 ? s.slice(0, dec) : s, frac = dec >= 0 ? s.slice(dec + 1) : ''
  if (/[.,]/.test(frac) || !/^(\d*|\d{1,3}(\.\d{3})+|\d{1,3}(,\d{3})+)$/.test(whole)) return null
  const int = whole.replace(/[.,]/g, '')
  const cents = Math.round(Number(`${int || '0'}.${frac || '0'}`) * 100)
  if (!Number.isSafeInteger(cents)) return null
  return neg && cents ? -cents : cents
}
