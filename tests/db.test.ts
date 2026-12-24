import 'fake-indexeddb/auto'
import { beforeEach, expect, it } from 'vitest'
import { checkSnapshot } from '../src/core/merge'
import { applyMerge, db, remove, replaceAll, runAutomatic, save, seed, snapshot, wipe } from '../src/db'

const account = { id: 'a', name: 'Banca', kind: 'banca' as const, opening: 0, openingDate: '2026-01-01', order: 0 }
const rent = { id: 'r', name: 'Affitto', type: 'out' as const, cents: 60000, accountId: 'a', freq: 'm1' as const, start: '2026-10-05', activeFrom: '2026-10-05', auto: true }
beforeEach(async () => { await wipe() })

it('registra una volta sola i movimenti automatici e non ricrea quelli eliminati', async () => {
  await save('accounts', account); await save('recurrings', rent)
  await runAutomatic('2026-12-24'); await runAutomatic('2026-12-24')
  expect((await db.txs.toArray()).map(t => t.date).sort()).toEqual(['2026-10-05', '2026-11-05', '2026-12-05'])
  await remove('txs', 'rec_r_2026-11-05'); await runAutomatic('2026-12-24')
  expect(await db.txs.get('rec_r_2026-11-05')).toEqual({ id: 'rec_r_2026-11-05', deleted: true, updatedAt: expect.any(Number) })
})

it('una modifica fatta sul telefono vince sul movimento automatico generato dal PC', async () => {
  await save('accounts', account); await save('recurrings', rent)
  const start = await snapshot()
  await runAutomatic('2026-10-10')
  const t = (await db.txs.get('rec_r_2026-10-05'))!
  await save('txs', { ...t, cents: 65000 })
  const phone = await snapshot()
  await replaceAll(start); await runAutomatic('2026-10-10') // il PC, più tardi
  await applyMerge(phone)
  expect(await db.txs.count()).toBe(1)
  expect((await db.txs.get('rec_r_2026-10-05'))!.cents).toBe(65000)
})

it('le categorie di partenza non si raddoppiano e non ritornano se eliminate', async () => {
  const n = await db.categories.count()
  await remove('categories', 'cat_viaggi'); await seed()
  expect(await db.categories.count()).toBe(n)
  expect((await db.categories.get('cat_viaggi'))!.deleted).toBe(true)
})

it('ripristinare un dato eliminato lo rende di nuovo visibile', async () => {
  await save('accounts', account); await remove('accounts', 'a')
  expect((await db.accounts.get('a'))!.name).toBeUndefined()
  await save('accounts', account)
  expect((await db.accounts.get('a'))!.deleted).toBeUndefined()
})

it('un backup creato prima della sezione 730 si apre ancora e non tocca i dati del 730', async () => {
  const old = await snapshot() as Partial<Awaited<ReturnType<typeof snapshot>>>; delete old.tax
  const item = { id: 'tax_2026_profile', year: 2026, kind: 'profile' as const, data: { region: '08' } }
  await save('tax', item); await applyMerge(checkSnapshot(JSON.parse(JSON.stringify(old))))
  expect(await db.tax.get(item.id)).toMatchObject({ data: { region: '08' } })
})
it('i cedolini inseriti su telefono e PC si sommano; a parità di mese vince il più recente', async () => {
  const slip = (month: number, income: number) => ({ id: `slip_j_${month}`, year: 2026, kind: 'slip' as const, data: { jobId: 'j', month, income, irpef: 0 } })
  await save('tax', slip(1, 100)); const base = await snapshot()
  await save('tax', slip(2, 200)); await save('tax', slip(1, 150)); const phone = await snapshot()
  await replaceAll(base); await save('tax', slip(3, 300)); await applyMerge(phone)
  expect((await db.tax.toArray()).map(x => (x.data as { income: number }).income).sort()).toEqual([150, 200, 300])
})
