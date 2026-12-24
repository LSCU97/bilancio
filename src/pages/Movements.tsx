import { Search } from 'lucide-react'
import { useState } from 'react'
import { monthLabel, monthOf } from '../core/dates'
import { fmt, fmtSigned } from '../core/money'
import { totals } from '../core/stats'
import { Empty, PageHead, useApi, useData, type Filter } from '../ui/kit'
import { TxList } from '../ui/TxList'
import { TxSheet } from '../ui/TxSheet'

const plain = (s: string) => s.toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '')
export function Movements({ filter: f, setFilter }: { filter: Filter; setFilter: (f: Filter) => void }) {
  const d = useData(), { open } = useApi(), [limit, setLimit] = useState(150)
  const set = (p: Partial<Filter>) => { setFilter({ ...f, ...p }); setLimit(150) }
  const months = [...new Set([monthOf(d.today), ...(f.month ? [f.month] : []), ...d.txs.map(t => monthOf(t.date))])].sort().reverse()
  const q = plain(f.text.trim())
  const list = d.txs.filter(t => (!f.month || monthOf(t.date) === f.month) && (!f.account || t.accountId === f.account || t.toAccountId === f.account)
    && (!f.cat || (f.cat === 'none' ? t.type !== 'transfer' && !d.cat(t.categoryId) : t.categoryId === f.cat))
    && (!q || plain(`${t.note} ${d.cat(t.categoryId)?.name ?? ''} ${(t.cents / 100).toFixed(2).replace('.', ',')}`).includes(q)))
  const sum = totals(list, d.today), filtered = f.month || f.account || f.cat || f.text
  return <>
    <PageHead title="Movimenti" />
    <div className="filters">
      <label className="search"><Search aria-hidden /><input type="search" id="f-text" placeholder="Cerca descrizione o importo" aria-label="Cerca" value={f.text} onChange={e => set({ text: e.target.value })} /></label>
      <select aria-label="Mese" value={f.month} onChange={e => set({ month: e.target.value })}><option value="">Tutti i mesi</option>{months.map(m => <option key={m} value={m}>{monthLabel(m)}</option>)}</select>
      <select aria-label="Conto" value={f.account} onChange={e => set({ account: e.target.value })}><option value="">Tutti i conti</option>{d.accounts.map(a => <option key={a.id} value={a.id}>{a.name}</option>)}</select>
      <select aria-label="Categoria" value={f.cat} onChange={e => set({ cat: e.target.value })}><option value="">Tutte le categorie</option>
        <optgroup label="Uscite">{d.cats.filter(c => c.type === 'out').map(c => <option key={c.id} value={c.id}>{c.name}</option>)}</optgroup>
        <optgroup label="Entrate">{d.cats.filter(c => c.type === 'in').map(c => <option key={c.id} value={c.id}>{c.name}</option>)}</optgroup><option value="none">Senza categoria</option></select>
    </div>
    <p className="summary"><span>{list.length === 1 ? '1 movimento' : `${list.length} movimenti`}</span><span>Entrate <b>{fmt(sum.in)}</b></span><span>Uscite <b>{fmt(sum.out)}</b></span><span>Differenza <b>{fmtSigned(sum.in - sum.out)}</b></span></p>
    {list.length ? <div className="card flush"><TxList txs={list.slice(0, limit)} /></div>
      : <Empty title={filtered && d.txs.length ? 'Nessun movimento con questi filtri' : 'Non c’è ancora nessun movimento'}>
        {filtered && d.txs.length ? <button className="btn" onClick={() => set({ month: '', account: '', cat: '', text: '' })}>Togli i filtri</button>
          : <button className="btn main" onClick={() => open(<TxSheet />)}>Aggiungi il primo</button>}</Empty>}
    {list.length > limit && <button className="btn wide" onClick={() => setLimit(limit + 300)}>Mostra altri movimenti</button>}
  </>
}
