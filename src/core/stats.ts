import { monthOf } from './dates'
import type { Account, Tx } from './types'

export function balance(a: Account, txs: Tx[], today: string): number {
  let b = a.opening
  for (const t of txs) {
    if (t.date > today || t.date < a.openingDate) continue
    if (t.accountId === a.id) b += t.type === 'in' ? t.cents : -t.cents
    if (t.type === 'transfer' && t.toAccountId === a.id) b += t.cents
  }
  return b
}
export interface Totals { in: number; out: number }
/** I giroconti tra conti propri non sono né entrate né uscite; i movimenti futuri non contano ancora. */
export function totals(txs: Tx[], today: string): Totals {
  const r = { in: 0, out: 0 }
  for (const t of txs) if (t.type !== 'transfer' && t.date <= today) r[t.type] += t.cents
  return r
}
export function byMonth(txs: Tx[], months: string[], today: string) {
  const map = new Map(months.map(m => [m, { month: m, in: 0, out: 0 }]))
  for (const t of txs) {
    const row = map.get(monthOf(t.date))
    if (row && t.type !== 'transfer' && t.date <= today) row[t.type] += t.cents
  }
  return [...map.values()]
}
export function byCategory(txs: Tx[], month: string, type: 'in' | 'out', today: string) {
  const map = new Map<string, number>()
  for (const t of txs) if (t.type === type && t.date <= today && monthOf(t.date) === month)
    map.set(t.categoryId ?? '', (map.get(t.categoryId ?? '') ?? 0) + t.cents)
  return [...map].map(([id, cents]) => ({ id, cents })).sort((a, b) => b.cents - a.cents)
}
