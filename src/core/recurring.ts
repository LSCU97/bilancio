import { addDays, addMonths, diffDays } from './dates'
import type { Freq, Recurring, Rec, Tx } from './types'

export const FREQ: Record<Freq, { label: string; months: number; days: number }> = {
  once: { label: 'Una volta sola', months: 0, days: 0 },
  w1: { label: 'Ogni settimana', months: 0, days: 7 },
  m1: { label: 'Ogni mese', months: 1, days: 30 },
  m2: { label: 'Ogni 2 mesi', months: 2, days: 60 },
  m3: { label: 'Ogni 3 mesi', months: 3, days: 91 },
  m6: { label: 'Ogni 6 mesi', months: 6, days: 182 },
  m12: { label: 'Ogni anno', months: 12, days: 365 },
}

export function occurrences(r: Recurring, until: string): string[] {
  const out: string[] = [], { months, days } = FREQ[r.freq]
  for (let k = 0; k < 5000; k++) {
    // Sempre a partire dalla prima data, così il 31 non "scivola" al 28 dopo febbraio.
    const d = k === 0 ? r.start : months ? addMonths(r.start, k * months) : addDays(r.start, k * days)
    if (d > until || (r.end && d > r.end)) break
    if (d >= r.activeFrom) out.push(d)
    if (r.freq === 'once') break
  }
  return out
}

/** Identico su ogni dispositivo: unendo due backup la stessa scadenza non si raddoppia. */
export const occId = (recId: string, date: string) => `rec_${recId}_${date}`
const occDate = (recId: string, txId: string) => txId.startsWith(`rec_${recId}_`) ? txId.slice(-10) : null

export function occTx(r: Recurring, date: string): Tx {
  return {
    id: occId(r.id, date), updatedAt: 0, type: r.type, cents: r.cents, date,
    accountId: r.accountId, categoryId: r.categoryId, note: r.name,
  }
}

export interface Due { rec: Recurring; date: string; days: number }
/** Scadenze non ancora registrate né saltate. `seen` contiene anche gli id eliminati. */
export function dueItems(recs: Recurring[], seen: Set<string>, today: string, horizon: number): Due[] {
  return recs.flatMap(rec => occurrences(rec, addDays(today, horizon))
    .filter(d => !seen.has(occId(rec.id, d)))
    .map(date => ({ rec, date, days: diffDays(today, date) })))
    .sort((a, b) => a.date < b.date ? -1 : a.date > b.date ? 1 : a.rec.name.localeCompare(b.rec.name))
}

/** Da quando contare le scadenze dopo la creazione o una modifica del calendario. */
export function activeFrom(next: Pick<Recurring, 'id' | 'freq' | 'start'>, old: Recurring | undefined, txs: Rec[], today: string): string {
  const max = (a: string, b: string) => a > b ? a : b
  if (!old) return next.freq === 'once' ? next.start : max(next.start, today)
  if (old.freq === next.freq && old.start === next.start) return old.activeFrom
  const last = txs.map(t => occDate(next.id, t.id)).filter(Boolean).sort().pop()
  if (last) return max(next.start, addDays(last, Math.max(1, Math.floor(FREQ[next.freq].days / 2))))
  return next.freq === 'once' ? next.start : max(next.start, old.activeFrom)
}

export const monthlyCost = (r: Recurring) => {
  const { months, days } = FREQ[r.freq]
  return months ? r.cents / months : days ? r.cents * 365 / 12 / days : 0
}
