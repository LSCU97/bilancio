import { addDays, addMonths, monthOf, shiftMonth, todayISO } from './core/dates'
import { empty } from './core/merge'
import { occId } from './core/recurring'
import { YEARS } from './core/tax/rules'
import type { TaxItem } from './core/tax/types'
import type { Snapshot, Tx } from './core/types'
import { replaceAll, runAutomatic, setMeta } from './db'

/** Dati inventati, sempre riferiti agli ultimi 12 mesi. */
export function demoData(today: string): Snapshot {
  const s = empty(), now = monthOf(today), start = shiftMonth(now, -11) + '-01'
  let seed = 7
  const rnd = (a: number, b: number) => { seed = (seed * 1103515245 + 12345) % 2147483648; return Math.round(a + (b - a) * seed / 2147483648) }
  let n = 0
  const add = (type: Tx['type'], euro: number, date: string, note: string, categoryId?: string, more: Partial<Tx> = {}) => {
    if (date <= today) s.txs.push({ id: `demo${n++}`, updatedAt: 1, type, cents: Math.round(euro * 100), date, accountId: 'd-banca', note, categoryId, ...more } as Tx)
  }
  s.accounts = [
    { id: 'd-banca', updatedAt: 1, name: 'Conto corrente', kind: 'banca', opening: 214000, openingDate: start, order: 0 },
    { id: 'd-cash', updatedAt: 1, name: 'Contanti', kind: 'contanti', opening: 6000, openingDate: start, order: 1 },
    { id: 'd-risp', updatedAt: 1, name: 'Libretto', kind: 'risparmio', opening: 350000, openingDate: start, order: 2 }] as never
  for (let i = 11; i >= 0; i--) {
    const m = shiftMonth(now, -i), day = (d: number) => `${m}-${String(d).padStart(2, '0')}`, mon = +m.slice(5)
    add('in', 1712.4 + rnd(-900, 900) / 100, day(23), 'Stipendio', 'cat_stipendio')
    if (mon === 12) add('in', 1480, day(15), 'Tredicesima', 'cat_stipendio')
    if (mon % 4 === 2) add('in', mon === 6 ? 400 : 158, day(18), 'Compenso universitario', 'cat_compensi')
    add('out', 560, day(5), 'Affitto', 'cat_casa', { id: occId('d-affitto', day(5)) })
    add('transfer', 60, day(8), 'Prelievo', undefined, { toAccountId: 'd-cash' }); add('transfer', 200, day(25), 'Risparmio mensile', undefined, { toAccountId: 'd-risp' })
    for (const d of [3, 7, 11, 14, 18, 22, 27]) add('out', rnd(1800, 6900) / 100, day(d), ['Supermercato', 'Mercato rionale', 'Spesa settimanale'][d % 3], 'cat_spesa')
    for (const d of [6, 13, 20, 28]) add('out', rnd(900, 3400) / 100, day(d), ['Pizzeria', 'Pranzo fuori', 'Aperitivo'][d % 3], 'cat_ristoranti', { accountId: d % 2 ? 'd-banca' : 'd-cash' })
    add('out', rnd(3800, 5600) / 100, day(9), 'Benzina', 'cat_trasporti'); add('out', rnd(3500, 5200) / 100, day(21), 'Benzina', 'cat_trasporti')
    if (mon % 2) add('out', rnd(5800, 11200) / 100, day(16), 'Bolletta luce e gas', 'cat_bollette', { id: occId('d-luce', day(16)) })
    if (mon % 3 === 0) add('out', rnd(2200, 9000) / 100, day(12), 'Visita medica', 'cat_salute')
    if (mon === 8) { add('out', 640, day(10), 'Appartamento al mare', 'cat_viaggi'); add('out', 185.5, day(14), 'Ristoranti in vacanza', 'cat_viaggi') }
    if (mon % 3 === 1) add('out', rnd(3000, 12000) / 100, day(17), 'Scarpe e vestiti', 'cat_acquisti'); if (mon === 12) add('out', 146.8, day(19), 'Regali di Natale', 'cat_acquisti')
  }
  const odd = +now.slice(5) % 2 ? now : shiftMonth(now, 1)
  s.recurrings = [
    { id: 'd-affitto', updatedAt: 1, name: 'Affitto', type: 'out', cents: 56000, accountId: 'd-banca', categoryId: 'cat_casa', freq: 'm1', start: start.slice(0, 8) + '05', activeFrom: addMonths(now + '-05', today.slice(8) > '05' ? 1 : 0), auto: true },
    { id: 'd-luce', updatedAt: 1, name: 'Bolletta luce e gas', type: 'out', cents: 8400, accountId: 'd-banca', categoryId: 'cat_bollette', freq: 'm2', start: odd + '-16', activeFrom: odd + '-16' < today ? addMonths(odd + '-16', 2) : odd + '-16', auto: false },
    { id: 'd-tel', updatedAt: 1, name: 'Telefono', type: 'out', cents: 999, accountId: 'd-banca', categoryId: 'cat_bollette', freq: 'm1', start: start.slice(0, 8) + '10', activeFrom: start.slice(0, 8) + '10', auto: true },
    { id: 'd-serie', updatedAt: 1, name: 'Film e serie TV', type: 'out', cents: 1399, accountId: 'd-banca', categoryId: 'cat_abbonamenti', freq: 'm1', start: start.slice(0, 8) + '02', activeFrom: start.slice(0, 8) + '02', auto: true },
    { id: 'd-ass', updatedAt: 1, name: 'Assicurazione auto', type: 'out', cents: 41200, accountId: 'd-banca', categoryId: 'cat_trasporti', freq: 'm12', start: addDays(today, 9), activeFrom: addDays(today, 9), auto: false },
    { id: 'd-cond', updatedAt: 1, name: 'Rata del condominio', type: 'out', cents: 13500, accountId: 'd-banca', categoryId: 'cat_casa', freq: 'm3', start: addDays(today, -2), activeFrom: addDays(today, -2), auto: false }] as never
  s.budgets = [['spesa', 32000], ['ristoranti', 9000], ['trasporti', 15000], ['acquisti', 12000]].map(([c, cents]) => ({ id: 'bud_cat_' + c, updatedAt: 1, categoryId: 'cat_' + c, cents })) as never
  s.goals = [{ id: 'd-g1', updatedAt: 1, name: 'Vacanze estive', target: 150000, saved: 62000, due: addMonths(today, 6) }, { id: 'd-g2', updatedAt: 1, name: 'Fondo imprevisti', target: 300000, saved: 210000 }] as never
  const year = Math.min(Math.max(...YEARS), +today.slice(0, 4)), tax = (id: string, kind: TaxItem['kind'], data: unknown) => s.tax.push({ id: 'd-' + id, updatedAt: 1, year, kind, data } as TaxItem)
  tax('scuola', 'job', { name: 'Istituto scolastico', type: 'noipa', fixed: false, from: '2019-09-01', to: `${year}-12-31`, m13: true, m14: false })
  tax('uni', 'job', { name: 'Università', type: 'cococo', fixed: true, from: `${year}-03-01`, to: `${year}-05-31`, m13: false, m14: false, cu: { income: 40000, irpef: 0 } })
  tax('conf', 'job', { name: 'Seminario', type: 'occasionale', fixed: false, from: `${year}-10-01`, to: `${year}-10-31`, m13: false, m14: false, cu: { income: 15800, irpef: 3160 } })
  // Cedolini inventati, uno per mese fino a quello scorso.
  for (let m = 1; m <= Math.max(1, +today.slice(5, 7) - 1); m++) {
    const extra = m % 3 === 0 ? 14500 : 0, base = 212400, social = Math.round((base + extra) * 0.0915), income = base + extra - social, grossTax = Math.round(income * 0.23), ded = 18260, dedCut = 8330, reg = m >= 3 && m <= 11 ? 4270 : 0, com = m >= 3 && m <= 11 ? 1990 : 0, comAcc = m >= 3 && m <= 11 ? 880 : 0, irpef = grossTax - ded - dedCut
    tax(`slip${m}`, 'slip', { jobId: 'd-scuola', month: m, income, irpef, parts: { base, extra: extra || undefined, social, grossTax, ded, dedCut, reg, com, comAcc, net: income - irpef - reg - com - comAcc } })
  }
  tax('med', 'expense', { code: 'sanitarie', amount: 61240, note: 'Dentista e farmacia' })
  s.tax.push({ id: `tax_${year}_profile`, updatedAt: 1, year, kind: 'profile', data: { region: '08', comune: 'H501' } } as TaxItem)
  return s
}
export async function loadDemo() {
  await replaceAll(demoData(todayISO())); await setMeta('demo', true); await runAutomatic()
}
