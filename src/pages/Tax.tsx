import { Check, ChevronRight, CircleAlert, Plus } from 'lucide-react'
import { useMemo, useState, type ReactNode } from 'react'
import { shortDate } from '../core/dates'
import { fmt, fmt0 } from '../core/money'
import { compute, homeIncome, LINES, workRate, type Result, type Source } from '../core/tax/engine'
import { REGIONS } from '../core/tax/local'
import { DEDUCTIONS, EXPENSES, RULES, WORKS, YEARS } from '../core/tax/rules'
import { DIP, isKind, type TaxItem, type TaxOf } from '../core/tax/types'
import { newId, save } from '../db'
import { Guilloche } from '../ui/Guilloche'
import { Empty, PageHead, Seg, useApi, useData } from '../ui/kit'
import { comText, CuSheet, ExpenseSheet, HOME_USES, HomeSheet, JOBS, JobSheet, LEASES, LeaseSheet, MONTHS, PersonSheet, ProfileSheet, RealSheet, RENT_TAX, SlipSheet, useTowns, WorkSheet } from './TaxSheets'

const e0 = (euro: number) => fmt0(euro * 100)
const side = (v: number) => v > 0 ? 'a debito' : v < 0 ? 'a favore' : 'in pari'
const Item = ({ title, text, amt, onClick }: { title: string; text?: ReactNode; amt?: string; onClick: () => void }) =>
  <li><button onClick={onClick}><span className="what"><b>{title}</b>{text && <small>{text}</small>}</span>{amt && <span className="amt">{amt}</span>}<ChevronRight aria-hidden className="chev" /></button></li>
const Card = ({ title, add, children }: { title: string; add?: [string, () => void][]; children: ReactNode }) =>
  <section className="card"><h2>{title}{add?.length === 1 && <button className="btn small" onClick={add[0][1]}><Plus aria-hidden />{add[0][0]}</button>}</h2>{children}{add && add.length > 1 && <div className="btns pad">{add.map(([l, f]) => <button key={l} className="btn small" onClick={f}><Plus aria-hidden />{l}</button>)}</div>}</section>

