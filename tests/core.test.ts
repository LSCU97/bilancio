import { describe, expect, it } from 'vitest'
import { decryptBackup, encryptBackup } from '../src/core/backup'
import { toCsv } from '../src/core/csvExport'
import { addDays, addMonths, parseDate, shiftMonth, todayISO } from '../src/core/dates'
import { toICS } from '../src/core/ics'
import { candidates, extract, guessMapping } from '../src/core/importer'
import { checkSnapshot, empty, merge } from '../src/core/merge'
import { fmt, parseMoney } from '../src/core/money'
import { activeFrom, dueItems, monthlyCost, occId, occurrences } from '../src/core/recurring'
import { balance, byCategory, byMonth, totals } from '../src/core/stats'
import { parseCsv } from '../src/core/table'
import type { Account, Recurring, Tx } from '../src/core/types'

const acc: Account = { id: 'a', updatedAt: 1, name: 'Banca', kind: 'banca', opening: 100000, openingDate: '2026-12-01', order: 0 }
const tx = (p: Partial<Tx>): Tx => ({ id: Math.random().toString(36), updatedAt: 1, type: 'out', cents: 1000, date: '2026-12-10', accountId: 'a', note: '', ...p })
const rec = (p: Partial<Recurring>): Recurring => ({ id: 'r', updatedAt: 1, name: 'Affitto', type: 'out', cents: 60000, accountId: 'a', freq: 'm1', start: '2026-01-31', activeFrom: '2026-01-31', auto: false, ...p })

describe('importi', () => {
  it.each([['1.234,56', 123456], ['1,234.56', 123456], ['1234.5', 123450], ['12,5', 1250], ['1.234', 123400], ['1.234.567', 123456700],
    ['-12,50 €', -1250], ['12,50-', -1250], ['(12,50)', -1250], ['+ 100', 10000], ['−8,29', -829], ['EUR 3,00', 300], [8.29, 829], [-1234.56, -123456], ['0,1', 10]])('%s', (a, b) => expect(parseMoney(a)).toBe(b))
  it.each(['', 'abc', '12/12/2026', '1,2,3.4.5', '-', '12a'])('rifiuta "%s"', s => expect(parseMoney(s)).toBeNull())
  it('formatta', () => expect(fmt(-123456).replace(/\s/g, ' ')).toBe('−1.234,56 €'))
})

describe('date', () => {
  it('mesi di lunghezza diversa', () => {
    expect(addMonths('2026-01-31', 1)).toBe('2026-02-28')
    expect(addMonths('2028-01-31', 1)).toBe('2028-02-29')
    expect(addMonths('2026-12-15', 1)).toBe('2027-01-15')
    expect(shiftMonth('2026-01', -1)).toBe('2025-12')
    expect(addDays('2026-03-28', 2)).toBe('2026-03-30')
    expect(todayISO(new Date(2026, 11, 24, 23, 59))).toBe('2026-12-24')
  })
  it.each([['31/12/2026', '2026-12-31'], ['1-2-26', '2026-02-01'], ['2026-12-31T10:00', '2026-12-31'], ['24 dic 2026', '2026-12-24'], ['24 dicembre 2026', '2026-12-24'], ['05.03.2026 12:30', '2026-03-05']])('%s', (a, b) => expect(parseDate(a)).toBe(b))
  it.each(['31/02/2026', '99/99/2026', 'ciao', '12,50'])('rifiuta %s', s => expect(parseDate(s)).toBeNull())
})

describe('saldi e statistiche', () => {
  const txs = [tx({ date: '2026-11-20', cents: 5000 }), tx({ cents: 2000, categoryId: 'x' }), tx({ type: 'in', cents: 7000 }),
    tx({ type: 'transfer', toAccountId: 'b', cents: 3000 }), tx({ date: '2026-12-30', cents: 9999 })]
  it('ignora i movimenti prima del saldo iniziale e quelli futuri', () => {
    expect(balance(acc, txs, '2026-12-24')).toBe(100000 - 2000 + 7000 - 3000)
    expect(balance({ ...acc, id: 'b', opening: 0 }, txs, '2026-12-24')).toBe(3000)
  })
  it('i giroconti non sono spese', () => {
    expect(totals(txs, '2026-12-24')).toEqual({ in: 7000, out: 7000 })
    expect(byMonth(txs, ['2026-11', '2026-12'], '2026-12-24')).toEqual([{ month: '2026-11', in: 0, out: 5000 }, { month: '2026-12', in: 7000, out: 2000 }])
    expect(byCategory(txs, '2026-12', 'out', '2026-12-24')).toEqual([{ id: 'x', cents: 2000 }])
  })
})

