import { useLiveQuery } from 'dexie-react-hooks'
import { CalendarClock, ChartNoAxesColumn, FileText, Ellipsis, List, PiggyBank, Plus } from 'lucide-react'
import { useCallback, useEffect, useMemo, useRef, useState, type ReactNode } from 'react'
import { monthOf, todayISO } from './core/dates'
import { balance } from './core/stats'
import type { Rec } from './core/types'
import { byOrder, db, runAutomatic, seed, wipe } from './db'
import { loadDemo } from './demo'
import { Budget } from './pages/Budget'
import { Due, useDue } from './pages/Due'
import { Home, useWide } from './pages/Home'
import { Accounts, BackupPage, Categories, Export, Import, Info, More } from './pages/More'
import { Movements } from './pages/Movements'
import { TaxPage } from './pages/Tax'
import { Welcome } from './pages/Welcome'
import { ApiCtx, DataCtx, PREVIEW, useApi, useData, type AppApi, type Data, type Filter } from './ui/kit'
import { TxSheet } from './ui/TxSheet'

const TABS = [['riepilogo', 'Riepilogo', ChartNoAxesColumn], ['movimenti', 'Movimenti', List], ['budget', 'Budget', PiggyBank], ['scadenze', 'Scadenze', CalendarClock], ['altro', 'Altro', Ellipsis]] as const
const SUB = ['730', 'conti', 'categorie', 'importa', 'esporta', 'backup', 'info']
const read = () => { const h = location.hash.slice(1); return TABS.some(t => t[0] === h) || SUB.includes(h) ? h : 'riepilogo' }
const alive = <T extends Rec>(l: T[]) => l.filter(r => !r.deleted)

function useStore(today: string): Data | undefined {
  const raw = useLiveQuery(async () => {
    const [accounts, cats, txs, budgets, goals, recs, tax, meta] = await Promise.all([db.accounts.toArray(), db.categories.toArray(), db.txs.toArray(), db.budgets.toArray(), db.goals.toArray(), db.recurrings.toArray(), db.tax.toArray(), db.meta.toArray()])
    return { accounts, cats, txs, budgets, goals, recs, tax, meta }
  }, [])
  return useMemo(() => {
    if (!raw) return
    const accounts = alive(raw.accounts).sort((a, b) => a.order - b.order), cats = alive(raw.cats).sort(byOrder)
    const txs = alive(raw.txs).sort((a, b) => a.date !== b.date ? (a.date < b.date ? 1 : -1) : b.updatedAt - a.updatedAt || (a.id < b.id ? 1 : -1))
    const am = new Map(accounts.map(a => [a.id, a])), cm = new Map(cats.map(c => [c.id, c])), bal = new Map(accounts.map(a => [a.id, balance(a, txs, today)]))
    return {
      accounts, cats, txs, budgets: alive(raw.budgets), goals: alive(raw.goals), tax: alive(raw.tax), recs: alive(raw.recs).sort((a, b) => a.name.localeCompare(b.name)), today,
      seen: new Set(raw.txs.filter(t => !t.reopened).map(t => t.id)), meta: Object.fromEntries(raw.meta.map(m => [m.key, m.value])),
      account: id => am.get(id ?? ''), cat: id => cm.get(id ?? ''), bal: id => bal.get(id) ?? 0,
    }
  }, [raw, today])
}

