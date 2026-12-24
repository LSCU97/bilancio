import { addDays, parts } from './dates'
import { fmt } from './money'
import type { Recurring } from './types'

const esc = (s: string) => s.replace(/\\/g, '\\\\').replace(/;/g, '\\;').replace(/,/g, '\\,').replace(/\r?\n/g, '\\n')
const fold = (line: string) => {
  // RFC 5545: al massimo 75 byte per riga.
  const out: string[] = []
  let cur = '', size = 0
  for (const ch of line) {
    const n = new TextEncoder().encode(ch).length
    if (size + n > 74) { out.push(cur); cur = ' '; size = 1 }
    cur += ch; size += n
  }
  return [...out, cur].join('\r\n')
}
const d8 = (d: string) => d.replace(/-/g, '')
function rrule(r: Recurring, first: string) {
  if (r.freq === 'once') return []
  const until = r.end ? `;UNTIL=${d8(r.end)}` : ''
  if (r.freq === 'w1') return [`RRULE:FREQ=WEEKLY${until}`]
  const day = parts(first)[2], start = parts(r.start)[2], n = Number(r.freq.slice(1))
  // Il 29, 30 e 31 non esistono in tutti i mesi: si prende l'ultimo giorno utile.
  const by = start > 28 ? `;BYMONTHDAY=${Array.from({ length: start - 27 }, (_, i) => 28 + i).join(',')};BYSETPOS=-1` : `;BYMONTHDAY=${day}`
  return [`RRULE:FREQ=MONTHLY;INTERVAL=${n}${by}${until}`]
}
/** `first` è la prossima scadenza di ciascuna voce. L'avviso scatta alle 9 del giorno prima. */
export function toICS(items: { rec: Recurring; first: string }[], stamp: Date): string {
  const ts = stamp.toISOString().replace(/[-:]|\.\d+/g, '')
  return ['BEGIN:VCALENDAR', 'VERSION:2.0', 'PRODID:-//Bilancio//Scadenze//IT', 'CALSCALE:GREGORIAN',
    ...items.flatMap(({ rec, first }) => [
      'BEGIN:VEVENT', `UID:${rec.id}@bilancio`, `DTSTAMP:${ts}`,
      `DTSTART;VALUE=DATE:${d8(first)}`, `DTEND;VALUE=DATE:${d8(addDays(first, 1))}`, ...rrule(rec, first),
      `SUMMARY:${esc(`${rec.name} (${fmt(rec.cents)})`)}`, 'TRANSP:TRANSPARENT',
      'BEGIN:VALARM', 'ACTION:DISPLAY', `DESCRIPTION:${esc(`Domani scade: ${rec.name}`)}`, 'TRIGGER:-PT15H', 'END:VALARM',
      'END:VEVENT']),
    'END:VCALENDAR'].map(fold).join('\r\n') + '\r\n'
}
