import { diffDays, parseDate } from './dates'
import { parseMoney } from './money'
import type { Cell, Grid } from './table'
import type { Category, Tx } from './types'

export interface Mapping { header: number; date: number; desc: number; amount: number; debit: number; credit: number; invert: boolean }

const norm = (c: Cell | undefined) => String(c ?? '').toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '').replace(/[_\s]+/g, ' ').trim()
const find = (row: string[], ...res: RegExp[]) => {
  for (const re of res) { const i = row.findIndex(c => re.test(c)); if (i >= 0) return i }
  return -1
}

export function guessMapping(grid: Grid): Mapping {
  for (let i = 0; i < Math.min(grid.length, 40); i++) {
    const h = Array.from(grid[i], norm)
    const date = find(h, /^data (operazione|contabile|mov|reg)/, /^data(?!.*valuta)/, /^data/, /^date|contabilizzazione/)
    const debit = find(h, /^(addebit|uscit|dare\b|debit)/), credit = find(h, /^(accredit|entrat|avere\b|credit)/)
    const amount = find(h, /^importo/, /^(ammontare|amount|eur|euro)\b/, /importo/)
    if (date < 0 || (amount < 0 && (debit < 0 || credit < 0))) continue
    const desc = find(h, /^descrizione (completa|estesa)/, /^descrizione/, /^operazione/, /^causale/, /^(dettagli|description|note)/, /descrizione|causale/)
    const dual = debit >= 0 && credit >= 0
    return { header: i, date, desc, amount: dual ? -1 : amount, debit: dual ? debit : -1, credit: dual ? credit : -1, invert: false }
  }
  // Nessuna intestazione riconosciuta: si parte dalla prima riga che contiene una data.
  const first = grid.findIndex(r => r.some(c => parseDate(c)))
  const row = grid[first] ?? []
  const date = row.findIndex(c => parseDate(c))
  const amount = row.findIndex((c, i) => i !== date && !parseDate(c) && parseMoney(c) !== null)
  const desc = row.findIndex((c, i) => i !== date && i !== amount && typeof c === 'string' && parseMoney(c) === null && !parseDate(c))
  return { header: first - 1, date, desc, amount, debit: -1, credit: -1, invert: false }
}

/** Le colonne tra cui scegliere, con il nome dell'intestazione o un esempio. */
export function columns(grid: Grid, header: number): { i: number; label: string }[] {
  const n = Math.max(0, ...grid.slice(0, 60).map(r => r.length))
  return Array.from({ length: n }, (_, i) => {
    const name = header >= 0 ? grid[header]?.[i] : null
    const sample = grid.slice(Math.max(0, header + 1)).find(r => r[i] != null)?.[i]
    return { i, label: name != null ? String(name) : `Colonna ${i + 1}${sample != null ? ` (es. ${String(sample).slice(0, 24)})` : ''}`, used: name != null || sample != null }
  }).filter(c => c.used).map(({ i, label }) => ({ i, label }))
}

export interface Row { date: string; cents: number; desc: string }
export function extract(grid: Grid, m: Mapping): { rows: Row[]; skipped: number } {
  const rows: Row[] = []
  let skipped = 0
  for (const r of grid.slice(m.header + 1)) {
    const date = parseDate(r[m.date])
    let cents: number | null
    if (m.debit >= 0 || m.credit >= 0) cents = Math.abs(parseMoney(r[m.credit]) ?? 0) - Math.abs(parseMoney(r[m.debit]) ?? 0)
    else cents = parseMoney(r[m.amount])
    if (!date || !cents) { skipped++; continue }
    rows.push({ date, cents: m.invert ? -cents : cents, desc: String(r[m.desc] ?? '').replace(/\s+/g, ' ').trim() })
  }
  return { rows, skipped }
}

