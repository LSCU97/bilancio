import { ChevronLeft, ChevronRight, ShieldAlert } from 'lucide-react'
import { useEffect, useState } from 'react'
import { diffDays, monthLabel, monthOf, shiftMonth } from '../core/dates'
import { fmt, fmtSigned } from '../core/money'
import { byCategory, byMonth, totals } from '../core/stats'
import { Guilloche } from '../ui/Guilloche'
import { CatIcon, Empty, KINDS, PREVIEW, useApi, useData } from '../ui/kit'
import { MonthBars } from '../ui/MonthBars'
import { BudgetRow } from './Budget'
import { DueRow, useDue } from './Due'

export function useWide(q = '(min-width: 900px)') {
  const [m, set] = useState(() => matchMedia(q).matches)
  useEffect(() => { const x = matchMedia(q), f = () => set(x.matches); x.addEventListener('change', f); return () => x.removeEventListener('change', f) }, [q])
  return m
}

export function Home() {
  const d = useData(), { go } = useApi(), wide = useWide(), now = monthOf(d.today)
  const [month, setMonth] = useState(now)
  const active = d.accounts.filter(a => !a.archived), total = active.reduce((s, a) => s + d.bal(a.id), 0)
  const inMonth = d.txs.filter(t => monthOf(t.date) === month), sum = totals(inMonth, d.today)
  const n = wide ? 12 : 6, end = month > shiftMonth(now, 1 - n) ? now : month
  const rows = byMonth(d.txs, Array.from({ length: n }, (_, i) => shiftMonth(end, i - n + 1)), d.today)
  const cats = byCategory(d.txs, month, 'out', d.today), top = cats.slice(0, 8), rest = cats.slice(8).reduce((s, c) => s + c.cents, 0)
  const due = useDue(30).filter(x => x.days <= 30).slice(0, 5)
  const spent = new Map(cats.map(c => [c.id, c.cents]))
  const watch = month === now ? d.budgets.filter(b => (spent.get(b.categoryId) ?? 0) >= b.cents * 0.8) : []
  const last = d.meta.lastBackup as string | undefined
  const stale = !PREVIEW && !d.meta.demo && d.txs.length >= 10 && (!last || diffDays(last, d.today) >= 14)

  return <>
    <section className="hero">
      <Guilloche />
      <p>Saldo totale</p><strong>{fmt(total)}</strong>
      <ul>{active.map(a => { const I = KINDS[a.kind].icon; return <li key={a.id}><button onClick={() => go('movimenti', { account: a.id, month: '' })}><I aria-hidden /><span>{a.name}</span><b>{fmt(d.bal(a.id))}</b></button></li> })}</ul>
    </section>
    {stale && <button className="notice" onClick={() => go('backup')}><ShieldAlert aria-hidden /><span><b>{last ? `Ultimo backup ${diffDays(last, d.today)} giorni fa` : 'Non hai ancora fatto un backup'}</b> I dati sono solo su questo dispositivo: creane uno e copialo sul PC.</span></button>}
    <div className="month-nav"><button className="icon" aria-label="Mese precedente" onClick={() => setMonth(shiftMonth(month, -1))}><ChevronLeft /></button>
      <h1>{monthLabel(month)}</h1>
      <button className="icon" aria-label="Mese successivo" disabled={month >= now} onClick={() => setMonth(shiftMonth(month, 1))}><ChevronRight /></button></div>
    <dl className="stats"><div><dt><i className="k-in" />Entrate</dt><dd>{fmt(sum.in)}</dd></div><div><dt><i className="k-out" />Uscite</dt><dd>{fmt(sum.out)}</dd></div>
      <div><dt>Differenza</dt><dd>{fmtSigned(sum.in - sum.out)}</dd></div></dl>
    <div className="grid">
      <section className="card"><h2>Entrate e uscite, ultimi {n} mesi</h2><MonthBars rows={rows} selected={month} onSelect={setMonth} /></section>
      <section className="card"><h2>Dove sono andati i soldi</h2>
        {!cats.length ? <Empty title="Nessuna uscita in questo mese" /> :
          <ul className="rank">{[...top, ...(rest ? [{ id: '*', cents: rest }] : [])].map(c => {
            const k = d.cat(c.id), name = c.id === '*' ? 'Tutte le altre' : k?.name ?? 'Senza categoria'
            return <li key={c.id}><button onClick={() => go('movimenti', { month, cat: c.id === '*' ? '' : c.id || 'none' })}><CatIcon cat={k} /><span>{name}</span><b>{fmt(c.cents)}</b>
              <i aria-hidden><i style={{ width: `${c.cents / cats[0].cents * 100}%` }} /></i><small>{Math.round(c.cents / sum.out * 100)}%</small></button></li>
          })}</ul>}
      </section>
      <div><section className="card"><h2>Prossime scadenze <button className="link" onClick={() => go('scadenze')}>Tutte</button></h2>
        {due.length ? <ul className="list">{due.map(x => <DueRow key={x.rec.id + x.date} due={x} />)}</ul> : <Empty title="Niente nei prossimi 30 giorni" />}</section>
      {watch.length > 0 && <section className="card"><h2>Budget da tenere d’occhio <button className="link" onClick={() => go('budget')}>Tutti</button></h2>
        <ul className="budgets">{watch.map(b => <BudgetRow key={b.id} b={b} spent={spent.get(b.categoryId) ?? 0} />)}</ul></section>}</div>
    </div>
  </>
}