describe('scadenze', () => {
  it('il 31 torna al 31 dopo febbraio', () => expect(occurrences(rec({}), '2026-04-30')).toEqual(['2026-01-31', '2026-02-28', '2026-03-31', '2026-04-30']))
  it('una volta sola, settimanale, fine', () => {
    expect(occurrences(rec({ freq: 'once' }), '2027-01-01')).toEqual(['2026-01-31'])
    expect(occurrences(rec({ freq: 'w1', start: '2026-03-23', activeFrom: '2026-03-23', end: '2026-04-06' }), '2027-01-01')).toEqual(['2026-03-23', '2026-03-30', '2026-04-06'])
  })
  it('esclude quelle pagate o saltate', () => {
    const due = dueItems([rec({ activeFrom: '2026-11-01' })], new Set([occId('r', '2026-11-30')]), '2026-12-24', 10)
    expect(due.map(d => [d.date, d.days])).toEqual([['2026-12-31', 7]])
  })
  it('non crea arretrati quando si inserisce una ricorrenza già in corso', () => {
    expect(activeFrom({ id: 'r', freq: 'm1', start: '2026-01-05' }, undefined, [], '2026-12-24')).toBe('2026-12-24')
    expect(activeFrom({ id: 'r', freq: 'once', start: '2026-12-20' }, undefined, [], '2026-12-24')).toBe('2026-12-20')
  })
  it('spostando il giorno non raddoppia il mese già pagato', () => {
    const old = rec({ start: '2026-01-05', activeFrom: '2026-01-05' }), paid = [{ id: occId('r', '2026-12-05'), updatedAt: 1 }]
    const next = { ...old, start: '2026-01-10' }
    const from = activeFrom(next, old, paid, '2026-12-24')
    expect(occurrences({ ...next, activeFrom: from }, '2027-02-01')).toEqual(['2027-01-10'])
  })
  it('costo mensile', () => { expect(monthlyCost(rec({ freq: 'm12', cents: 12000 }))).toBe(1000); expect(monthlyCost(rec({ freq: 'once' }))).toBe(0) })
  it('calendario', () => {
    const s = toICS([{ rec: rec({ name: 'Rata; casa, garage' }), first: '2026-12-31' }], new Date(0))
    expect(s).toContain('DTSTART;VALUE=DATE:20261231\r\nDTEND;VALUE=DATE:20270101')
    expect(s).toContain('RRULE:FREQ=MONTHLY;INTERVAL=1;BYMONTHDAY=28,29,30,31;BYSETPOS=-1')
    expect(s).toContain('SUMMARY:Rata\\; casa\\, garage')
    expect(Math.max(...s.split('\r\n').map(l => new TextEncoder().encode(l).length))).toBeLessThanOrEqual(75)
  })
})

