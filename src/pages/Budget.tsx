import { CircleAlert, CircleCheck, Plus, TriangleAlert } from 'lucide-react'
import { useState } from 'react'
import { daysInMonth, diffDays, monthLabel, monthOf, parts, shiftMonth, shortDate } from '../core/dates'
import { fmt, fmt0, parseMoney, toInput } from '../core/money'
import { byCategory } from '../core/stats'
import type { Budget as B, Goal } from '../core/types'
import { newId, remove, save } from '../db'
import { CatIcon, Empty, Field, Money, PageHead, Seg, Sheet, positive, useApi, useData } from '../ui/kit'

export function BudgetRow({ b, spent }: { b: B; spent: number }) {
  const { cat, today } = useData(), { open } = useApi(), c = cat(b.categoryId)
  const p = spent / b.cents, left = b.cents - spent, [y, m, day] = parts(today), days = daysInMonth(y, m) - day + 1
  const st = p > 1 ? 'over' : p >= 0.8 ? 'near' : 'ok', I = st === 'over' ? CircleAlert : st === 'near' ? TriangleAlert : CircleCheck
  return <li><button onClick={() => open(<BudgetSheet b={b} />)} className={'budget ' + st}>
    <CatIcon cat={c} /><span>{c?.name ?? 'Categoria eliminata'}</span><b>{fmt(spent)} <small>di {fmt0(b.cents)}</small></b>
    <i className="meter" aria-hidden><i style={{ width: `${Math.min(100, p * 100)}%` }} /></i>
    <small className="state"><I aria-hidden />{left < 0 ? `Superato di ${fmt(-left)}` : left === 0 ? 'Budget esaurito' : `Restano ${fmt(left)}, circa ${fmt(Math.floor(left / days))} al giorno`}</small>
  </button></li>
}

function BudgetSheet({ b }: { b?: B }) {
  const d = useData(), { close, toast } = useApi()
  const free = d.cats.filter(c => c.type === 'out' && (c.id === b?.categoryId || !d.budgets.some(x => x.categoryId === c.id)))
  const [cat, setCat] = useState(b?.categoryId ?? free[0]?.id ?? ''), [v, setV] = useState(b ? toInput(b.cents) : ''), [tried, setTried] = useState(false)
  const now = monthOf(d.today), past = [1, 2, 3].map(i => byCategory(d.txs, shiftMonth(now, -i), 'out', d.today).find(c => c.id === cat)?.cents ?? 0)
  const avg = Math.round(past.reduce((a, x) => a + x, 0) / 3)
  return <Sheet title={b ? 'Modifica budget' : 'Nuovo budget mensile'} onSubmit={async () => {
    setTried(true); const cents = positive(v); if (!cents || !cat) return
    await save('budgets', { id: 'bud_' + cat, categoryId: cat, cents }); close(); toast('Budget salvato')
  }} extra={b && <button type="button" className="btn danger" onClick={async () => { await remove('budgets', b.id); close(); toast('Budget eliminato', () => save('budgets', b)) }}>Elimina</button>}>
    <Field label="Categoria"><select value={cat} disabled={!!b} onChange={e => setCat(e.target.value)}>{free.map(c => <option key={c.id} value={c.id}>{c.name}</option>)}</select></Field>
    <Field label="Limite al mese" error={tried && !positive(v) && 'Scrivi un importo maggiore di zero.'} hint={avg > 0 && `Negli ultimi 3 mesi hai speso in media ${fmt(avg)} al mese.`}><Money value={v} onChange={setV} auto={!b} /></Field>
  </Sheet>
}

