import Dexie, { type Table } from 'dexie'
import { todayISO } from './core/dates'
import { empty, merge, type MergeResult } from './core/merge'
import { occTx, occurrences } from './core/recurring'
import type { TaxItem } from './core/tax/types'
import { TABLES, type Account, type Budget, type Category, type Goal, type Rec, type Recurring, type Snapshot, type TableName, type Tables, type Tx } from './core/types'

interface Meta { key: string; value: unknown }
class DB extends Dexie {
  accounts!: Table<Account, string>; categories!: Table<Category, string>; txs!: Table<Tx, string>
  budgets!: Table<Budget, string>; goals!: Table<Goal, string>; recurrings!: Table<Recurring, string>
  tax!: Table<TaxItem, string>; meta!: Table<Meta, string>
  constructor() {
    super('bilancio')
    this.version(1).stores({ accounts: 'id', categories: 'id', txs: 'id,date', budgets: 'id', goals: 'id', recurrings: 'id', meta: 'key' })
    this.version(2).stores({ tax: 'id,year' })
  }
}
export const db = new DB()
export const newId = () => crypto.randomUUID ? crypto.randomUUID() : Array.from(crypto.getRandomValues(new Uint8Array(16)), b => b.toString(16).padStart(2, '0')).join('')
const tbl = (t: TableName) => db.table(t) as Table<Rec, string>

type Draft<T extends Rec> = Omit<T, 'updatedAt' | 'deleted'>
/** Ogni salvataggio è più recente del precedente anche se l'orologio dei due dispositivi non coincide. */
export async function save<K extends TableName>(t: K, rec: Draft<Tables[K]>) {
  await db.transaction('rw', tbl(t), async () => {
    const old = await tbl(t).get(rec.id)
    const { deleted: _, reopened: __, ...clean } = rec as unknown as Rec
    await tbl(t).put({ ...clean, updatedAt: Math.max(Date.now(), (old?.updatedAt ?? 0) + 1) })
  })
}
/** Resta solo una traccia vuota, che serve a cancellare lo stesso dato anche sull'altro dispositivo. */
export async function remove(t: TableName, id: string, reopened?: boolean) {
  await db.transaction('rw', tbl(t), async () => {
    const old = await tbl(t).get(id)
    await tbl(t).put({ id, deleted: true, ...(reopened && { reopened }), updatedAt: Math.max(Date.now(), (old?.updatedAt ?? 0) + 1) })
  })
}
export async function addTxs(list: Tx[]) {
  await db.transaction('rw', db.txs, async () => {
    const old = await db.txs.bulkGet(list.map(t => t.id))
    await db.txs.bulkPut(list.map((t, i) => ({ ...t, updatedAt: Math.max(Date.now(), (old[i]?.updatedAt ?? 0) + 1) })))
  })
}
export const setMeta = (key: string, value: unknown) => db.meta.put({ key, value })

const CATS: [string, string, 'in' | 'out', string][] = [
  ['spesa', 'Spesa', 'out', 'cart'], ['casa', 'Casa', 'out', 'home'], ['bollette', 'Bollette', 'out', 'zap'],
  ['trasporti', 'Trasporti', 'out', 'car'], ['salute', 'Salute', 'out', 'health'], ['ristoranti', 'Bar e ristoranti', 'out', 'food'],
  ['abbonamenti', 'Abbonamenti', 'out', 'repeat'], ['acquisti', 'Acquisti', 'out', 'bag'], ['istruzione', 'Istruzione', 'out', 'book'],
  ['tempo', 'Tempo libero', 'out', 'ticket'], ['viaggi', 'Viaggi', 'out', 'plane'], ['tasse', 'Tasse', 'out', 'landmark'], ['altro', 'Altre uscite', 'out', 'tag'],
  ['stipendio', 'Stipendio', 'in', 'work'], ['compensi', 'Altri compensi', 'in', 'pen'], ['rimborsi', 'Rimborsi', 'in', 'undo'],
  ['interessi', 'Interessi', 'in', 'percent'], ['regali', 'Regali', 'in', 'gift'], ['altre', 'Altre entrate', 'in', 'tag'],
]
const ORDER = new Map(CATS.map(([id], i) => ['cat_' + id, i]))
/** Prima quelle di partenza, nel loro ordine, poi quelle aggiunte dall'utente. */
export const byOrder = (a: Category, b: Category) => (ORDER.get(a.id) ?? 99) - (ORDER.get(b.id) ?? 99) || a.name.localeCompare(b.name)
export async function seed() {
  await db.transaction('rw', db.categories, async () => {
    const have = new Set(await db.categories.toCollection().primaryKeys())
    await db.categories.bulkAdd(CATS.map(([id, name, type, icon]) => ({ id: 'cat_' + id, updatedAt: 0, name, type, icon })).filter(c => !have.has(c.id)))
  })
}

/** Registra i movimenti automatici arrivati a scadenza. */
export async function runAutomatic(today = todayISO()) {
  await db.transaction('rw', db.recurrings, db.accounts, db.txs, async () => {
    const accounts = new Set((await db.accounts.toArray()).filter(a => !a.deleted).map(a => a.id))
    const due = (await db.recurrings.toArray()).filter(r => !r.deleted && r.auto && accounts.has(r.accountId))
      .flatMap(r => occurrences(r, today).map(d => occTx(r, d)))
    const have = await db.txs.bulkGet(due.map(t => t.id))
    // updatedAt 0: qualunque modifica fatta a mano, su qualunque dispositivo, ha la precedenza.
    const fresh = due.flatMap((t, i) => !have[i] ? [t] : have[i].reopened ? [{ ...t, updatedAt: have[i].updatedAt + 1 }] : [])
    if (fresh.length) await db.txs.bulkPut(fresh)
  })
}

export async function snapshot(): Promise<Snapshot> {
  return db.transaction('r', TABLES.map(tbl), async () => {
    const s = empty()
    for (const t of TABLES) s[t] = await tbl(t).toArray()
    return s
  })
}
export async function applyMerge(incoming: Snapshot): Promise<MergeResult> {
  return db.transaction('rw', TABLES.map(tbl), async () => {
    const local = empty()
    for (const t of TABLES) local[t] = await tbl(t).toArray()
    const res = merge(local, incoming)
    for (const t of TABLES) await tbl(t).bulkPut(res.puts[t])
    return res
  })
}
export async function replaceAll(incoming: Snapshot) {
  await db.transaction('rw', TABLES.map(tbl), async () => {
    for (const t of TABLES) { await tbl(t).clear(); await tbl(t).bulkPut(incoming[t]) }
  })
  await seed()
}
export async function wipe() {
  await db.transaction('rw', [...TABLES.map(tbl), db.meta], async () => {
    for (const t of TABLES) await tbl(t).clear()
    await db.meta.clear()
  })
  await seed()
}
