import { LATER, TABLES, type Rec, type Snapshot, type TableName } from './types'

/** Vince la modifica più recente; a parità, una scelta fissa uguale su ogni dispositivo. */
export function wins(incoming: Rec, local: Rec): boolean {
  if (incoming.updatedAt !== local.updatedAt) return incoming.updatedAt > local.updatedAt
  return stable(incoming) > stable(local)
}
const stable = (r: Rec) => JSON.stringify(Object.entries(r).filter(([, v]) => v !== undefined).sort(([a], [b]) => a < b ? -1 : 1))

export interface MergeResult { puts: Snapshot; added: number; updated: number; removed: number }
export function merge(local: Snapshot, incoming: Snapshot): MergeResult {
  const res: MergeResult = { puts: empty(), added: 0, updated: 0, removed: 0 }
  for (const t of TABLES) {
    const mine = new Map(local[t].map(r => [r.id, r]))
    for (const r of incoming[t]) {
      const old = mine.get(r.id)
      if (old && (!wins(r, old))) continue
      res.puts[t].push(r)
      if (r.deleted) { if (old && !old.deleted) res.removed++ }
      else if (!old || old.deleted) res.added++
      else res.updated++
    }
  }
  return res
}
export const empty = (): Snapshot => Object.fromEntries(TABLES.map(t => [t, []])) as unknown as Snapshot

/** Controlla il contenuto di un backup prima di toccare l'archivio. */
export function checkSnapshot(x: unknown): Snapshot {
  const out = empty(), src = (x ?? {}) as Record<TableName, unknown>
  for (const t of TABLES) {
    if (src[t] === undefined && LATER.includes(t)) continue
    if (!Array.isArray(src[t])) throw new Error('Il backup è incompleto o danneggiato.')
    for (const r of src[t] as Rec[]) {
      if (!r || typeof r.id !== 'string' || !Number.isFinite(r.updatedAt)) throw new Error('Il backup contiene dati non validi.')
      out[t].push(r)
    }
  }
  return out
}
