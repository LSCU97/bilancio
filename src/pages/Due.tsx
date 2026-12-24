import { CalendarPlus, Plus } from 'lucide-react'
import { useMemo, useState } from 'react'
import { addDays, shortDate, todayISO } from '../core/dates'
import { toICS } from '../core/ics'
import { fmt, toInput } from '../core/money'
import { FREQ, activeFrom, dueItems, monthlyCost, occTx, occurrences, type Due as D } from '../core/recurring'
import type { Freq, Recurring } from '../core/types'
import { newId, remove, runAutomatic, save } from '../db'
import { AccountSelect, CatIcon, CatPicker, Empty, Field, Money, PREVIEW, PageHead, Seg, Sheet, positive, saveFile, share, shareable, useApi, useData } from '../ui/kit'

export function useDue(horizon: number) {
  const { recs, seen, today } = useData()
  return useMemo(() => dueItems(recs, seen, today, horizon), [recs, seen, today, horizon])
}
const when = (n: number) => n === 0 ? 'oggi' : n === 1 ? 'domani' : n === -1 ? 'scaduta ieri' : n < 0 ? `scaduta da ${-n} giorni` : `tra ${n} giorni`

export function DueRow({ due: { rec, date, days } }: { due: D }) {
  const { cat, today } = useData(), { open } = useApi()
  const pay = () => open(<PaySheet rec={rec} date={date} />), body = <><CatIcon cat={cat(rec.categoryId)} />
    <span className="what"><b>{rec.name}</b><small>{shortDate(date, today)}, <em>{when(days)}</em>{rec.auto && ', automatica'}</small></span>
    <span className={'amt ' + rec.type}>{rec.type === 'in' ? '+' : '−'}{fmt(rec.cents)}</span></>
  return <li className={'due' + (days < 0 && !rec.auto ? ' late' : '')}>{rec.auto ? <div className="line">{body}</div> : <button className="line" onClick={pay}>{body}</button>}
    {!rec.auto && days <= 3 && <button className="btn small" onClick={pay}>{rec.type === 'in' ? 'Ricevuta' : 'Pagata'}</button>}</li>
}

function PaySheet({ rec, date }: { rec: Recurring; date: string }) {
  const { today } = useData(), { close, toast } = useApi(), t = occTx(rec, date)
  const [v, setV] = useState(toInput(rec.cents)), [day, setDay] = useState(today), [acc, setAcc] = useState(rec.accountId), [tried, setTried] = useState(false)
  return <Sheet title={rec.name} submit="Registra" onSubmit={async () => {
    setTried(true); const cents = positive(v); if (!cents || !day) return
    await save('txs', { ...t, cents, date: day, accountId: acc }); close()
    toast(rec.type === 'in' ? 'Entrata registrata' : 'Pagamento registrato', () => remove('txs', t.id, true))
  }} extra={<button type="button" className="btn" onClick={async () => { await remove('txs', t.id); close(); toast('Scadenza saltata', () => remove('txs', t.id, true)) }}>Salta questa</button>}>
    <p className="hint">Scadenza del {shortDate(date)}. Se l’importo è diverso dal solito, correggilo qui.</p>
    <Money big label="Importo in euro" value={v} onChange={setV} />{tried && !positive(v) && <small className="err" role="alert">Scrivi un importo maggiore di zero.</small>}
    <div className="row2"><Field label="Conto"><AccountSelect value={acc} onChange={setAcc} /></Field><Field label="Data del pagamento"><input type="date" value={day} onChange={e => setDay(e.target.value)} /></Field></div>
  </Sheet>
}

