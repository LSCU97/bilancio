import { createContext, useContext, useEffect, useId, useRef, useState, type ReactNode } from 'react'
import {
  BookOpen, BriefcaseBusiness, Car, Gift, HeartPulse, House, Landmark, PenLine, Percent, Plane, Repeat, ShoppingBag, ShoppingCart, Tag,
  Ticket, Undo2, UtensilsCrossed, X, Zap, Banknote, CreditCard, PiggyBank, type LucideIcon,
} from 'lucide-react'
import type { AccountKind, Budget, Account, Category, Goal, Recurring, Tx } from '../core/types'
import type { TaxItem } from '../core/tax/types'
import { parseMoney } from '../core/money'

export const CAT_ICONS: Record<string, LucideIcon> = {
  cart: ShoppingCart, home: House, zap: Zap, car: Car, health: HeartPulse, food: UtensilsCrossed, repeat: Repeat, bag: ShoppingBag, book: BookOpen,
  ticket: Ticket, plane: Plane, landmark: Landmark, tag: Tag, work: BriefcaseBusiness, pen: PenLine, undo: Undo2, percent: Percent, gift: Gift,
}
export const KINDS: Record<AccountKind, { label: string; icon: LucideIcon }> = {
  banca: { label: 'Conto in banca', icon: Landmark }, contanti: { label: 'Contanti', icon: Banknote },
  carta: { label: 'Carta', icon: CreditCard }, risparmio: { label: 'Risparmio', icon: PiggyBank },
}

export interface Data {
  accounts: Account[]; cats: Category[]; txs: Tx[]; budgets: Budget[]; goals: Goal[]; recs: Recurring[]; tax: TaxItem[]
  /** Id di movimento già usati, anche se eliminati. */
  seen: Set<string>
  meta: Record<string, unknown>; today: string
  account: (id?: string) => Account | undefined; cat: (id?: string) => Category | undefined; bal: (id: string) => number
}
export interface Filter { month: string; account: string; cat: string; text: string }
export interface AppApi {
  go: (page: string, filter?: Partial<Filter>) => void
  open: (sheet: ReactNode) => void; close: () => void
  toast: (text: string, undo?: () => unknown) => void
}
export const DataCtx = createContext<Data>(null!)
export const ApiCtx = createContext<AppApi>(null!)
export const useData = () => useContext(DataCtx)
export const useApi = () => useContext(ApiCtx)
export const PREVIEW = import.meta.env.MODE === 'preview'

export function Sheet({ title, children, onSubmit, submit = 'Salva', extra }: {
  title: string; children: ReactNode; onSubmit?: () => unknown; submit?: string; extra?: ReactNode
}) {
  const ref = useRef<HTMLDialogElement>(null), { close } = useApi(), id = useId()
  useEffect(() => { const d = ref.current!; if (!d.open) d.showModal(); d.querySelector<HTMLElement>('[data-auto]')?.focus(); return () => d.close() }, [])
  return (
    <dialog ref={ref} className="sheet" aria-labelledby={id} onCancel={e => { e.preventDefault(); close() }}>
      <form noValidate onSubmit={e => { e.preventDefault(); onSubmit?.() }}>
        <header><h2 id={id}>{title}</h2><button type="button" className="icon" aria-label="Chiudi" onClick={close}><X /></button></header>
        <div className="body">{children}</div>
        {(onSubmit || extra) && <footer>{extra}{onSubmit && <button className="btn main">{submit}</button>}</footer>}
      </form>
    </dialog>
  )
}

