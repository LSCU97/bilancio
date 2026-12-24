// Le date sono stringhe locali 'AAAA-MM-GG': niente fusi orari, si confrontano come testo.
const pad = (n: number) => String(n).padStart(2, '0')
export const iso = (y: number, m: number, d: number) => `${String(y).padStart(4, '0')}-${pad(m)}-${pad(d)}`
export const todayISO = (now = new Date()) => iso(now.getFullYear(), now.getMonth() + 1, now.getDate())
export const parts = (d: string) => d.split('-').map(Number) as [number, number, number]
export const daysInMonth = (y: number, m: number) => new Date(Date.UTC(y, m, 0)).getUTCDate()
const utc = (d: string) => { const [y, m, day] = parts(d); return Date.UTC(y, m - 1, day) }
export const addDays = (d: string, n: number) => {
  const t = new Date(utc(d) + n * 864e5)
  return iso(t.getUTCFullYear(), t.getUTCMonth() + 1, t.getUTCDate())
}
export const diffDays = (a: string, b: string) => Math.round((utc(b) - utc(a)) / 864e5)
/** Il 31 gennaio + 1 mese è il 28 (o 29) febbraio, + 2 mesi torna al 31 marzo. */
export const addMonths = (d: string, n: number) => {
  const [y, m, day] = parts(d)
  const i = y * 12 + (m - 1) + n, ny = Math.floor(i / 12), nm = (i % 12) + 1
  return iso(ny, nm, Math.min(day, daysInMonth(ny, nm)))
}
export const monthOf = (d: string) => d.slice(0, 7)
export const shiftMonth = (m: string, n: number) => monthOf(addMonths(m + '-01', n))
export const isISO = (s: string) => {
  if (!/^\d{4}-\d\d-\d\d$/.test(s)) return false
  const [y, m, d] = parts(s)
  return m >= 1 && m <= 12 && d >= 1 && d <= daysInMonth(y, m)
}
const f = (o: Intl.DateTimeFormatOptions) => new Intl.DateTimeFormat('it-IT', { ...o, timeZone: 'UTC' })
const long = f({ weekday: 'long', day: 'numeric', month: 'long' }), longY = f({ weekday: 'long', day: 'numeric', month: 'long', year: 'numeric' })
const short = f({ day: 'numeric', month: 'short' }), shortY = f({ day: 'numeric', month: 'short', year: 'numeric' })
const my = f({ month: 'long', year: 'numeric' }), ms = f({ month: 'short' })
export const cap = (s: string) => s.charAt(0).toUpperCase() + s.slice(1)
export const dayLabel = (d: string, today: string) =>
  d === today ? 'Oggi' : d === addDays(today, -1) ? 'Ieri' : d === addDays(today, 1) ? 'Domani'
    : cap((d.slice(0, 4) === today.slice(0, 4) ? long : longY).format(utc(d)))
export const shortDate = (d: string, today = '') => (d.slice(0, 4) === today.slice(0, 4) ? short : shortY).format(utc(d))
export const monthLabel = (m: string) => cap(my.format(utc(m + '-01')))
export const monthShort = (m: string) => ms.format(utc(m + '-01'))

const MESI = ['gen', 'feb', 'mar', 'apr', 'mag', 'giu', 'lug', 'ago', 'set', 'ott', 'nov', 'dic']
/** Data di un estratto conto: 31/12/2026, 31-12-26, 31.12.2026, 2026-12-31, 31 dic 2026. */
export function parseDate(v: string | number | null | undefined): string | null {
  if (typeof v !== 'string') return null
  const s = v.trim().toLowerCase()
  let m = s.match(/^(\d{4})[-/.](\d{1,2})[-/.](\d{1,2})(?!\d)/), r: string | null = null
  if (m) r = iso(+m[1], +m[2], +m[3])
  else if ((m = s.match(/^(\d{1,2})[-/. ](\d{1,2})[-/. ](\d{4}|\d{2})(?!\d)/))) r = iso(+m[3] < 100 ? 2000 + +m[3] : +m[3], +m[2], +m[1])
  else if ((m = s.match(/^(\d{1,2})[-/. ]([a-z]{3})[a-z]*[-/. ]+(\d{4}|\d{2})(?!\d)/)) && MESI.includes(m[2]))
    r = iso(+m[3] < 100 ? 2000 + +m[3] : +m[3], MESI.indexOf(m[2]) + 1, +m[1])
  return r && isISO(r) ? r : null
}
