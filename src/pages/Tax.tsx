import { Check, ChevronRight, CircleAlert, Plus } from 'lucide-react'
import { useMemo, useState, type ReactNode } from 'react'
import { shortDate } from '../core/dates'
import { fmt, fmt0 } from '../core/money'
import { compute, homeIncome, LINES, slipMath, workRate, type Result, type Source } from '../core/tax/engine'
import { REGIONS } from '../core/tax/local'
import { DEDUCTIONS, EXPENSES, RULES, WORKS, YEARS } from '../core/tax/rules'
import { DIP, isKind, type TaxItem, type TaxOf } from '../core/tax/types'
import { newId, save } from '../db'
import { Guilloche } from '../ui/Guilloche'
import { Empty, PageHead, Seg, useApi, useData } from '../ui/kit'
import { comText, CuSheet, ExpenseSheet, HOME_USES, HomeSheet, jobMonths, JOBS, JobSheet, LEASES, LeaseSheet, MONTHS, PersonSheet, ProfileSheet, RealSheet, RENT_TAX, SlipSheet, toMonth, useTowns, WorkSheet } from './TaxSheets'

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
  const jobs = of('job').sort((a, b) => a.data.name.localeCompare(b.data.name)), bosses = jobs.filter(j => DIP.includes(j.data.type)), others = jobs.filter(j => !DIP.includes(j.data.type)), slips = of('slip'), before = d.tax.filter(t => t.year === year - 1 && ['profile', 'person', 'home', 'work', 'lease'].includes(t.kind))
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
    <Card title="Cedolini" add={bosses.length ? [['Cedolino', () => open(<SlipSheet year={year} />)]] : undefined}>
      {bosses.length ? <><ul className="jobs">{bosses.map(j => <Payslips key={j.id} year={year} job={j} slips={slips.filter(s => s.data.jobId === j.id)} s={r.sources.find(x => x.id === j.id)!} />)}</ul>
        <div className="btns pad line"><button className="btn small" onClick={() => open(<JobSheet year={year} />)}><Plus aria-hidden />Altro datore di lavoro</button></div></>
        : <Empty title="Inserisci il primo cedolino"><p>NoiPA, azienda o altro ente: ogni cedolino ha il suo modulo, con le voci nello stesso ordine del foglio.</p><div className="btns"><button className="btn main" onClick={() => open(<SlipSheet year={year} />)}>Inserisci un cedolino</button><button className="btn" onClick={() => open(<JobSheet year={year} />)}>Ho solo la CU</button></div></Empty>}</Card>
    <Why r={r} waiting={waiting} />
    <div className="grid">
      <div>
        <Card title="Altri compensi" add={[['Compenso', () => open(<JobSheet year={year} other />)]]}>{others.length > 0 ? <ul className="list">{others.map(j => { const x = r.sources.find(s => s.id === j.id)!; return <Item key={j.id} title={j.data.name} text={`${JOBS[j.data.type].label}. IRPEF trattenuta ${e0(x.irpef)}`} amt={fmt(j.data.cu?.income ?? 0)} onClick={() => open(<JobSheet year={year} item={j} />)} /> })}</ul>
          : <p className="hint">Contratti con l’università, commissioni, prestazioni occasionali. Inseriscili anche se piccoli: sono spesso quelli a creare il debito.</p>}</Card>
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
  if (!r.ready || waiting) return <section className="verdict"><Guilloche /><p>Conguaglio sui redditi {r.year}</p><strong className="soft">{waiting ? 'Calcolo…' : 'Ancora nessun cedolino'}</strong>{!waiting && <p>Inserisci almeno un cedolino: il risultato compare qui e si aggiorna a ogni modifica.</p>}</section>
  const b = r.balance
  return <section className="verdict"><Guilloche />
    <p>{r.forecast ? 'Previsione' : 'Stima'} sui redditi {r.year}</p>
    <strong>{e0(Math.abs(b))} <em>{side(b)}</em></strong>
    <p>{b > 0 ? `Ti verrebbero trattenuti dallo stipendio da luglio ${r.year + 1}, anche a rate.` : b < 0 ? `Ti verrebbero rimborsati in busta paga da luglio ${r.year + 1}.` : 'Quanto hai già pagato corrisponde a quanto devi.'}{r.nextTotal > 0 && <> In più ci sono <b>{e0(r.nextTotal)}</b> di acconti per il {r.year + 1}.</>}</p>
    <ul>{r.parts.filter(p => p.value !== 0).map(p => <li key={p.key}><span>{p.label}</span><b>{e0(Math.abs(p.value))} {side(p.value)}</b>{p.skipped && <small>fino a 12 € non si trattiene e non si rimborsa</small>}</li>)}{r.next.map(p => <li key={p.label} className="next"><span>{p.label}</span><b>{e0(p.value)}</b></li>)}</ul>
  </section>
}
const Why = ({ r, waiting }: { r: Result; waiting: boolean }) => !r.ready || waiting ? null : <>
  {r.warn.map(w => <p key={w} className="notice small"><CircleAlert aria-hidden /><span>{w}</span></p>)}
  {r.why.length > 0 && <section className="card pad"><h2>Perché esce questo risultato</h2><ul className="steps">{r.why.map(w => <li key={w}>{w}</li>)}</ul></section>}</>

