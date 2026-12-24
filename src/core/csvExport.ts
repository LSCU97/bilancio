import { toInput } from './money'
import type { Account, Category, Tx } from './types'

/** CSV per Excel in italiano: punto e virgola, virgola decimale, UTF-8 con BOM. */
export function toCsv(txs: Tx[], accounts: Account[], cats: Category[]): string {
  const acc = new Map(accounts.map(a => [a.id, a.name])), cat = new Map(cats.map(c => [c.id, c.name]))
  // Un testo che inizia con = + - @ verrebbe eseguito da Excel come formula.
  const text = (s = '') => `"${(/^[=+\-@\t\r]/.test(s) ? "'" + s : s).replace(/"/g, '""')}"`
  const kind = { in: 'Entrata', out: 'Uscita', transfer: 'Trasferimento' }
  const rows = [...txs].sort((a, b) => a.date < b.date ? -1 : 1).map(t => [
    t.date.split('-').reverse().join('/'), kind[t.type], (t.type === 'out' ? '-' : '') + toInput(t.cents),
    text(acc.get(t.accountId)), text(t.toAccountId ? acc.get(t.toAccountId) : ''), text(t.categoryId ? cat.get(t.categoryId) : ''), text(t.note)].join(';'))
  return '\ufeff' + ['Data;Tipo;Importo;Conto;Conto di destinazione;Categoria;Descrizione', ...rows].join('\r\n') + '\r\n'
}