const LATEST = Math.max(...YEARS)
export function TaxPage() {
  const d = useData(), { open, toast } = useApi(), [year, setYear] = useState(() => Math.min(LATEST, Math.max(YEARS[0], +d.today.slice(0, 4))))
  const items = d.tax.filter(t => t.year === year), of = <K extends TaxItem['kind']>(k: K) => items.filter(isKind(k))
  const profile = of('profile')[0], towns = useTowns(!!profile?.data.comune), town = towns?.find(t => t.code === profile?.data.comune), waiting = !!profile?.data.comune && !towns
  const rates = town?.rates[year], r = useMemo(() => compute(year, items, rates), [d.tax, year, rates]), real = of('check')[0]
  const jobs = of('job').sort((a, b) => +DIP.includes(b.data.type) - +DIP.includes(a.data.type) || a.data.name.localeCompare(b.data.name)), slips = of('slip'), before = d.tax.filter(t => t.year === year - 1 && ['profile', 'person', 'home', 'work', 'lease'].includes(t.kind))
  const fresh = before.length > 0 && !items.some(t => ['profile', 'person', 'home', 'work', 'lease'].includes(t.kind))
  const copy = async () => {
    for (const t of before) await save('tax', t.kind === 'profile' ? { ...t, id: `tax_${year}_profile`, year, data: { region: (t as TaxOf<'profile'>).data.region, comune: (t as TaxOf<'profile'>).data.comune, disabled: (t as TaxOf<'profile'>).data.disabled } } : { ...t, id: newId(), year })
    toast('Copiati: controlla che siano ancora giusti')
  }
  const p = profile?.data
  return <>
    <PageHead title="Calcolo conguaglio a debito o a favore 730" back />
    <Seg label="Anno dei redditi" value={String(year)} onChange={y => setYear(+y)} options={YEARS.map(y => [String(y), `Redditi ${y}`])} />
    <Verdict r={r} waiting={waiting} />
    <div className="grid">
      <div>
        <Card title="Redditi" add={[['Reddito', () => open(<JobSheet year={year} />)]]}>
          {jobs.length ? <ul className="jobs">{jobs.map(j => <JobCard key={j.id} year={year} job={j} slips={slips.filter(s => s.data.jobId === j.id)} s={r.sources.find(x => x.id === j.id)!} />)}</ul>
            : <Empty title="Inizia dallo stipendio"><p>Aggiungi ogni datore di lavoro e ogni compenso, anche i più piccoli: sono spesso quelli a creare il debito.{year < LATEST && ` Per il ${year} non servono i cedolini: basta la CU.`}</p></Empty>}</Card>
        <Card title="I tuoi dati"><ul className="list"><Item title={p?.region ? REGIONS[p.region].name : 'Regione e comune da scegliere'} onClick={() => open(<ProfileSheet year={year} item={profile} />)}
          text={p?.comRates ? `Addizionale comunale scritta a mano: ${comText(p.comRates)}` : town ? `${town.name} (${town.prov}): ${comText(rates)}` : 'Servono per le addizionali. Qui vanno anche gli acconti già pagati.'} /></ul>
          {fresh && <button className="btn wide" onClick={copy}>Copia famiglia, casa e lavori dal {year - 1}</button>}</Card>
        <Card title="Familiari a carico" add={[['Familiare', () => open(<PersonSheet year={year} />)]]}>{of('person').length > 0 ? <ul className="list">{of('person').map(x => <Item key={x.id} title={x.data.name} onClick={() => open(<PersonSheet year={year} item={x} />)}
          text={x.data.role === 'coniuge' ? 'Coniuge' : `${x.data.role === 'figlio' ? `Figlio, ${year - +(x.data.birth ?? '').slice(0, 4)} anni nel ${year}` : 'Genitore o nonno'}, a carico al ${x.data.share}%`} />)}</ul> : <p className="hint">Nessuno.</p>}</Card>
      </div>
      <div>
        <Card title="Spese detraibili" add={[['Spesa', () => open(<ExpenseSheet year={year} kind="expense" />)]]}>{of('expense').length > 0 ? <ul className="list">{of('expense').map(x => <Item key={x.id} title={EXPENSES[x.data.code]?.label ?? x.data.code} text={x.data.note} amt={fmt(x.data.amount)} onClick={() => open(<ExpenseSheet year={year} kind="expense" item={x} />)} />)}</ul> : <p className="hint">Medico, farmacia, scuola, mutuo, sport dei figli, assicurazioni, donazioni.</p>}</Card>
        <Card title="Casa e immobili" add={[['Immobile', () => open(<HomeSheet year={year} />)], ['Lavori', () => open(<WorkSheet year={year} />)], ['Affitto che pago', () => open(<LeaseSheet year={year} />)]]}>
          {of('home').length + of('work').length + of('lease').length > 0 ? <ul className="list">
            {of('home').map(x => { const h = homeIncome(x.data), taxed = h.tax + h.land + h.dom; return <Item key={x.id} title={x.data.name ?? HOME_USES[x.data.use]} onClick={() => open(<HomeSheet year={year} item={x} />)}
              text={`${x.data.name ? HOME_USES[x.data.use] + ', ' : ''}${h.ced ? RENT_TAX[x.data.tax!].toLowerCase() : taxed ? `reddito tassato ${e0(taxed)}` : 'niente IRPEF'}`} amt={x.data.rent ? fmt0(x.data.rent) : undefined} /> })}
            {of('work').map(x => { const w = workRate(x.data, year); return <Item key={x.id} title={`${WORKS[x.data.type]?.label ?? 'Lavori'} ${x.data.year}`} onClick={() => open(<WorkSheet year={year} item={x} />)} text={w.on ? `Rata ${w.n} di ${x.data.parts}, detrazione ${e0(w.det)}` : 'Rate finite'} amt={fmt0(x.data.amount)} /> })}
            {of('lease').map(x => <Item key={x.id} title="Affitto che paghi" text={LEASES[x.data.type]} onClick={() => open(<LeaseSheet year={year} item={x} />)} />)}</ul> : <p className="hint">Case, terreni, affitti ricevuti o pagati, ristrutturazioni e bonus degli ultimi 10 anni.</p>}</Card>
        <Card title="Oneri deducibili" add={[['Onere', () => open(<ExpenseSheet year={year} kind="deduction" />)]]}>{of('deduction').length > 0 ? <ul className="list">{of('deduction').map(x => <Item key={x.id} title={DEDUCTIONS[x.data.code]?.label ?? x.data.code} text={x.data.note} amt={fmt(x.data.amount)} onClick={() => open(<ExpenseSheet year={year} kind="deduction" item={x} />)} />)}</ul> : <p className="hint">Fondo pensione, riscatto della laurea, contributi per colf e badanti, assegno all’ex coniuge.</p>}</Card>
      </div>
    </div>
    {r.ready && <Steps r={r} real={real} />}
    <p className="hint foot">È una stima, non una dichiarazione: prima di decidere confrontala con il CAF o con il 730 precompilato. {RULES[year].draft ? `Per il ${year} uso le regole della bozza del 730/${year + 1}, che può ancora cambiare.` : `Regole delle istruzioni ufficiali del 730/${year + 1}.`} Addizionali regionali e comunali: elenchi del Dipartimento delle Finanze, dicembre 2026.</p>
  </>
}