/** cyrb53: basta per dare a ogni riga della banca un identificativo stabile. */
function hash(s: string) {
  let a = 0xdeadbeef, b = 0x41c6ce57
  for (let i = 0; i < s.length; i++) {
    const c = s.charCodeAt(i)
    a = Math.imul(a ^ c, 2654435761); b = Math.imul(b ^ c, 1597334677)
  }
  a = Math.imul(a ^ (a >>> 16), 2246822507) ^ Math.imul(b ^ (b >>> 13), 3266489909)
  b = Math.imul(b ^ (b >>> 16), 2246822507) ^ Math.imul(a ^ (a >>> 13), 3266489909)
  return (4294967296 * (2097151 & b) + (a >>> 0)).toString(36)
}

const KEYWORDS: [RegExp, string][] = [
  [/stipendio|emolument|noipa|retribuz|salario/, 'cat_stipendio'],
  [/rimborso/, 'cat_rimborsi'],
  [/esselunga|conad|coop\b|lidl|eurospin|carrefour|pam\b|despar|aldi\b|penny|supermerc|iper/, 'cat_spesa'],
  [/enel|a2a|iren\b|hera\b|acea|edison|eni plenitude|servizio elettrico|bolletta|tim\b|vodafone|fastweb|wind ?tre|iliad|acquedott/, 'cat_bollette'],
  [/autostrad|telepass|trenitalia|italo|atm\b|atac|q8|esso|tamoil|ip matic|eni station|carburant|parchegg/, 'cat_trasporti'],
  [/farmacia|parafarmac|medic|dentist|ospedale|ticket sanit/, 'cat_salute'],
  [/ristorante|pizzeria|trattoria|\bbar\b|mcdonald|deliveroo|just ?eat|glovo/, 'cat_ristoranti'],
  [/netflix|spotify|disney|dazn|prime video|abbonament/, 'cat_abbonamenti'],
  [/f24|imposta|tari\b|\bimu\b|bollo auto|agenzia entrate/, 'cat_tasse'],
  [/affitto|condomini|mutuo/, 'cat_casa'],
  [/amazon|zalando|ikea|decathlon|mediaworld|unieuro/, 'cat_acquisti'],
  [/interessi/, 'cat_interessi'],
]
const simple = (s: string) => norm(s).replace(/[^a-z ]+/g, ' ').replace(/\s+/g, ' ').trim()

export type Status = 'new' | 'similar' | 'known'
export interface Candidate { tx: Tx; status: Status; similar?: Tx }

export function candidates(rows: Row[], accountId: string, txs: Tx[], seenIds: Set<string>, cats: Category[]): Candidate[] {
  const history = new Map<string, string>()
  for (const t of txs) if (t.categoryId && t.note) history.set(t.type + simple(t.note), t.categoryId)
  const valid = new Map(cats.map(c => [c.id, c.type]))
  const manual = txs.filter(t => !t.id.startsWith('imp_') && (t.accountId === accountId || t.toAccountId === accountId))
  const used = new Set<string>(), count = new Map<string, number>()
  return rows.map(r => {
    // Due righe identiche nello stesso giorno sono due movimenti: le distingue il numero d'ordine.
    const base = [accountId, r.date, r.cents, simple(r.desc)].join('|'), n = count.get(base) ?? 0
    count.set(base, n + 1)
    const id = 'imp_' + hash(`${base}|${n}`), type = r.cents > 0 ? 'in' as const : 'out' as const, cents = Math.abs(r.cents)
    const guess = history.get(type + simple(r.desc)) ?? KEYWORDS.find(([re, c]) => valid.get(c) === type && re.test(norm(r.desc)))?.[1]
    const tx: Tx = { id, updatedAt: 0, type, cents, date: r.date, accountId, note: r.desc, categoryId: guess && valid.get(guess) === type ? guess : undefined }
    if (seenIds.has(id)) return { tx, status: 'known' as const }
    const similar = manual.find(t => !used.has(t.id) && t.cents === cents && Math.abs(diffDays(t.date, r.date)) <= 3
      && (t.type === 'transfer' ? (t.toAccountId === accountId) === (type === 'in') : t.type === type))
    if (similar) { used.add(similar.id); return { tx, status: 'similar' as const, similar } }
    return { tx, status: 'new' as const }
  })
}