describe('importazione dalla banca', () => {
  const file = `Conto corrente;IT00X\nPeriodo;01/12/2026 - 24/12/2026\n\nData operazione;Data valuta;Descrizione;Importo\n05/12/2026;05/12/2026;"PAGAMENTO POS; ESSELUNGA";-45,30\n05/12/2026;05/12/2026;"PAGAMENTO POS; ESSELUNGA";-45,30\n23/12/2026;23/12/2026;EMOLUMENTI STIPENDIO;1.650,00\nSaldo finale;;;3.000,00`
  const grid = parseCsv(file), m = guessMapping(grid)
  const cats = [{ id: 'cat_spesa', updatedAt: 0, name: 'Spesa', type: 'out' as const, icon: '' }, { id: 'cat_stipendio', updatedAt: 0, name: 'Stipendio', type: 'in' as const, icon: '' }]
  it('riconosce colonne e intestazione', () => {
    expect(m).toMatchObject({ header: 2, date: 0, desc: 2, amount: 3 })
    expect(extract(grid, m).rows.map(r => r.cents)).toEqual([-4530, -4530, 165000])
    expect(extract(grid, m).skipped).toBe(1)
  })
  it('non importa due volte la stessa riga, ma tiene due spese uguali nello stesso giorno', () => {
    const rows = extract(grid, m).rows, first = candidates(rows, 'a', [], new Set(), cats)
    expect(new Set(first.map(c => c.tx.id)).size).toBe(3)
    expect(first.map(c => c.tx.categoryId)).toEqual(['cat_spesa', 'cat_spesa', 'cat_stipendio'])
    const again = candidates(rows, 'a', first.map(c => c.tx), new Set(first.map(c => c.tx.id)), cats)
    expect(again.every(c => c.status === 'known')).toBe(true)
  })
  it('segnala un movimento già scritto a mano', () => {
    const manual = tx({ id: 'mano', cents: 4530, date: '2026-12-04' })
    expect(candidates(extract(grid, m).rows, 'a', [manual], new Set(['mano']), cats).map(c => c.status)).toEqual(['similar', 'new', 'new'])
  })
  it('colonne separate per entrate e uscite, separatore virgola', () => {
    const g = parseCsv('Data_Operazione,Data_Valuta,Entrate,Uscite,Descrizione,Descrizione_Completa\n01/12/2026,01/12/2026,,"-1.200,50",Bonifico,Bonifico affitto\n02/12/2026,02/12/2026,"300,00",,Rimborso,Rimborso spese')
    const mm = guessMapping(g)
    expect(mm).toMatchObject({ debit: 3, credit: 2, desc: 5, amount: -1 })
    expect(extract(g, mm).rows.map(r => r.cents)).toEqual([-120050, 30000])
  })
  it('file senza intestazione', () => {
    const g = parseCsv('01/12/2026\tBar Roma\t-1,20\n02/12/2026\tLibreria\t-15,00')
    expect(extract(g, guessMapping(g)).rows).toEqual([{ date: '2026-12-01', cents: -120, desc: 'Bar Roma' }, { date: '2026-12-02', cents: -1500, desc: 'Libreria' }])
  })
  it('esportazione sicura per Excel', () => expect(toCsv([tx({ note: '=1+1', cents: 123456 })], [acc], [])).toContain('10/12/2026;Uscita;-1234,56;"Banca";"";"";"\'=1+1"'))
})

describe('backup e unione', () => {
  it('andata e ritorno, password errata, file manomesso', async () => {
    const s = { ...empty(), txs: [tx({ id: 't1', note: 'Caffè ☕' })] }
    const file = await encryptBackup(s, 'perché no', 1000)
    expect(file).not.toContain('Caff')
    expect((await decryptBackup(file, 'perché no')).snap).toEqual(s)
    await expect(decryptBackup(file, 'altra')).rejects.toThrow('Password errata')
    const bad = JSON.parse(file); bad.data = 'AAAA' + bad.data.slice(4)
    await expect(decryptBackup(JSON.stringify(bad), 'perché no')).rejects.toThrow()
    await expect(decryptBackup('ciao', 'x')).rejects.toThrow('non è un backup')
    expect(() => checkSnapshot({ txs: [] })).toThrow()
  })
  it('le modifiche dei due dispositivi si sommano, in qualunque ordine', () => {
    const base = tx({ id: 'base', updatedAt: 1 })
    const phone = { ...empty(), txs: [{ ...base, cents: 1, updatedAt: 5 }, tx({ id: 'tel' }), { id: 'via', updatedAt: 9, deleted: true }] }
    const pc = { ...empty(), txs: [{ ...base, cents: 2, updatedAt: 7 }, tx({ id: 'pc' }), tx({ id: 'via', updatedAt: 3 })] }
    const apply = (l: typeof phone, i: typeof phone) => {
      const m = new Map(l.txs.map(r => [r.id, r])); merge(l, i).puts.txs.forEach(r => m.set(r.id, r as never))
      return [...m.values()].sort((a, b) => a.id < b.id ? -1 : 1)
    }
    const a = apply(phone, pc as never), b = apply(pc as never, phone)
    expect(a).toEqual(b)
    expect(a.map(r => r.id)).toEqual(['base', 'pc', 'tel', 'via'])
    expect(a[0]).toMatchObject({ cents: 2 }); expect(a[3].deleted).toBe(true)
    expect(merge(pc as never, phone)).toMatchObject({ added: 1, updated: 0, removed: 1 })
  })
})