export function Field({ label, hint, error, children }: { label: string; hint?: ReactNode; error?: string | false; children: ReactNode }) {
  return <label className="field"><span>{label}</span>{children}{hint && <small>{hint}</small>}{error && <small className="err" role="alert">{error}</small>}</label>
}
export function Money({ value, onChange, big, auto, label, sign }: { value: string; onChange: (v: string) => void; big?: boolean; auto?: boolean; label?: string; sign?: boolean }) {
  return (
    <span className={'money' + (big ? ' big' : '')}>
      <input inputMode={sign ? 'text' : 'decimal'} autoComplete="off" placeholder="0,00" aria-label={label} data-auto={auto || undefined} value={value}
        onChange={e => onChange(e.target.value.replace(/[^\d.,\-−]/g, ''))} /><i aria-hidden>€</i>
    </span>
  )
}
/** Importo positivo obbligatorio, oppure null. */
export const positive = (s: string) => { const c = parseMoney(s); return c && c > 0 ? c : null }

export function Seg<T extends string>({ value, onChange, options, label }: { value: T; onChange: (v: T) => void; options: [T, string][]; label: string }) {
  return <div className="seg" role="group" aria-label={label}>{options.map(([v, l]) =>
    <button key={v} type="button" aria-pressed={v === value} onClick={() => onChange(v)}>{l}</button>)}</div>
}
export function ConfirmBtn({ label, ask, onConfirm }: { label: string; ask: string; onConfirm: () => unknown }) {
  const [on, set] = useState(false)
  useEffect(() => { if (!on) return; const t = setTimeout(() => set(false), 5000); return () => clearTimeout(t) }, [on])
  return <button type="button" className={'btn danger' + (on ? ' sure' : '')} onClick={() => on ? onConfirm() : set(true)}>{on ? ask : label}</button>
}
export function CatIcon({ cat, transfer }: { cat?: Category; transfer?: boolean }) {
  const I = transfer ? Repeat : CAT_ICONS[cat?.icon ?? 'tag'] ?? Tag
  return <span className="cat-icon" aria-hidden><I /></span>
}
export function Empty({ title, children }: { title: string; children?: ReactNode }) {
  return <div className="empty"><b>{title}</b>{children}</div>
}
export function CatPicker({ type, value, onChange }: { type: 'in' | 'out'; value?: string; onChange: (id?: string) => void }) {
  const { cats } = useData()
  return <fieldset className="chips"><legend>Categoria</legend>{cats.filter(c => c.type === type).map(c => {
    const I = CAT_ICONS[c.icon] ?? Tag
    return <button key={c.id} type="button" aria-pressed={value === c.id} onClick={() => onChange(value === c.id ? undefined : c.id)}><I aria-hidden />{c.name}</button>
  })}</fieldset>
}
export function AccountSelect({ value, onChange, except, empty }: { value: string; onChange: (id: string) => void; except?: string; empty?: string }) {
  const { accounts } = useData()
  return <select value={value} onChange={e => onChange(e.target.value)}>{empty != null && <option value="">{empty}</option>}
    {accounts.filter(a => a.id !== except && (!a.archived || a.id === value)).map(a => <option key={a.id} value={a.id}>{a.name}</option>)}</select>
}
export function PageHead({ title, back, children }: { title: string; back?: boolean; children?: ReactNode }) {
  const { go } = useApi()
  return <header className="page-head"><div>{back && <button className="back" onClick={() => go('altro')}>Altro</button>}<h1>{title}</h1></div>{children}</header>
}

export async function saveFile(name: string, text: string, type: string) {
  const url = URL.createObjectURL(new Blob([text], { type }))
  const a = Object.assign(document.createElement('a'), { href: url, download: name })
  document.body.append(a); a.click(); a.remove()
  setTimeout(() => URL.revokeObjectURL(url), 60_000)
}
/** Chrome su Android condivide solo alcune estensioni: se .json non è ammesso si ripiega su .txt. */
export function shareable(name: string, text: string, type: string): File | null {
  for (const f of [new File([text], name, { type }), new File([text], name.replace(/\.\w+$/, '.txt'), { type: 'text/plain' })])
    try { if (navigator.canShare?.({ files: [f] })) return f } catch { /* non supportato */ }
  return null
}
export async function share(f: File): Promise<boolean> {
  try { await navigator.share({ files: [f] }); return true } catch (e) { if ((e as Error).name === 'AbortError') return false; throw e }
}