function Verdict({ r, waiting }: { r: Result; waiting: boolean }) {
  if (!r.ready || waiting) return <section className="verdict"><Guilloche /><p>Conguaglio sui redditi {r.year}</p><strong className="soft">{waiting ? 'Calcolo…' : 'Ancora nessun reddito'}</strong>{!waiting && <p>Aggiungi un reddito e i dati di un cedolino: il risultato compare qui e si aggiorna a ogni modifica.</p>}</section>
  const b = r.balance
  return <><section className="verdict"><Guilloche />
    <p>{r.forecast ? 'Previsione' : 'Stima'} sui redditi {r.year}</p>
    <strong>{e0(Math.abs(b))} <em>{side(b)}</em></strong>
    <p>{b > 0 ? `Ti verrebbero trattenuti dallo stipendio da luglio ${r.year + 1}, anche a rate.` : b < 0 ? `Ti verrebbero rimborsati in busta paga da luglio ${r.year + 1}.` : 'Quanto hai già pagato corrisponde a quanto devi.'}{r.nextTotal > 0 && <> In più ci sono <b>{e0(r.nextTotal)}</b> di acconti per il {r.year + 1}.</>}</p>
    <ul>{r.parts.filter(p => p.value !== 0).map(p => <li key={p.key}><span>{p.label}</span><b>{e0(Math.abs(p.value))} {side(p.value)}</b>{p.skipped && <small>fino a 12 € non si trattiene e non si rimborsa</small>}</li>)}{r.next.map(p => <li key={p.label} className="next"><span>{p.label}</span><b>{e0(p.value)}</b></li>)}</ul>
  </section>
    {r.warn.map(w => <p key={w} className="notice small"><CircleAlert aria-hidden /><span>{w}</span></p>)}
    {r.why.length > 0 && <section className="card pad"><h2>Perché esce questo risultato</h2><ul className="steps">{r.why.map(w => <li key={w}>{w}</li>)}</ul></section>}</>
}