function RecSheet({ rec }: { rec?: Recurring }) {
  const d = useData(), { close, toast } = useApi(), first = d.accounts.find(a => !a.archived)?.id ?? ''
  const [type, setType] = useState<'in' | 'out'>(rec?.type ?? 'out'), [name, setName] = useState(rec?.name ?? ''), [v, setV] = useState(rec ? toInput(rec.cents) : '')
  const [cat, setCat] = useState(rec?.categoryId), [acc, setAcc] = useState(rec?.accountId ?? first), [freq, setFreq] = useState<Freq>(rec?.freq ?? 'm1')
  const [start, setStart] = useState(rec?.start ?? d.today), [end, setEnd] = useState(rec?.end ?? ''), [auto, setAuto] = useState(rec?.auto ? 'si' : 'no'), [tried, setTried] = useState(false)
  const cents = positive(v), badEnd = !!end && end < start
  return <Sheet title={rec ? 'Modifica scadenza' : 'Nuova scadenza'} onSubmit={async () => {
    setTried(true); if (!cents || !name.trim() || !start || !acc || badEnd) return
    const id = rec?.id ?? newId(), used = [...d.seen].map(x => ({ id: x, updatedAt: 0 }))
    await save('recurrings', { id, type, name: name.trim(), cents, categoryId: cat, accountId: acc, freq, start, ...(end && freq !== 'once' && { end }), auto: auto === 'si', activeFrom: activeFrom({ id, freq, start }, rec, used, d.today) })
    await runAutomatic(); close(); toast('Scadenza salvata')
  }} extra={rec && <button type="button" className="btn danger" onClick={async () => { await remove('recurrings', rec.id); close(); toast('Scadenza eliminata, i movimenti già registrati restano', () => save('recurrings', rec)) }}>Elimina</button>}>
    <Seg label="Tipo" value={type} onChange={t => { setType(t); setCat(undefined) }} options={[['out', 'Da pagare'], ['in', 'Da ricevere']]} />
    <Field label="Nome" error={tried && !name.trim() && 'Dai un nome alla scadenza.'}><input value={name} maxLength={80} data-auto={!rec || undefined} onChange={e => setName(e.target.value)} placeholder={type === 'out' ? 'Bolletta della luce' : 'Stipendio'} /></Field>
    <div className="row2"><Field label="Importo" error={tried && !cents && 'Scrivi un importo maggiore di zero.'}><Money value={v} onChange={setV} /></Field>
      <Field label="Si ripete"><select value={freq} onChange={e => setFreq(e.target.value as Freq)}>{Object.entries(FREQ).map(([k, f]) => <option key={k} value={k}>{f.label}</option>)}</select></Field>
      <Field label={freq === 'once' ? 'Data' : 'Prima scadenza'} error={tried && !start && 'Scegli una data.'} hint={!rec && freq !== 'once' && start && start < d.today && 'Le scadenze passate non vengono create.'}><input type="date" value={start} onChange={e => setStart(e.target.value)} /></Field>
      {freq !== 'once' && <Field label="Fino al (facoltativo)" error={badEnd && 'Deve essere dopo la prima scadenza.'}><input type="date" value={end} onChange={e => setEnd(e.target.value)} /></Field>}</div>
    <CatPicker type={type} value={cat} onChange={setCat} />
    <Field label="Conto"><AccountSelect value={acc} onChange={setAcc} /></Field>
    <Seg label="Registrazione" value={auto} onChange={setAuto} options={[['no', 'La confermo io'], ['si', 'Si registra da sola']]} />
    <p className="hint">{auto === 'si' ? 'Alla scadenza il movimento viene aggiunto da solo quando apri l’app. Adatto a importi fissi come abbonamenti e rate.' : 'Quando paghi, tocchi la scadenza e, se serve, correggi l’importo. Adatto alle bollette.'}</p>
  </Sheet>
}

export function Due() {
  const d = useData(), { open, toast } = useApi(), due = useDue(45)
  const late = due.filter(x => x.days < 0), next = due.filter(x => x.days >= 0)
  const upcoming = (r: Recurring) => occurrences({ ...r, activeFrom: r.activeFrom > d.today ? r.activeFrom : d.today }, addDays(d.today, 800))[0]
  const fixed = d.recs.filter(r => r.type === 'out' && (!r.end || r.end >= d.today)).reduce((s, r) => s + monthlyCost(r), 0)
  const calendar = async (list: Recurring[]) => {
    const items = list.flatMap(rec => { const first = upcoming(rec); return first ? [{ rec, first }] : [] })
    if (!items.length) return toast('Nessuna scadenza futura da aggiungere')
    if (PREVIEW) return toast('Nell’anteprima non si possono creare file: funziona nell’app installata')
    const text = toICS(items, new Date()), name = `scadenze-${todayISO()}.ics`, f = shareable(name, text, 'text/calendar')
    if (f?.name.endsWith('.ics') && matchMedia('(pointer: coarse)').matches) await share(f); else saveFile(name, text, 'text/calendar')
  }
  return <>
    <PageHead title="Scadenze"><button className="btn main" onClick={() => open(<RecSheet />)}><Plus aria-hidden />Scadenza</button></PageHead>
    {!d.recs.length ? <Empty title="Nessuna scadenza"><p>Aggiungi bollette, affitto, abbonamenti e rate: qui vedi cosa scade e quando.</p></Empty> : <>
      {late.length > 0 && <section className="card"><h2>Scadute</h2><ul className="list">{late.map(x => <DueRow key={x.rec.id + x.date} due={x} />)}</ul></section>}
      <section className="card"><h2>Prossimi 45 giorni</h2>{next.length ? <ul className="list">{next.map(x => <DueRow key={x.rec.id + x.date} due={x} />)}</ul> : <Empty title="Niente in arrivo" />}</section>
      <section className="card"><h2>Tutte le scadenze <button className="btn small" onClick={() => calendar(d.recs)}><CalendarPlus aria-hidden />Nel calendario</button></h2>
        <p className="summary"><span>Spese fisse: in media <b>{fmt(Math.round(fixed))}</b> al mese</span></p>
        <ul className="list">{d.recs.map(r => { const n = upcoming(r); return <li key={r.id}><button onClick={() => open(<RecSheet rec={r} />)}><CatIcon cat={d.cat(r.categoryId)} />
          <span className="what"><b>{r.name}</b><small>{FREQ[r.freq].label}{n ? `, prossima ${shortDate(n, d.today)}` : ', conclusa'}</small></span><span className={'amt ' + r.type}>{r.type === 'in' ? '+' : '−'}{fmt(r.cents)}</span></button></li> })}</ul>
        <p className="hint">L’app non può avvisarti quando è chiusa. Con “Nel calendario” le scadenze finiscono nel calendario del telefono, che ti avvisa alle 9 del giorno prima. Se poi cambi una scadenza qui, aggiungila di nuovo.</p></section></>}
  </>
}
