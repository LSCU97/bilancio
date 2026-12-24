import type { TaxItem } from './tax/types'

export interface Rec {
  id: string; updatedAt: number; deleted?: boolean
  /** Pagamento annullato: la scadenza torna tra quelle da pagare. */
  reopened?: boolean
}
export type AccountKind = 'banca' | 'contanti' | 'carta' | 'risparmio'
export interface Account extends Rec {
  name: string; kind: AccountKind
  /** Saldo (centesimi) all'inizio di `openingDate`: i movimenti precedenti non lo cambiano. */
  opening: number; openingDate: string
  order: number; archived?: boolean
}
export interface Category extends Rec { name: string; type: 'in' | 'out'; icon: string }
export type TxType = 'in' | 'out' | 'transfer'
/** `cents` è sempre positivo: il segno dipende da `type`. */
export interface Tx extends Rec {
  type: TxType; cents: number; date: string; accountId: string
  toAccountId?: string; categoryId?: string; note: string
}
export interface Budget extends Rec { categoryId: string; cents: number }
export interface Goal extends Rec { name: string; target: number; saved: number; due?: string }
export type Freq = 'once' | 'w1' | 'm1' | 'm2' | 'm3' | 'm6' | 'm12'
export interface Recurring extends Rec {
  name: string; type: 'in' | 'out'; cents: number; accountId: string; categoryId?: string
  freq: Freq; start: string; end?: string
  /** Prima data da cui le scadenze contano davvero. */
  activeFrom: string
  /** true: il movimento si registra da solo alla scadenza. */
  auto: boolean
}
export interface Tables {
  accounts: Account; categories: Category; txs: Tx; budgets: Budget; goals: Goal; recurrings: Recurring; tax: TaxItem
}
export type TableName = keyof Tables
export const TABLES: TableName[] = ['accounts', 'categories', 'txs', 'budgets', 'goals', 'recurrings', 'tax']
/** Archivi aggiunti dopo la prima versione: i backup più vecchi non li contengono. */
export const LATER: TableName[] = ['tax']
export type Snapshot = { [K in TableName]: Rec[] }