const FULL = (m: number) => m === 13 ? '13ª' : m === 14 ? '14ª' : MONTHS[m].slice(0, 3)
/** I cedolini di un datore di lavoro: mesi da riempire, importi inseriti e conguaglio atteso in busta. */
function Payslips({ year, job, slips, s }: { year: number; job: TaxOf<'job'>; slips: TaxOf<'slip'>[]; s: Source }) {
  const { open } = useApi(), j = job.data, months = jobMonths(j, year), cells = [...months].sort((a, b) => a - b), have = new Map(slips.map(x => [x.data.month, x]))
  const edit = (month: number) => open(<SlipSheet year={year} jobId={job.id} month={month} />), rows = months.map(m => have.get(m)).filter(x => !!x), part = j.from > `${year}-01-01` || j.to < `${year}-12-31`
  const left = cells.filter(m => s.from === 'empty' || s.missing.includes(m)).length, when = j.type === 'noipa' ? `di febbraio ${year + 1}` : j.to < `${year}-12-31` ? 'di fine contratto' : 'di dicembre'
  const last = slips.filter(x => x.data.ytd).map(x => months.indexOf(x.data.month)).sort((a, b) => b - a)[0] ?? -1
  return <li><button className="top" onClick={() => open(<JobSheet year={year} item={job} slips={slips} />)}><span className="what"><b>{j.name}</b><small>{JOBS[j.type].label}{part && `, dal ${shortDate(j.from, String(year))} al ${shortDate(j.to, String(year))}`}</small></span><ChevronRight aria-hidden className="chev" /></button>
    {j.cu ? <p className="status">Il calcolo usa la CU: imponibile {e0(s.income)}, IRPEF {e0(s.irpef)}.</p> : <p className="status">{rows.length ? left ? `${left === 1 ? 'Manca un cedolino' : `Mancano ${left} cedolini`}: stimo l’anno intero con la media degli altri.` : 'Ci sono tutti i cedolini dell’anno.' : 'Tocca un mese e copia gli importi dal cedolino.'}</p>}
    <div className="months" role="group" aria-label={`Cedolini ${j.name}`}>{cells.map(m => { const x = have.get(m), covered = !x && !j.cu && s.from !== 'empty' && !s.missing.includes(m)
      return <button key={m} className={x ? 'on' : covered ? 'cov' : ''} aria-label={`${MONTHS[m]}: ${x ? 'inserito' : covered ? 'compreso nei totali' : 'da inserire'}`} onClick={() => edit(m)}>{FULL(m)}{x ? <Check aria-hidden /> : !covered && <Plus aria-hidden />}</button> })}</div>
    {rows.length > 0 && <table className="slips"><thead><tr><th>Cedolino</th><th className="opt">Lordo</th><th>Imponibile</th><th>IRPEF</th><th>Netto</th></tr></thead>
      <tbody>{rows.map(({ id, data: x }) => { const p = x.parts, gross = p && slipMath(p, {}).gross
        return <tr key={id} className={months.indexOf(x.month) < last ? 'old' : ''} onClick={() => edit(x.month)}><td><button>{x.ytd ? `Fino ${toMonth(x.month)}` : MONTHS[x.month]}</button></td><td className="opt">{gross == null ? '–' : fmt(gross)}</td><td>{fmt(x.income)}</td><td>{fmt(x.irpef)}</td><td>{p?.net == null ? '–' : fmt(p.net)}</td></tr> })}</tbody>
      {!j.cu && s.paid && <tfoot><tr><td>{slips.some(x => x.data.ytd || x.data.ac) ? 'Da inizio anno' : 'Totale inserito'}</td><td className="opt" /><td>{e0(s.paid.income)}</td><td>{e0(s.paid.irpef)}</td><td /></tr>{left > 0 && <tr className="est"><td>Stima dell’anno</td><td className="opt" /><td>{e0(s.income)}</td><td>{e0(s.irpef)}</td><td /></tr>}</tfoot>}</table>}
    {!j.cu && s.later != null && <p className="later"><span>Conguaglio previsto nel cedolino {when}</span><b>{Math.abs(s.later) <= 12 ? 'quasi zero' : `circa ${e0(Math.abs(s.later))} ${side(s.later)}`}</b><small>Lo fa il datore di lavoro sul solo stipendio che ti paga: non è nel risultato del 730.</small></p>}
    <button className="link" onClick={() => open(<CuSheet year={year} job={job} />)}>{j.cu ? `CU ${year + 1} inserita: modifica` : `Ho la CU ${year + 1}: inserisci`}</button></li>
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