function JobCard({ year, job, slips, s }: { year: number; job: TaxOf<'job'>; slips: TaxOf<'slip'>[]; s: Source }) {
  const { open } = useApi(), j = job.data, dip = DIP.includes(j.type), a = j.from < `${year}-01-01` ? 1 : +j.from.slice(5, 7), b = j.to > `${year}-12-31` ? 12 : +j.to.slice(5, 7)
  const cells = [...Array.from({ length: 12 }, (_, i) => i + 1), ...(j.m13 ? [13] : []), ...(j.m14 ? [14] : [])], have = new Map(slips.map(x => [x.data.month, x]))
  const status = s.from === 'cu' ? (dip ? 'Dalla CU' : '') : s.from === 'slips' ? 'Tutti i cedolini inseriti' : s.from === 'forecast' ? `Previsione a fine anno da ${s.seen === 1 ? 'un mese' : s.seen + ' mensilità'}` : 'Nessun cedolino'
  return <li><button className="top" onClick={() => open(<JobSheet year={year} item={job} slips={slips} />)}><span className="what"><b>{j.name}</b><small>{JOBS[j.type].label}{j.type !== 'occasionale' && (a > 1 || b < 12) && `, dal ${shortDate(j.from, String(year))} al ${shortDate(j.to, String(year))}`}</small></span><ChevronRight aria-hidden className="chev" /></button>
    {s.from !== 'empty' && <dl><div><dt>Imponibile</dt><dd>{e0(s.income)}</dd></div><div><dt>IRPEF trattenuta</dt><dd>{e0(s.irpef)}</dd></div>{s.ti + s.somma > 0 && <div><dt>Bonus in busta</dt><dd>{e0(s.ti + s.somma)}</dd></div>}</dl>}
    {status && <p className="status">{status}</p>}
    {dip && <><div className="months" role="group" aria-label={`Cedolini ${j.name}`}>{cells.filter(m => m > 12 || (m >= a && m <= b)).map(m => { const x = have.get(m), covered = !x && s.from !== 'empty' && s.from !== 'cu' && !s.missing.includes(m)
      return <button key={m} className={x ? 'on' : covered ? 'cov' : ''} aria-label={`${MONTHS[m]}: ${x ? 'inserito' : covered ? 'compreso nei totali' : 'da inserire'}`} onClick={() => open(<SlipSheet year={year} job={job} month={m} item={x} />)}>{m === 13 ? '13ª' : m === 14 ? '14ª' : MONTHS[m].slice(0, 3)}{x && <Check aria-hidden />}</button> })}</div>
      <button className="link" onClick={() => open(<CuSheet year={year} job={job} />)}>{j.cu ? `CU ${year + 1} inserita: modifica` : `Ho la CU ${year + 1}: inserisci`}</button></>}</li>
}

function Steps({ r, real }: { r: Result; real?: TaxOf<'check'> }) {
  const { open } = useApi(), v = real?.data.values, rows = LINES.filter(([n]) => r.l[n] || v?.[n] != null)
  const off = v ? rows.filter(([n]) => v[n] != null && Math.abs(v[n] - r.l[n]) > 2) : []
  return <section className="card pad"><h2>Il calcolo, rigo per rigo</h2>
    <p className="hint">I numeri sono quelli del prospetto di liquidazione (730-3) che ti dà il CAF. {v ? '' : 'Se hai già presentato il 730 di quest’anno, copia i suoi valori: vedi subito dove l’app è diversa.'}</p>
    {v && <p className={'match' + (off.length ? ' off' : '')}>{off.length ? <><CircleAlert aria-hidden />Prima differenza al rigo {off[0][0]}: {off[0][1].toLowerCase()}. Quelle dopo spesso dipendono da questa.</> : <><Check aria-hidden />Coincide con il tuo 730, a meno di 2 € di arrotondamento.</>}</p>}
    <details open={!!v}><summary>{v ? 'Confronto con il tuo 730' : 'Mostra tutti i righi'}</summary><table className="calc"><thead><tr><th>Rigo</th><th>Voce</th><th>App</th>{v && <><th>Tuo 730</th><th>Diff.</th></>}</tr></thead>
      <tbody>{rows.map(([n, l]) => { const x = v?.[n], diff = x == null ? null : r.l[n] - x; return <tr key={n} className={[11, 14, 50, 60, 91].includes(n) ? 'key' : ''}><td>{n}</td><td>{l}</td><td>{e0(r.l[n])}</td>{v && <><td>{x == null ? '' : e0(x)}</td><td className={diff && Math.abs(diff) > 2 ? 'bad' : ''}>{diff == null ? '' : diff === 0 ? 'uguale' : (diff > 0 ? '+' : '') + e0(diff)}</td></>}</tr> })}</tbody></table></details>
    <button className="btn" onClick={() => open(<RealSheet year={r.year} item={real} />)}>{v ? 'Modifica i valori del 730 vero' : 'Confronta con il 730 vero'}</button></section>
}