export function App() {
  const [today, setToday] = useState(todayISO()), data = useStore(today)
  const [ready, setReady] = useState(false), [fail, setFail] = useState(false), [update, setUpdate] = useState<ServiceWorker | null>(null)
  const [page, setPage] = useState(read), [filter, setFilter] = useState<Filter>({ month: monthOf(todayISO()), account: '', cat: '', text: '' })
  const [sheet, setSheet] = useState<{ id: number; node: ReactNode } | null>(null), [note, setNote] = useState<{ id: number; text: string; undo?: () => unknown } | null>(null)
  const id = useRef(0)

  useEffect(() => {
    (async () => { await seed(); if (PREVIEW && !await db.accounts.count()) await loadDemo(); await runAutomatic(); setReady(true) })().catch(e => { console.error(e); setFail(true) })
    const wake = () => { if (document.visibilityState === 'visible') { setToday(todayISO()); runAutomatic().catch(console.error) } }
    const hash = () => { setPage(read()); setSheet(null) }, upd = (e: Event) => setUpdate((e as CustomEvent).detail)
    document.addEventListener('visibilitychange', wake); addEventListener('hashchange', hash); addEventListener('app-update', upd)
    return () => { document.removeEventListener('visibilitychange', wake); removeEventListener('hashchange', hash); removeEventListener('app-update', upd) }
  }, [])
  useEffect(() => { if (!note) return; const t = setTimeout(() => setNote(null), note.undo ? 7000 : 4000); return () => clearTimeout(t) }, [note])
  useEffect(() => { scrollTo(0, 0) }, [page])

  const close = useCallback(() => setSheet(null), [])
  const api = useMemo<AppApi>(() => ({
    go: (p, f) => { if (f) setFilter(o => ({ ...o, account: '', cat: '', text: '', ...f })); location.hash = p },
    open: node => setSheet({ id: ++id.current, node }), close, toast: (text, undo) => setNote({ id: ++id.current, text, undo }),
  }), [close])

  if (fail) return <main className="welcome"><section className="card pad"><h1>Non riesco ad aprire l’archivio</h1><p>Il browser sta bloccando il salvataggio dei dati: succede spesso nella navigazione privata. Apri l’app in una finestra normale e riprova.</p></section></main>
  if (!data || !ready) return null
  const toast = note && <div className="toast" role="status" key={note.id}><span>{note.text}</span>{note.undo && <button onClick={() => { note.undo!(); setNote(null) }}>Annulla</button>}</div>
  return <DataCtx value={data}><ApiCtx value={api}>
    {!data.accounts.length ? <Welcome /> : <Shell page={page}>
      {data.meta.demo === true && <p className="demo"><span>{PREVIEW ? 'Anteprima con dati inventati: non inserire quelli veri.' : 'Stai guardando dati di esempio.'}</span>{!PREVIEW && <button className="link" onClick={() => wipe()}>Cancellali e inizia</button>}</p>}
      {page === 'riepilogo' ? <Home /> : page === 'movimenti' ? <Movements filter={filter} setFilter={setFilter} /> : page === 'budget' ? <Budget /> : page === 'scadenze' ? <Due />
        : page === '730' ? <TaxPage /> : page === 'conti' ? <Accounts /> : page === 'categorie' ? <Categories /> : page === 'importa' ? <Import /> : page === 'esporta' ? <Export /> : page === 'backup' ? <BackupPage /> : page === 'info' ? <Info /> : <More />}
    </Shell>}
    {sheet && <div key={sheet.id}>{sheet.node}</div>}
    {toast}
    {update && !note && <div className="toast" role="status"><span>È pronta una nuova versione dell’app.</span><button onClick={() => update.postMessage('update')}>Aggiorna</button></div>}
  </ApiCtx></DataCtx>
}

function Shell({ page, children }: { page: string; children: ReactNode }) {
  const { open } = useApi(), late = useDue(0).filter(x => !x.rec.auto).length, { accounts } = useData(), wide = useWide()
  const tab = page === '730' && wide ? '730' : SUB.includes(page) ? 'altro' : page
  return <div className={'shell' + (SUB.includes(page) ? ' sub' : '')}>
    <nav aria-label="Sezioni"><b className="brand">Bilancio</b>
      <button className="add" onClick={() => open(<TxSheet />)} disabled={accounts.every(a => a.archived)}><Plus aria-hidden /><span>Nuovo movimento</span></button>
      {TABS.map(([k, l, I]) => <a key={k} href={'#' + k} aria-current={k === tab ? 'page' : undefined}><I aria-hidden /><span>{l}</span>{k === 'scadenze' && late > 0 && <i className="badge" aria-label={`${late} da pagare`}>{late}</i>}</a>)}
      <a href="#730" className="wide" aria-current={tab === '730' ? 'page' : undefined}><FileText aria-hidden /><span>Conguaglio 730</span></a>
    </nav>
    <main>{children}</main></div>
}