function GoalSheet({ g }: { g?: Goal }) {
  const { close, toast } = useApi()
  const [name, setName] = useState(g?.name ?? ''), [t, setT] = useState(g ? toInput(g.target) : ''), [s, setS] = useState(g ? toInput(g.saved) : ''), [due, setDue] = useState(g?.due ?? ''), [tried, setTried] = useState(false)
  const saved = s.trim() ? parseMoney(s) : 0
  return <Sheet title={g ? 'Modifica obiettivo' : 'Nuovo obiettivo'} onSubmit={async () => {
    setTried(true); const target = positive(t); if (!name.trim() || !target || saved === null || saved < 0) return
    await save('goals', { id: g?.id ?? newId(), name: name.trim(), target, saved, ...(due && { due }) }); close(); toast('Obiettivo salvato')
  }} extra={g && <button type="button" className="btn danger" onClick={async () => { await remove('goals', g.id); close(); toast('Obiettivo eliminato', () => save('goals', g)) }}>Elimina</button>}>
    <Field label="Nome" error={tried && !name.trim() && 'Dai un nome all’obiettivo.'}><input value={name} maxLength={60} data-auto={!g || undefined} onChange={e => setName(e.target.value)} placeholder="Vacanze estive" /></Field>
    <div className="row2"><Field label="Cifra da raggiungere" error={tried && !positive(t) && 'Scrivi un importo maggiore di zero.'}><Money value={t} onChange={setT} /></Field>
      <Field label="Già messi da parte" error={tried && (saved === null || saved < 0) && 'Importo non valido.'}><Money value={s} onChange={setS} /></Field></div>
    <Field label="Entro il (facoltativo)"><input type="date" value={due} onChange={e => setDue(e.target.value)} /></Field>
  </Sheet>
}
function MoveSheet({ g }: { g: Goal }) {
  const { close, toast } = useApi(), [dir, setDir] = useState<'1' | '-1'>('1'), [v, setV] = useState(''), [tried, setTried] = useState(false)
  const c = positive(v), too = !!c && dir === '-1' && c > g.saved
  return <Sheet title={g.name} onSubmit={async () => { setTried(true); if (!c || too) return; await save('goals', { ...g, saved: g.saved + c * +dir }); close(); toast('Obiettivo aggiornato', () => save('goals', g)) }}>
    <Seg label="Operazione" value={dir} onChange={setDir} options={[['1', 'Metto da parte'], ['-1', 'Riprendo']]} /><Money big auto label="Importo in euro" value={v} onChange={setV} />
    {tried && (!c || too) && <small className="err" role="alert">{too ? `Hai messo da parte ${fmt(g.saved)}.` : 'Scrivi un importo maggiore di zero.'}</small>}
    <p className="hint">È un promemoria di quanto hai riservato: non sposta denaro e non cambia il saldo dei conti.</p>
  </Sheet>
}

export function Budget() {
  const d = useData(), { open } = useApi(), now = monthOf(d.today)
  const spent = new Map(byCategory(d.txs, now, 'out', d.today).map(c => [c.id, c.cents]))
  const list = [...d.budgets].sort((a, b) => (spent.get(b.categoryId) ?? 0) / b.cents - (spent.get(a.categoryId) ?? 0) / a.cents)
  const total = list.reduce((s, b) => s + b.cents, 0), used = list.reduce((s, b) => s + (spent.get(b.categoryId) ?? 0), 0)
  return <>
    <PageHead title="Budget e risparmi" />
    <section className="card"><h2>Budget di {monthLabel(now).toLowerCase()} <button className="btn small" onClick={() => open(<BudgetSheet />)}><Plus aria-hidden />Budget</button></h2>
      {list.length ? <><p className="summary"><span>Spesi <b>{fmt(used)}</b> su <b>{fmt(total)}</b></span></p><ul className="budgets two">{list.map(b => <BudgetRow key={b.id} b={b} spent={spent.get(b.categoryId) ?? 0} />)}</ul></>
        : <Empty title="Nessun budget"><p>Scegli una categoria e quanto vuoi spenderci al massimo ogni mese: qui vedi quanto ti resta.</p></Empty>}</section>
    <section className="card"><h2>Obiettivi di risparmio <button className="btn small" onClick={() => open(<GoalSheet />)}><Plus aria-hidden />Obiettivo</button></h2>
      {d.goals.length ? <ul className="goals">{d.goals.map(g => {
        const left = g.target - g.saved, months = g.due ? Math.max(1, Math.ceil(diffDays(d.today, g.due) / 30.44)) : 0
        return <li key={g.id}><button className="plain" onClick={() => open(<GoalSheet g={g} />)}><b>{g.name}</b><span>{fmt(g.saved)} <small>di {fmt0(g.target)}</small></span>
          <i className="meter" aria-hidden><i style={{ width: `${Math.min(100, g.saved / g.target * 100)}%` }} /></i>
          <small>{left <= 0 ? 'Obiettivo raggiunto' : !g.due ? `Mancano ${fmt(left)}` : g.due < d.today ? `Data superata, mancano ${fmt(left)}` : `Mancano ${fmt(left)}: circa ${fmt0(Math.ceil(left / months))} al mese fino al ${shortDate(g.due)}`}</small></button>
          <button className="btn small" onClick={() => open(<MoveSheet g={g} />)}>Aggiorna</button></li>
      })}</ul> : <Empty title="Nessun obiettivo"><p>Per esempio un viaggio, un fondo per gli imprevisti o l’auto nuova.</p></Empty>}</section>
  </>
}
