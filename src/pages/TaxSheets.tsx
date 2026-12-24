import { Check as Check2, CircleAlert } from 'lucide-react'
import { useEffect, useMemo, useState, type ReactNode } from 'react'
import { fmt, fmt0, parseMoney, toInput } from '../core/money'
import { slipMath, workRate } from '../core/tax/engine'
import { loadTowns, parseCom, provRegion, REGIONS, type Town } from '../core/tax/local'
import { DEDUCTIONS, EXPENSES, WORKS } from '../core/tax/rules'
import { DIP, isKind, type HomeUse, type Job, type JobType, type Payloads, type RentTax, type Slip, type SlipParts, type TaxItem, type TaxKind, type TaxOf, type TaxProfile } from '../core/tax/types'
import { newId, remove, save } from '../db'
import { Field, Money, Seg, Sheet, useApi, useData } from '../ui/kit'

export const MONTHS = ['', 'Gennaio', 'Febbraio', 'Marzo', 'Aprile', 'Maggio', 'Giugno', 'Luglio', 'Agosto', 'Settembre', 'Ottobre', 'Novembre', 'Dicembre', 'Tredicesima', 'Quattordicesima']
export const JOBS: Record<JobType, { label: string; hint: string }> = {
  noipa: { label: 'Dipendente pubblico, cedolino NoiPA', hint: 'Scuola, ministeri, forze armate e altri enti gestiti da NoiPA.' },
  pubblico: { label: 'Dipendente di altro ente pubblico', hint: 'ASL, Comune, Regione, università come dipendente.' },
  privato: { label: 'Dipendente privato o indennità INPS', hint: 'Azienda, NASpI, malattia o maternità pagate dall’INPS.' },
  cococo: { label: 'Contratto di collaborazione (co.co.co.)', hint: 'Per esempio docenza o tutorato a contratto. Nella CU è nel punto 1 o 2, come uno stipendio.' },
  assimilato: { label: 'Altro reddito assimilato', hint: 'Nella CU è nel punto 4: per esempio alcuni compensi per commissioni o cariche.' },
  occasionale: { label: 'Prestazione occasionale', hint: 'Hai firmato una ricevuta con ritenuta del 20%. Nella CU è nella parte “lavoro autonomo”, causale M, M1, M2, O o O1.' },
}
export const HOME_USES: Record<HomeUse, string> = { main: 'Abitazione principale', pert: 'Pertinenza (box, cantina)', vacant: 'Seconda casa a disposizione', family: 'In uso gratuito a un familiare che ci abita', rent: 'Affittato', other: 'Altro fabbricato non affittato', land: 'Terreno' }
export const RENT_TAX: Record<RentTax, string> = { ced21: 'Cedolare secca 21%', ced10: 'Cedolare secca 10%, canone concordato', ced26: 'Cedolare secca 26%, affitti brevi dal secondo immobile', irpef: 'IRPEF ordinaria', irpefconc: 'IRPEF, canone concordato in città ad alta densità' }
export const LEASES = { libero: 'Contratto libero, casa di residenza', concordato: 'Contratto a canone concordato', giovani: 'Giovani tra 20 e 31 anni non compiuti', trasferito: 'Trasferito per lavoro (almeno 100 km, altra regione)' }

export const saveItem = <K extends TaxKind>(kind: K, year: number, data: Payloads[K], id?: string) => save('tax', { id: id ?? newId(), year, kind, data })
/** Campi in testo: gli importi si leggono solo al salvataggio. */
function useForm<T extends object>(init: T) { const [v, set] = useState(init); return [v, (p: Partial<T>) => set(o => ({ ...o, ...p }))] as const }
const txt = (c?: number) => c == null ? '' : toInput(c)
const num = (s: string) => s.trim() ? parseMoney(s) : undefined
const bad = (s: string, neg = false) => { const n = num(s); return n === null || (!neg && n != null && n < 0) }
const val = (s: string) => num(s) ?? undefined
const Cash = ({ label, value, on, hint, need, tried, neg, auto }: { label: string; value: string; on: (v: string) => void; hint?: ReactNode; need?: boolean; tried?: boolean; neg?: boolean; auto?: boolean }) =>
  <Field label={label} hint={hint} error={tried && (bad(value, neg) ? 'Importo non valido: scrivi per esempio 1.250,00.' : need && !val(value) && 'Scrivi un importo maggiore di zero.')}><Money value={value} onChange={on} sign={neg} auto={auto} /></Field>
const Check = ({ on, set, children }: { on: boolean; set: (v: boolean) => void; children: ReactNode }) => <label className="check"><input type="checkbox" checked={on} onChange={e => set(e.target.checked)} />{children}</label>
const Num = ({ label, value, on, max, hint, unit }: { label: string; value: string; on: (v: string) => void; max: number; hint?: ReactNode; unit?: string }) => <Field label={label + (unit ? ` (${unit})` : '')} hint={hint}><input inputMode="numeric" value={value} onChange={e => { const n = e.target.value.replace(/\D/g, ''); on(n && +n > max ? String(max) : n) }} /></Field>
function Del({ item, what }: { item?: TaxItem; what: string }) {
  const { close, toast } = useApi()
  return item ? <button type="button" className="btn danger" onClick={async () => { await remove('tax', item.id); close(); toast(what, () => save('tax', item)) }}>Elimina</button> : null
}

export function useTowns(on: boolean) { const [t, set] = useState<Town[]>(); useEffect(() => { if (on) loadTowns().then(set, console.error) }, [on]); return t }
export function comText(r?: string) {
  if (!r || r === '-') return 'aliquota non pubblicata'
  if (r === '?') return 'aliquota diversa per zona: scrivila a mano'
  const p = parseCom(r); if (p.rates.every(x => !x)) return 'nessuna addizionale'
  return p.rates.map(x => String(x).replace('.', ',') + '%').join(' / ') + (p.exempt ? `, esente fino a ${fmt0(p.exempt * 100)}` : '') + (p.special ? ', più esenzioni per casi particolari' : '')
}

export function ProfileSheet({ year, item }: { year: number; item?: TaxOf<'profile'> }) {
  const { close, toast } = useApi(), p: TaxProfile = item?.data ?? {}, towns = useTowns(true)
  const own = p.comRates ? parseCom(p.comRates) : undefined
  const [v, set] = useForm({ region: p.region ?? '', comune: p.comune ?? '', q: '', edit: false, manual: !!p.comRates, rate: own ? String(own.rates[0]).replace('.', ',') : '', ex: own?.exempt ? String(own.exempt) : '', disabled: !!p.disabled,
    credit: txt(p.credit), acc1: txt(p.acc1), acc2: txt(p.acc2), comAccPaid: txt(p.comAccPaid), cedAcc: txt(p.cedAcc) }), [tried, setTried] = useState(false)
  const town = towns?.find(t => t.code === v.comune), q = v.q.trim().toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '')
  const found = useMemo(() => q.length < 2 || !towns ? [] : towns.map(t => ({ t, n: t.name.toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '') })).filter(x => x.n.includes(q)).sort((a, b) => +(b.n === q) - +(a.n === q) || +b.n.startsWith(q) - +a.n.startsWith(q) || (a.n < b.n ? -1 : 1)).slice(0, 7).map(x => x.t), [q, towns])
  const rate = +v.rate.replace(',', '.'), rateBad = v.manual && !(v.rate.trim() && rate >= 0 && rate <= 1.2), cash = [v.credit, v.acc1, v.acc2, v.comAccPaid, v.cedAcc]
  return <Sheet title={`I tuoi dati per il ${year}`} extra={null} onSubmit={async () => {
    setTried(true); if (rateBad || cash.some(x => bad(x))) return
    await saveItem('profile', year, { region: v.region || undefined, comune: v.comune || undefined, comRates: v.manual ? `${rate}${v.ex ? '@' + v.ex : ''}` : undefined, disabled: v.disabled || undefined, credit: val(v.credit), acc1: val(v.acc1), acc2: val(v.acc2), comAccPaid: val(v.comAccPaid), cedAcc: val(v.cedAcc) }, `tax_${year}_profile`)
    close(); toast('Dati salvati')
  }}>
    <Field label="Regione di residenza" hint={`Quella al 1° gennaio ${year}: serve per l’addizionale regionale.`}><select value={v.region} onChange={e => set({ region: e.target.value })}><option value="">Scegli la regione</option>{Object.entries(REGIONS).map(([k, r]) => <option key={k} value={k}>{r.name}</option>)}</select></Field>
    {town && !v.edit ? <div className="picked"><span className="what"><small>Comune di residenza</small><b>{town.name} ({town.prov})</b><small>Addizionale {year}: {comText(town.rates[year])}</small></span><button type="button" className="btn small" onClick={() => set({ edit: true })}>Cambia</button></div>
    : <div className="town"><Field label="Comune di residenza" hint="Scrivi le prime lettere e scegli dall’elenco."><input value={v.q} placeholder="Cerca il comune" autoComplete="off" onChange={e => set({ q: e.target.value })} /></Field>
      {found.length > 0 && <ul className="found">{found.map(t => <li key={t.code}><button type="button" onClick={() => set({ comune: t.code, q: '', edit: false, region: provRegion(t.prov) ?? v.region })}><b>{t.name} ({t.prov})</b><small>{comText(t.rates[year])}</small></button></li>)}</ul>}
      {q.length > 2 && towns && !found.length && <small>Nessun comune con questo nome.</small>}</div>}
    <Check on={v.manual} set={manual => set({ manual })}>L’aliquota del mio comune è diversa</Check>
    {v.manual && <div className="row2"><Field label="Aliquota comunale (%)" error={tried && rateBad && 'Scrivi una percentuale tra 0 e 1,2.'}><input inputMode="decimal" value={v.rate} placeholder="0,8" onChange={e => set({ rate: e.target.value })} /></Field><Num label="Esente fino a" unit="€" max={99999} value={v.ex} on={ex => set({ ex })} /></div>}
    <Check on={v.disabled} set={disabled => set({ disabled })}>Ho una disabilità riconosciuta (conta per il Veneto)</Check>
    <h3>Dal 730 dell’anno prima</h3><p className="hint">Lascia vuoto se non ti riguarda. Trovi gli acconti nella CU, punti 121, 122, 124 e 126, o nelle ricevute F24.</p>
    <div className="row2"><Cash label="Prima rata acconto IRPEF" value={v.acc1} on={acc1 => set({ acc1 })} tried={tried} /><Cash label="Seconda o unica rata" value={v.acc2} on={acc2 => set({ acc2 })} tried={tried} />
      <Cash label="Acconto comunale" value={v.comAccPaid} on={comAccPaid => set({ comAccPaid })} tried={tried} /><Cash label="Acconti cedolare secca" value={v.cedAcc} on={cedAcc => set({ cedAcc })} tried={tried} />
      <Cash label="Credito IRPEF non rimborsato" value={v.credit} on={credit => set({ credit })} tried={tried} /></div>
  </Sheet>
}

const direct = (t: JobType) => !DIP.includes(t)
/** Datore di lavoro (con cedolini) oppure altro compenso, che si inserisce tutto insieme. */
export function JobSheet({ year, item, slips = [], other }: { year: number; item?: TaxOf<'job'>; slips?: TaxOf<'slip'>[]; other?: boolean }) {
  const { tax } = useData(), { close, toast } = useApi(), j = item?.data, cu = j?.cu, hasFamily = tax.some(t => t.year === year && t.kind === 'person')
  const [v, set] = useForm({ type: j?.type ?? (other ? 'cococo' : 'noipa') as JobType, name: j?.name ?? '', fixed: j?.fixed ?? false, from: j?.from ?? `${year}-01-01`, to: j?.to ?? `${year}-12-31`, m13: j?.m13 ?? true, m14: j?.m14 ?? false, family: j?.family ?? false, noDed: j?.noDed ?? false,
    income: txt(cu?.income), costs: txt(cu?.costs), irpef: txt(cu?.irpef), reg: txt(cu?.reg), com: txt(cu?.com) }), [tried, setTried] = useState(false)
  const one = direct(v.type), occ = v.type === 'occasionale', dates = v.from && v.to && v.from <= v.to && v.to >= `${year}-01-01` && v.from <= `${year}-12-31`
  return <Sheet title={(j ? 'Modifica ' : 'Nuovo ') + (one ? 'compenso' : 'datore di lavoro')} onSubmit={async () => {
    setTried(true); if (!v.name.trim() || (!occ && !dates) || (one && ([v.income, v.costs, v.irpef, v.reg, v.com].some(x => bad(x)) || !val(v.income)))) return
    const data: Job = { name: v.name.trim(), type: v.type, fixed: v.type === 'cococo' || v.fixed, from: v.from, to: v.to, m13: !one && v.m13, m14: !one && v.m14, family: v.family || undefined, noDed: v.noDed || undefined,
      cu: one ? { income: val(v.income)!, costs: occ ? val(v.costs) : undefined, irpef: val(v.irpef), reg: occ ? undefined : val(v.reg), com: occ ? undefined : val(v.com) } : direct(j?.type ?? 'noipa') ? undefined : cu }
    await saveItem('job', year, data, item?.id); close(); toast('Salvato')
  }} extra={item && <button type="button" className="btn danger" onClick={async () => { const all = [item, ...slips]; for (const x of all) await remove('tax', x.id); close(); toast('Reddito eliminato', async () => { for (const x of all) await save('tax', x) }) }}>Elimina</button>}>
    <Field label="Tipo di reddito" hint={JOBS[v.type].hint}><select value={v.type} onChange={e => set({ type: e.target.value as JobType })}>{Object.entries(JOBS).filter(([k]) => direct(k as JobType) === one).map(([k, x]) => <option key={k} value={k}>{x.label}</option>)}</select></Field>
    {one && <details className="help"><summary>Non so che tipo di compenso è</summary><p>Guarda la CU che ti ha mandato chi ti ha pagato. Se l’importo è nella parte “lavoro dipendente”, punto 1 o 2, è una <b>collaborazione</b>. Se è nel punto 4 è un <b>altro reddito assimilato</b>. Se la CU è di “lavoro autonomo” con causale M, M1, M2, O o O1, è una <b>prestazione occasionale</b>. Se non hai ancora la CU, guarda il contratto: la ritenuta fissa del 20% indica una prestazione occasionale.</p></details>}
    <Field label="Nome" error={tried && !v.name.trim() && 'Dai un nome, per esempio quello del datore di lavoro.'}><input value={v.name} maxLength={50} data-auto={!j || undefined} placeholder={one ? 'Università' : 'Scuola, azienda, ente'} onChange={e => set({ name: e.target.value })} /></Field>
    {!occ && <div className="row2"><Field label="Dal" error={tried && !dates && `Le date devono toccare il ${year}.`}><input type="date" value={v.from} onChange={e => set({ from: e.target.value })} /></Field><Field label="Al"><input type="date" value={v.to} onChange={e => set({ to: e.target.value })} /></Field></div>}
    {one ? <>
      <div className="row2"><Cash label={occ ? 'Compenso lordo' : 'Imponibile'} value={v.income} on={income => set({ income })} need tried={tried} hint={occ ? 'Prima della ritenuta.' : v.type === 'cococo' ? 'CU, punto 1 o 2: dopo i contributi INPS.' : 'CU, punto 4.'} />
        <Cash label={occ ? 'Ritenuta d’acconto' : 'IRPEF trattenuta'} value={v.irpef} on={irpef => set({ irpef })} tried={tried} hint={occ ? 'Di solito il 20%.' : 'CU, punto 21.'} />
        {occ ? <Cash label="Spese sostenute" value={v.costs} on={costs => set({ costs })} tried={tried} hint="Solo se documentate e legate all’incarico." />
          : <><Cash label="Addizionale regionale" value={v.reg} on={reg => set({ reg })} tried={tried} hint="CU, punto 22. Vuoto: la stimo io." /><Cash label="Addizionale comunale" value={v.com} on={com => set({ com })} tried={tried} hint="CU, punti 26 e 27 sommati. Vuoto: la stimo io." /></>}</div>
      {!occ && <Check on={v.noDed} set={noDed => set({ noDed })}>Ho chiesto di non applicare le detrazioni</Check>}
    </> : <>
      <Seg label="Contratto" value={v.fixed ? 'det' : 'ind'} onChange={x => set({ fixed: x === 'det' })} options={[['ind', 'Indeterminato'], ['det', 'A termine']]} />
      <div><Check on={v.m13} set={m13 => set({ m13 })}>Ricevo la tredicesima</Check><Check on={v.m14} set={m14 => set({ m14 })}>Ricevo la quattordicesima</Check>
        {(hasFamily || v.family) && <Check on={v.family} set={family => set({ family })}>In busta ho già le detrazioni per i familiari</Check>}
        <Check on={v.noDed} set={noDed => set({ noDed })}>Ho chiesto di non applicare detrazioni e bonus</Check></div>
      {!j && <p className="hint">Dopo averlo salvato, tocca un mese per inserire il cedolino.</p>}</>}
  </Sheet>
}

type DipType = 'noipa' | 'pubblico' | 'privato'
const PARTS = ['base', 'extra', 'prize', 'exempt', 'social', 'soc1', 'soc2', 'soc3', 'fund', 'grossTax', 'ded', 'dedFam', 'dedCut', 'adj', 'conf', 'reg', 'com', 'comAcc', 'other', 'net'] as const
const SIGNED = ['adj', 'conf', 'other'], KEYS = [...PARTS, 'income', 'irpef', 'ti', 'somma', 'acIncome', 'acIrpef'] as const
type Key = (typeof KEYS)[number]
type Entry = [Key, string, string?]
/** Una parte del foglio. total: riga calcolata sotto i campi; key: la parte che decide il 730; fold: chiusa finché non serve. */
interface Block { title: string; where?: string; fields: Entry[]; total?: ['gross' | 'social' | 'autoIncome', string]; key?: boolean; fold?: boolean }
interface Layout { tab: string; name: string; intro: string; month: string; ytd: string; blocks: Block[]; skip: string }
const ADJ = 'Positivo se te lo trattengono, con il meno se te lo rimborsano.'
/** Ogni cedolino ha le sue voci, nell'ordine in cui compaiono sul foglio. */
const LAYOUTS: Record<DipType, Layout> = {
  noipa: { tab: 'NoiPA', name: 'Cedolino NoiPA', month: 'Prima pagina', ytd: 'Solo i progressivi', intro: 'Copia i totali della prima pagina, “Dati riepilogativi della retribuzione”, nello stesso ordine del foglio.', skip: 'Quinto cedibile, aliquote e importi dell’anno precedente (AP) non servono al calcolo.', blocks: [
    { title: 'Competenze fisse', fields: [['base', 'Stipendio'], ['prize', 'Altri assegni']] },
    { title: 'Competenze accessorie', total: ['gross', 'Totale competenze'], fields: [['extra', 'Assegni accessori']] },
    { title: 'Ritenute', total: ['autoIncome', 'Imponibile del mese'], fields: [['social', 'Previdenziali'], ['irpef', 'Fiscali', 'È l’IRPEF, già al netto delle detrazioni.'], ['other', 'Altre ritenute']] },
    { title: 'Conguagli fiscali e previdenziali', fields: [['conf', 'Totale', 'Comprende le addizionali. Se è nella colonna “Competenze” mettilo con il meno.']] },
    { title: 'Netto', fields: [['net', 'Totale netto']] },
    { title: 'Importi progressivi', where: 'In basso nella prima pagina. Sono il dato più sicuro: comprendono i mesi prima, anche quelli che non hai inserito.', key: true, fields: [['acIncome', 'Imponibile AC'], ['acIrpef', 'IRPEF AC']] },
    { title: 'Dalla seconda pagina, se servono', where: 'Sono già compresi nei totali sopra: non cambiano il netto.', fold: true, fields: [['income', 'Imponibile del mese'], ['ti', 'Trattamento integrativo', 'L. 21/2020.'], ['somma', 'Somma esente', 'Taglio del cuneo, L. 207/2024.']] },
  ] },
  privato: { tab: 'Azienda', name: 'Busta paga', month: 'Busta completa', ytd: 'Solo i progressivi', intro: 'Copia le voci nell’ordine della busta. Quelle che non trovi lasciale vuote.', skip: 'Paga base, contingenza, scatti, ferie, permessi, ratei e TFR non servono al calcolo del 730.', blocks: [
    { title: 'Competenze', where: 'Al centro, colonna “Competenze”', total: ['gross', 'Totale competenze'], fields: [['base', 'Retribuzione ordinaria', 'Ore o giorni lavorati, ferie, festività, malattia.'], ['extra', 'Straordinari'], ['prize', 'Premi e altro'], ['exempt', 'Voci esenti', 'Rimborsi, trasferte, buoni pasto: non si tassano.']] },
    { title: 'Contributi sociali', where: 'Sotto le competenze, colonna “Trattenute”', total: ['social', 'Totale contributi'], fields: [['soc1', 'Contributo IVS', 'All’INPS, di solito il 9,19%.'], ['soc2', 'Altri contributi', 'Per esempio FIS o CIGS.'], ['fund', 'Fondo pensione', 'Solo la tua quota, non quella dell’azienda.']] },
    { title: 'Sezione fiscale', where: 'In basso, “IRPEF” o “Dati fiscali”', key: true, fields: [['income', 'Imponibile fiscale'], ['grossTax', 'Imposta lorda'], ['ded', 'Detrazioni lavoro'], ['dedFam', 'Detrazioni familiari'], ['dedCut', 'Ulteriore detrazione', 'Taglio del cuneo, L. 207/2024.'], ['irpef', 'Imposta netta'], ['adj', 'Conguaglio IRPEF', `Di solito a dicembre o a fine contratto. ${ADJ}`]] },
    { title: 'Somme aggiunte in busta', fields: [['ti', 'Trattamento integrativo', 'L. 21/2020, ex bonus Renzi.'], ['somma', 'Somma esente', 'Taglio del cuneo, L. 207/2024.']] },
    { title: 'Addizionali e altre trattenute', where: 'Colonna “Trattenute”', fields: [['reg', 'Regionale'], ['com', 'Comunale, saldo'], ['comAcc', 'Comunale, acconto'], ['other', 'Altre trattenute', 'Sindacato, anticipi, cessione del quinto, fondo sanitario.']] },
    { title: 'Netto', fields: [['net', 'Netto a pagare']] },
    { title: 'Progressivi', where: 'In fondo alla busta, se ci sono', fold: true, fields: [['acIncome', 'Imponibile fiscale progressivo'], ['acIrpef', 'IRPEF progressiva', 'Al netto delle detrazioni.']] },
  ] },
  pubblico: { tab: 'Altro ente', name: 'Cedolino dell’ente', month: 'Cedolino completo', ytd: 'Solo i progressivi', intro: 'Ogni ente usa un suo modello: copia le voci che trovi e lascia vuote le altre.', skip: 'Ferie, permessi e quota cedibile non servono al calcolo del 730.', blocks: [
    { title: 'Competenze', total: ['gross', 'Totale competenze'], fields: [['base', 'Stipendio e voci fisse', 'Tabellare, anzianità, indennità mensili.'], ['extra', 'Voci accessorie', 'Turni, straordinari, produttività.'], ['exempt', 'Voci esenti', 'Rimborsi e trasferte: non si tassano.']] },
    { title: 'Ritenute previdenziali', total: ['social', 'Totale ritenute previdenziali'], fields: [['soc1', 'Fondo pensione', 'CPDEL, CPS o CTPS, di solito tra 8,80% e 8,85%.'], ['soc2', 'Fondo credito', 'Di solito lo 0,35%.'], ['soc3', 'TFS o TFR'], ['fund', 'Fondo integrativo', 'Per esempio Perseo Sirio.']] },
    { title: 'Ritenute fiscali', key: true, fields: [['income', 'Imponibile fiscale'], ['grossTax', 'IRPEF lorda'], ['ded', 'Detrazioni lavoro'], ['dedFam', 'Detrazioni familiari'], ['dedCut', 'Ulteriore detrazione', 'Taglio del cuneo, L. 207/2024.'], ['irpef', 'IRPEF netta'], ['adj', 'Conguaglio IRPEF', `Di solito a dicembre o a febbraio: qui metti solo quello di quest’anno. ${ADJ}`]] },
    { title: 'Somme aggiunte in busta', fields: [['ti', 'Trattamento integrativo', 'L. 21/2020.'], ['somma', 'Somma esente', 'Taglio del cuneo, L. 207/2024.']] },
    { title: 'Addizionali e altre ritenute', fields: [['reg', 'Regionale'], ['com', 'Comunale, saldo'], ['comAcc', 'Comunale, acconto'], ['other', 'Altre ritenute', 'Sindacato, prestiti, assicurazioni.']] },
    { title: 'Netto', fields: [['net', 'Netto in busta']] },
    { title: 'Progressivi', where: 'Se il cedolino li riporta', fold: true, fields: [['acIncome', 'Imponibile fiscale progressivo'], ['acIrpef', 'IRPEF progressiva', 'Al netto delle detrazioni.']] },
  ] },
}
/** "a marzo", "ad aprile". */
export const toMonth = (m: number) => `${MONTHS[m][0] === 'A' ? 'ad' : 'a'} ${MONTHS[m].toLowerCase()}`
/** Ordine in cui arrivano i cedolini durante l'anno. */
const FLOW = [1, 2, 3, 4, 5, 6, 14, 7, 8, 9, 10, 11, 13, 12]
export const jobMonths = (j: Job, year: number) => { const a = j.from < `${year}-01-01` ? 1 : +j.from.slice(5, 7), b = j.to > `${year}-12-31` ? 12 : +j.to.slice(5, 7); return FLOW.filter(m => m === 13 ? j.m13 : m === 14 ? j.m14 : m >= a && m <= b) }
const slipForm = (s?: Slip, type?: JobType) => {
  let p = s?.parts ?? {}
  // Cedolini NoiPA scritti quando il modulo aveva le voci singole: si leggono come totali della prima pagina.
  if (type === 'noipa' && p.conf == null && [p.grossTax, p.fund, p.reg, p.com, p.comAcc, p.adj].some(x => x != null)) p = { ...p, autoIrpef: undefined, social: p.social != null ? p.social + (p.fund ?? 0) : undefined, conf: (p.reg ?? 0) + (p.com ?? 0) + (p.comAcc ?? 0) + (p.adj ?? 0) - (s?.ti ?? 0) - (s?.somma ?? 0) }
  const own = s?.ytd ? { acIncome: s.income, acIrpef: s.irpef } : { acIncome: s?.ac?.income, acIrpef: s?.ac?.irpef, income: p.autoIncome ? undefined : s?.income, irpef: p.autoIrpef || !s ? undefined : s.irpef - (p.adj ?? 0) }
  const all: Partial<Record<Key, number>> = { ...p, ti: s?.ti, somma: s?.somma, ...own }
  return { mode: s?.ytd ? 'ytd' as const : 'month' as 'ytd' | 'month', ...Object.fromEntries(KEYS.map(k => [k, txt(all[k])])) as Record<Key, string> }
}

/** Il cedolino, sezione per sezione. Senza datore di lavoro lo crea insieme al primo cedolino. */
export function SlipSheet({ year, jobId, month }: { year: number; jobId?: string; month?: number }) {
  const d = useData(), { close, toast } = useApi(), all = d.tax.filter(t => t.year === year)
  const jobs = all.filter(isKind('job')).filter(j => DIP.includes(j.data.type)), slips = all.filter(isKind('slip'))
  const find = (j: string, m: number) => slips.find(s => s.data.jobId === j && s.data.month === m)
  const next = (j?: TaxOf<'job'>) => { const have = new Set(slips.filter(s => s.data.jobId === j?.id).map(s => s.data.month)); return (j ? jobMonths(j.data, year) : FLOW).find(m => !have.has(m)) ?? 1 }
  const first = jobs.find(j => j.id === jobId) ?? (jobId === '' ? undefined : jobs[0])
  const [v, set] = useForm({ jobId: first?.id ?? '', month: month ?? next(first), type: 'noipa' as DipType, name: '', det: false, from: `${year}-01-01`, to: `${year}-12-31`, ...slipForm(first && find(first.id, month ?? next(first))?.data, first?.data.type) }), [tried, setTried] = useState(false)
  const job = jobs.find(j => j.id === v.jobId), item = find(v.jobId, v.month), type = (job?.data.type ?? v.type) as DipType, L = LAYOUTS[type], ytd = v.mode === 'ytd'
  const months = job ? jobMonths(job.data, year) : FLOW.filter(m => m !== 14), prev = job && months.slice(0, months.indexOf(v.month)).reverse().map(m => find(job.id, m)).find(s => s && !s.data.ytd && s.data.month <= 12)
  const pick = (j: string, m: number) => { setTried(false); const old = find(j, m); set({ jobId: j, month: m, ...(old || item ? slipForm(old?.data, jobs.find(x => x.id === j)?.data.type) : {}) }) }
  // Contano solo i campi di questo tipo di cedolino, anche se prima ne era stato scelto un altro.
  const shown = new Set<Key>(L.blocks.flatMap(b => b.fields.map(f => f[0]))), at = (k: Key) => shown.has(k) ? val(v[k]) : undefined
  const parts = Object.fromEntries(PARTS.map(k => [k, at(k)])) as SlipParts, ac = at('acIncome') && at('acIrpef') != null ? { income: at('acIncome')!, irpef: at('acIrpef')! } : undefined
  const calc = slipMath(ytd ? {} : parts, { income: at('income'), irpef: at('irpef'), ...(type !== 'noipa' && { ti: at('ti'), somma: at('somma') }) }), full = !!(calc.income && calc.income > 0) && calc.irpef != null
  const over = !ytd && !!calc.irpef && !!calc.income && calc.irpef > calc.income * 0.6, acOver = !!ac && ac.irpef > ac.income * 0.6, gap = !ytd && parts.net != null && calc.net != null ? parts.net - calc.net : null
  const okMonth = !ytd && full, half = (at('acIncome') != null) !== (at('acIrpef') != null), missing = ytd ? !ac : !full && !ac
  const dates = v.from && v.to && v.from <= v.to && v.to >= `${year}-01-01` && v.from <= `${year}-12-31`
  const store = async (then?: number) => {
    setTried(true)
    if ([...shown].some(k => bad(v[k], SIGNED.includes(k) || k === 'irpef' || k === 'acIrpef')) || missing || half || over || acOver || (!job && (!v.name.trim() || !dates))) { toast('Controlla i campi segnati in rosso'); return }
    const id = job?.id ?? newId()
    if (!job) await saveItem('job', year, { name: v.name.trim(), type: v.type, fixed: v.det, from: v.from, to: v.to, m13: true, m14: false }, id)
    const extra: SlipParts = ytd ? {} : { ...parts, autoIncome: at('income') == null && okMonth || undefined, autoIrpef: at('irpef') == null && okMonth || undefined }
    const data: Slip = { jobId: id, month: v.month, ti: at('ti'), somma: at('somma'), ...(okMonth ? { income: calc.income!, irpef: calc.irpef! + (parts.adj ?? 0), ac } : { ytd: true, ...ac! }), ...(Object.values(extra).some(x => x != null) && { parts: extra }) }
    await saveItem('slip', year, data, `slip_${id}_${v.month}`); setTried(false)
    if (then) { set({ jobId: id, month: then, ...slipForm() }); toast(`${MONTHS[v.month]} salvato`); document.querySelector('.sheet .body')?.scrollTo(0, 0) } else { close(); toast('Cedolino salvato') }
  }
  const before = job ? slips.filter(s => s.data.jobId === job.id && !s.data.ytd && FLOW.indexOf(s.data.month) < FLOW.indexOf(v.month)) : []
  const show = ([k, label, hint]: Entry): ReactNode => {
    const neg = SIGNED.includes(k) || k === 'irpef' || k === 'acIrpef', wrong = tried && bad(v[k], neg) && 'Importo non valido: scrivi per esempio 1.250,00.'
    let h: ReactNode = hint, err: string | false | undefined = wrong
    if (k === 'income') { h = calc.autoIncome != null ? `Dalle voci sopra: ${fmt(calc.autoIncome)}. Scrivilo solo se sul foglio è diverso.` : type === 'noipa' ? 'Competenze meno ritenute previdenziali.' : 'Competenze tassate meno contributi.'; err ||= tried && missing && !(calc.income && calc.income > 0) && 'Serve per il calcolo: scrivilo, oppure compila competenze e contributi.' }
    if (type === 'noipa' && (k === 'base' || k === 'social')) err ||= tried && missing && !ytd && at(k) == null && 'Serve per il calcolo, se non scrivi i progressivi.'
    if (k === 'irpef') { if (calc.autoIrpef != null) h = `Lorda meno detrazioni: ${fmt(calc.autoIrpef)}.`; err ||= tried && (missing && calc.irpef == null ? 'Serve per il calcolo: scrivi l’importo, anche 0.' : over && 'È troppo alta rispetto all’imponibile: controlla di non averli scambiati.') }
    if (k === 'acIncome') { const sum = before.reduce((a, s) => a + s.data.income, calc.income ?? 0); if (!ytd && before.length > 0 && full) h = `Somma dei mesi inseriti: ${fmt(sum)}.`; err ||= tried && (ytd ? !ac : half) && !val(v.acIncome) && 'Scrivi l’imponibile da inizio anno.' }
    if (k === 'acIrpef') err ||= tried && (ytd || half) && at('acIrpef') == null ? 'Scrivi l’IRPEF da inizio anno, anche 0.' : tried && acOver && 'È troppo alta rispetto all’imponibile: controlla di non averli scambiati.'
    return <Field key={k} label={label} hint={h} error={err}><Money value={v[k]} onChange={x => set({ [k]: x } as Partial<typeof v>)} sign={neg} /></Field>
  }
  const block = (b: Block) => {
    const body = <>{b.where && <p className="hint">{b.where}</p>}{b.key && !ytd && type !== 'noipa' && <p className="hint">Da qui parte il calcolo del 730.</p>}<div className="row2 tight">{b.fields.map(show)}</div>
      {b.total && calc[b.total[0]] != null && <p className="sum"><span>{b.total[1]}</span><b>{fmt(calc[b.total[0]]!)}</b></p>}
      {b.fields.some(f => f[0] === 'net') && gap != null && (Math.abs(gap) <= 100 ? <p className="match"><Check2 aria-hidden />Il cedolino torna.</p> : <p className="match off"><CircleAlert aria-hidden />Con queste voci il netto sarebbe {fmt(calc.net!)}, cioè {fmt(Math.abs(gap))} {gap < 0 ? 'in più' : 'in meno'}: manca una voce o c’è un importo sbagliato.</p>)}</>
    return b.fold && !ytd ? <details key={b.title} className="part" open={b.fields.some(f => v[f[0]]) || undefined}><summary>{b.title}</summary>{body}</details> : <div key={b.title} className={'part' + (b.key ? ' key' : '')}><h3>{b.title}</h3>{body}</div>
  }
  const order = job ? months : FLOW.filter(m => m !== 14), after = item || ytd ? undefined : order.slice(order.indexOf(v.month) + 1).find(m => !find(v.jobId, m))
  return <Sheet title={item ? `${L.name}: modifica` : L.name} onSubmit={() => store()} extra={item ? <Del item={item} what="Cedolino eliminato" /> : after ? <button type="button" className="btn" onClick={() => store(after)}>Salva e vai {toMonth(after)}</button> : null}>
    <div className="row2 tight">{jobs.length > 0 && <Field label="Datore di lavoro"><select value={v.jobId} onChange={e => { const j = jobs.find(x => x.id === e.target.value); pick(e.target.value, j && !jobMonths(j.data, year).includes(v.month) ? next(j) : v.month) }}>{jobs.map(j => <option key={j.id} value={j.id}>{j.data.name}</option>)}<option value="">Nuovo</option></select></Field>}
      <Field label={`Mese del ${year}`}><select value={v.month} onChange={e => pick(v.jobId, +e.target.value)}>{months.map(m => <option key={m} value={m}>{MONTHS[m]}{find(v.jobId, m) ? ' ✓' : ''}</option>)}</select></Field></div>
    {!job && <div className="part"><h3>Che cedolino è?</h3><Seg label="Tipo di cedolino" value={v.type} onChange={type => set({ type })} options={DIP.map(k => [k as DipType, LAYOUTS[k as DipType].tab])} /><p className="hint">{JOBS[v.type].hint}</p>
      <Field label="Nome" error={tried && !v.name.trim() && 'Scrivi il nome del datore di lavoro.'}><input value={v.name} maxLength={50} placeholder="Scuola, azienda, ente" onChange={e => set({ name: e.target.value })} /></Field>
      <Seg label="Contratto" value={v.det ? 'det' : 'ind'} onChange={x => set({ det: x === 'det' })} options={[['ind', 'Indeterminato'], ['det', 'A termine']]} />
      <div className="row2 tight"><Field label="Dal" error={tried && !dates && `Le date devono toccare il ${year}.`}><input type="date" value={v.from} onChange={e => set({ from: e.target.value })} /></Field><Field label="Al"><input type="date" value={v.to} onChange={e => set({ to: e.target.value })} /></Field></div></div>}
    <Seg label="Importi" value={v.mode} onChange={mode => set({ mode })} options={[['month', L.month], ['ytd', L.ytd]]} />
    {ytd ? <><p className="hint">Per fare prima: basta il cedolino più recente, perché i progressivi comprendono anche i mesi prima.</p>{L.blocks.filter(b => b.fields.some(f => f[0] === 'acIncome')).map(block)}
      <div className="part"><h3>Bonus da inizio anno</h3><div className="row2 tight">{show(['ti', 'Trattamento integrativo'])}{show(['somma', 'Somma esente', 'Taglio del cuneo, L. 207/2024.'])}</div></div></>
    : <><p className="hint">{L.intro}</p>
      {prev && !v.base && !v.income && <button type="button" className="btn small start" onClick={() => set({ ...slipForm(prev.data, type), mode: 'month', acIncome: '', acIrpef: '', adj: '' })}>Copia gli importi di {MONTHS[prev.data.month].toLowerCase()}</button>}
      {L.blocks.map(block)}<p className="hint">{L.skip}</p></>}
  </Sheet>
}
export function CuSheet({ year, job }: { year: number; job: TaxOf<'job'> }) {
  const { close, toast } = useApi(), cu = job.data.cu
  const [v, set] = useForm({ income: txt(cu?.income), days: cu?.days ? String(cu.days) : '', irpef: txt(cu?.irpef), reg: txt(cu?.reg), com: txt(cu?.com), comNext: txt(cu?.comNext), ti: txt(cu?.ti), somma: txt(cu?.somma) }), [tried, setTried] = useState(false)
  const f = (k: Exclude<keyof typeof v, 'days'>, label: string, hint: string, need?: boolean) => <Cash label={label} hint={hint} value={v[k]} on={x => set({ [k]: x })} tried={tried} need={need} auto={k === 'income' && !cu} />
  const store = async (data: Job) => { await saveItem('job', year, data, job.id); close() }
  return <Sheet title={`CU ${year + 1}, ${job.data.name}`} onSubmit={async () => {
    const { days, ...m } = v; setTried(true); if (Object.values(m).some(x => bad(x)) || !val(v.income)) return
    await store({ ...job.data, cu: { income: val(v.income)!, days: +days || undefined, irpef: val(v.irpef) ?? 0, reg: val(v.reg), com: val(v.com), comNext: val(v.comNext), ti: val(v.ti), somma: val(v.somma) } }); toast('CU salvata')
  }} extra={cu && <button type="button" className="btn danger" onClick={async () => { await store({ ...job.data, cu: undefined }); toast('CU eliminata: torno ai cedolini', () => saveItem('job', year, job.data, job.id)) }}>Elimina</button>}>
    <p className="hint">La Certificazione Unica sui redditi {year} arriva entro marzo {year + 1}. Quando la inserisci, il calcolo usa questi importi al posto dei cedolini. Le addizionali lasciate vuote le stimo io.</p>
    <div className="row2">{f('income', 'Reddito', 'Punto 1 o 2.', true)}<Num label="Giorni di lavoro" max={365} value={v.days} on={days => set({ days })} hint="Punto 6." />{f('irpef', 'Ritenute IRPEF', 'Punto 21.')}{f('reg', 'Addizionale regionale', 'Punto 22.')}
      {f('com', 'Addizionale comunale', `Punti 26 e 27 sommati: acconto e saldo ${year}.`)}{f('comNext', `Acconto comunale ${year + 1}`, 'Punto 29.')}{f('ti', 'Trattamento integrativo', 'Punto 391.')}{f('somma', 'Somma esente (cuneo)', 'Punto 725.')}</div>
  </Sheet>
}

export function PersonSheet({ year, item }: { year: number; item?: TaxOf<'person'> }) {
  const { close, toast } = useApi(), p = item?.data
  const [v, set] = useForm({ role: p?.role ?? 'figlio' as 'coniuge' | 'figlio' | 'altro', name: p?.name ?? '', birth: p?.birth ?? '', share: String(p?.share ?? 50), months: String(p?.months ?? 12), disabled: !!p?.disabled, alone: !!p?.alone }), [tried, setTried] = useState(false)
  const kid = v.role === 'figlio'
  return <Sheet title={p ? 'Modifica familiare' : 'Nuovo familiare a carico'} onSubmit={async () => {
    setTried(true); if (!v.name.trim() || (kid && !v.birth)) return
    await saveItem('person', year, { role: v.role, name: v.name.trim(), birth: kid ? v.birth : undefined, share: v.role === 'coniuge' ? 100 : +v.share, months: Math.max(1, +v.months || 12), disabled: (kid && v.disabled) || undefined, alone: (kid && v.alone) || undefined }, item?.id); close(); toast('Familiare salvato')
  }} extra={<Del item={item} what="Familiare eliminato" />}>
    <Seg label="Parentela" value={v.role} onChange={role => set({ role })} options={[['figlio', 'Figlio'], ['coniuge', 'Coniuge'], ['altro', 'Genitore o nonno']]} />
    <p className="hint">È a carico chi ha un reddito fino a 2.840,51 € nell’anno{kid ? ', o fino a 4.000 € se ha al massimo 24 anni' : ''}. {kid ? 'La detrazione spetta dai 21 anni ai 30 non compiuti; sotto i 21 c’è l’assegno unico, ma inseriscilo lo stesso: conta per alcune regioni.' : v.role === 'altro' ? 'Dal 2025 solo genitori e nonni che vivono con te.' : ''}</p>
    <Field label="Nome" error={tried && !v.name.trim() && 'Scrivi un nome.'}><input value={v.name} maxLength={40} data-auto={!p || undefined} onChange={e => set({ name: e.target.value })} /></Field>
    <div className="row2">{kid && <Field label="Data di nascita" error={tried && !v.birth && 'Serve per sapere se la detrazione spetta.'}><input type="date" value={v.birth} onChange={e => set({ birth: e.target.value })} /></Field>}
      {v.role !== 'coniuge' && <Field label="Quota a tuo carico"><select value={v.share} onChange={e => set({ share: e.target.value })}>{(kid ? [100, 50, 0] : [100, 50, 33, 25]).map(x => <option key={x} value={x}>{x}%</option>)}</select></Field>}
      <Num label="Mesi a carico nell’anno" max={12} value={v.months} on={months => set({ months })} /></div>
    {kid && <div><Check on={v.disabled} set={disabled => set({ disabled })}>Ha una disabilità accertata (L. 104/1992)</Check><Check on={v.alone} set={alone => set({ alone })}>L’altro genitore manca o non l’ha riconosciuto</Check></div>}
  </Sheet>
}

export function ExpenseSheet({ year, item, kind }: { year: number; item?: TaxOf<'expense'> | TaxOf<'deduction'>; kind: 'expense' | 'deduction' }) {
  const { close, toast } = useApi(), e = item?.data, list = kind === 'expense' ? EXPENSES : DEDUCTIONS, ded = kind === 'deduction'
  const [v, set] = useForm({ code: e?.code ?? Object.keys(list)[0], amount: txt(e?.amount), note: e?.note ?? '', used: txt((e as { used?: number })?.used) }), [tried, setTried] = useState(false)
  const t = list[v.code], groups = [...new Set(Object.values(EXPENSES).map(x => x.group))]
  return <Sheet title={ded ? (e ? 'Modifica onere deducibile' : 'Nuovo onere deducibile') : e ? 'Modifica spesa' : 'Nuova spesa detraibile'} onSubmit={async () => {
    setTried(true); if (bad(v.amount) || !val(v.amount) || bad(v.used)) return
    await saveItem(kind, year, { code: v.code, amount: val(v.amount)!, note: v.note.trim() || undefined, ...(v.code === 'pensione' && { used: val(v.used) }) }, item?.id); close(); toast('Spesa salvata')
  }} extra={<Del item={item} what="Spesa eliminata" />}>
    <Field label="Tipo" hint={t?.hint}><select value={v.code} onChange={x => set({ code: x.target.value })}>{ded ? Object.entries(DEDUCTIONS).map(([k, x]) => <option key={k} value={k}>{x.label}</option>)
      : groups.map(g => <optgroup key={g} label={g}>{Object.entries(EXPENSES).filter(([, x]) => x.group === g).map(([k, x]) => <option key={k} value={k}>{x.label}</option>)}</optgroup>)}</select></Field>
    <Cash label={v.code === 'altradet' ? 'Detrazione' : `Speso nel ${year}`} value={v.amount} on={amount => set({ amount })} need tried={tried} auto={!e} hint={ded ? undefined : v.code === 'sanitarie' ? 'Tolti i rimborsi ricevuti. Puoi scrivere il totale dell’anno.' : 'Tolti i rimborsi ricevuti. Serve un pagamento tracciabile.'} />
    {v.code === 'pensione' && <Cash label="Già dedotti in busta" value={v.used} on={used => set({ used })} tried={tried} hint="CU, punto 412: riduce il limite che resta a disposizione." />}
    <Field label="Nota (facoltativa)"><input value={v.note} maxLength={60} onChange={x => set({ note: x.target.value })} /></Field>
  </Sheet>
}

export function HomeSheet({ year, item }: { year: number; item?: TaxOf<'home'> }) {
  const { close, toast } = useApi(), h = item?.data
  const [v, set] = useForm({ use: h?.use ?? 'main' as HomeUse, name: h?.name ?? '', rendita: txt(h?.rendita), agrario: txt(h?.agrario), share: String(h?.share ?? 100), days: String(h?.days ?? 365), imu: h?.imu ?? false, sameTown: !!h?.sameTown, rent: txt(h?.rent), tax: h?.tax ?? 'ced21' as RentTax, cut: String(h?.cut ?? 5) }), [tried, setTried] = useState(false)
  const own = v.use === 'main' || v.use === 'pert', land = v.use === 'land', rented = v.use === 'rent'
  return <Sheet title={h ? 'Modifica immobile' : 'Nuovo immobile'} onSubmit={async () => {
    setTried(true); if ([v.rendita, v.agrario, v.rent].some(x => bad(x)) || (!val(v.rendita) && !land) || (rented && !val(v.rent))) return
    await saveItem('home', year, { use: v.use, name: v.name.trim() || undefined, rendita: val(v.rendita) ?? 0, agrario: land ? val(v.agrario) : undefined, share: +v.share || 100, days: +v.days || 365, imu: v.imu, sameTown: v.sameTown || undefined, ...(rented && { rent: val(v.rent), tax: v.tax, cut: +v.cut }) }, item?.id); close(); toast('Immobile salvato')
  }} extra={<Del item={item} what="Immobile eliminato" />}>
    <Field label="Come lo usi"><select value={v.use} onChange={e => { const use = e.target.value as HomeUse; set({ use, imu: use !== 'main' && use !== 'pert' }) }}>{Object.entries(HOME_USES).map(([k, l]) => <option key={k} value={k}>{l}</option>)}</select></Field>
    <Field label="Nome (facoltativo)"><input value={v.name} maxLength={40} placeholder={land ? 'Terreno in campagna' : 'Casa al mare'} onChange={e => set({ name: e.target.value })} /></Field>
    <div className="row2"><Cash label={land ? 'Reddito dominicale' : 'Rendita catastale'} value={v.rendita} on={rendita => set({ rendita })} need={!land} tried={tried} hint="Quella della visura, senza rivalutazione: la aggiungo io." />
      {land && <Cash label="Reddito agrario" value={v.agrario} on={agrario => set({ agrario })} tried={tried} hint="Dalla visura, senza rivalutazione." />}
      <Num label="La tua quota" unit="%" max={100} value={v.share} on={share => set({ share })} /><Num label="Giorni nell’anno" max={365} value={v.days} on={days => set({ days })} /></div>
    {rented && <><div className="row2"><Cash label="Affitto dell’anno" value={v.rent} on={rent => set({ rent })} need tried={tried} hint="Totale da contratto, per tutta la casa." />
      <Field label="Tassazione"><select value={v.tax} onChange={e => set({ tax: e.target.value as RentTax })}>{Object.entries(RENT_TAX).map(([k, l]) => <option key={k} value={k}>{l}</option>)}</select></Field></div>
      {v.tax.startsWith('irpef') && <Field label="Riduzione del canone"><select value={v.cut} onChange={e => set({ cut: e.target.value })}><option value="5">5%, caso normale</option><option value="25">25%, Venezia centro, Giudecca, Murano, Burano</option><option value="35">35%, immobile storico o artistico</option></select></Field>}</>}
    {!rented && <div><Check on={v.imu} set={imu => set({ imu })}>{own ? 'Pago l’IMU (solo case di lusso A/1, A/8, A/9)' : 'Pago l’IMU'}</Check>
      {!own && !land && v.imu && <Check on={v.sameTown} set={sameTown => set({ sameTown })}>È un’abitazione nello stesso comune della mia casa principale</Check>}</div>}
    <p className="hint">{own ? 'La casa in cui vivi non si paga con l’IRPEF: serve solo a confrontare i righi del 730.' : rented ? 'Per più contratti o usi diversi nell’anno aggiungi una voce per periodo.' : 'Se paghi l’IMU l’IRPEF di solito non è dovuta, tranne che per una casa vuota nello stesso comune della principale: lì si tassa per metà.'}</p>
  </Sheet>
}

export function WorkSheet({ year, item }: { year: number; item?: TaxOf<'work'> }) {
  const { close, toast } = useApi(), w = item?.data
  const [v, set] = useForm({ type: w?.type ?? 'ristr', y: String(w?.year ?? year), amount: txt(w?.amount), main: w ? w.rate >= 50 : true, rate: String(w?.rate ?? ''), parts: String(w?.parts ?? ''), note: w?.note ?? '' }), [tried, setTried] = useState(false)
  const t = WORKS[v.type], years = Array.from({ length: Math.min(t.to, year) - t.from + 1 }, (_, i) => Math.min(t.to, year) - i), y = years.includes(+v.y) ? +v.y : years[0]
  const rate = v.rate ? +v.rate : t.rate(y, v.main), parts = v.parts ? +v.parts : t.parts(y), amount = val(v.amount) ?? 0
  const x = workRate({ type: v.type, year: y, amount, rate, parts }, year), variable = y >= 2025 && t.rate(y, true) !== t.rate(y, false)
  return <Sheet title={w ? 'Modifica lavoro' : 'Nuovo lavoro in casa'} onSubmit={async () => {
    setTried(true); if (bad(v.amount) || !amount) return
    await saveItem('work', year, { type: v.type, year: y, amount, rate, parts, note: v.note.trim() || undefined }, item?.id); close(); toast('Lavoro salvato')
  }} extra={<Del item={item} what="Lavoro eliminato" />}>
    <div className="row2"><Field label="Tipo di lavoro" hint={t.hint}><select value={v.type} onChange={e => set({ type: e.target.value, rate: '', parts: '' })}>{Object.entries(WORKS).map(([k, q]) => <option key={k} value={k}>{q.label}</option>)}</select></Field>
      <Field label="Anno della spesa"><select value={y} onChange={e => set({ y: e.target.value, rate: '', parts: '' })}>{years.map(q => <option key={q}>{q}</option>)}</select></Field></div>
    <Cash label="Spesa a tuo carico" value={v.amount} on={amt => set({ amount: amt })} need tried={tried} auto={!w} hint="Il totale speso, non la rata: la calcolo io." />
    {variable && <Check on={v.main} set={main => set({ main, rate: '' })}>È la mia abitazione principale e ne sono proprietario</Check>}
    <div className="row2"><Num label="Detrazione" unit="%" max={110} value={v.rate || String(rate)} on={r => set({ rate: r })} /><Num label="Numero di rate annuali" max={10} value={v.parts || String(parts)} on={p => set({ parts: p })} /></div>
    <Field label="Nota (facoltativa)"><input value={v.note} maxLength={60} onChange={e => set({ note: e.target.value })} /></Field>
    {amount > 0 && <p className="hint">{x.on ? <>Rata {x.n} di {parts} nel {year}: <b>{fmt(Math.round(x.det * 100))}</b> di detrazione.</> : `Nel ${year} le rate sono già finite.`}</p>}
  </Sheet>
}

export function LeaseSheet({ year, item }: { year: number; item?: TaxOf<'lease'> }) {
  const { close, toast } = useApi(), l = item?.data
  const [v, set] = useForm({ type: l?.type ?? 'libero' as keyof typeof LEASES, days: String(l?.days ?? 365), share: String(l?.share ?? 100), canone: txt(l?.canone) }), [tried, setTried] = useState(false)
  return <Sheet title={l ? 'Modifica affitto pagato' : 'Affitto che paghi'} onSubmit={async () => {
    setTried(true); if (bad(v.canone) || (v.type === 'giovani' && !val(v.canone))) return
    await saveItem('lease', year, { type: v.type, days: +v.days || 365, share: +v.share || 100, canone: val(v.canone) ?? 0 }, item?.id); close(); toast('Affitto salvato')
  }} extra={<Del item={item} what="Affitto eliminato" />}>
    <Field label="Tipo di contratto" hint={v.type === 'giovani' ? 'Per i primi 4 anni, con reddito fino a 15.493,71 €.' : 'Contratto registrato, casa in cui hai la residenza. Reddito fino a 30.987,41 €.'}><select value={v.type} onChange={e => set({ type: e.target.value as keyof typeof LEASES })}>{Object.entries(LEASES).map(([k, x]) => <option key={k} value={k}>{x}</option>)}</select></Field>
    <div className="row2"><Num label="Giorni nell’anno" max={365} value={v.days} on={days => set({ days })} /><Num label="La tua quota" unit="%" max={100} value={v.share} on={share => set({ share })} hint="50 se il contratto è intestato a due persone." /></div>
    {v.type === 'giovani' && <Cash label="Affitto pagato nell’anno" value={v.canone} on={canone => set({ canone })} need tried={tried} />}
  </Sheet>
}

const REAL: [number, string][] = [[11, 'Reddito complessivo'], [13, 'Oneri deducibili'], [14, 'Reddito imponibile'], [16, 'Imposta lorda'], [22, 'Detrazione figli'], [25, 'Detrazione lavoro dipendente'], [28, 'Detrazione oneri'], [29, 'Detrazione recupero edilizio'], [34, 'Ulteriore detrazione'], [48, 'Totale detrazioni'], [50, 'Imposta netta'], [59, 'Ritenute'], [60, 'Differenza'], [72, 'Addizionale regionale dovuta'], [75, 'Addizionale comunale dovuta'], [91, 'IRPEF'], [92, 'Addizionale regionale'], [93, 'Addizionale comunale']]
export function RealSheet({ year, item }: { year: number; item?: TaxOf<'check'> }) {
  const { close, toast } = useApi(), old = item?.data.values ?? {}
  const [v, set] = useForm<Record<string, string>>(Object.fromEntries(REAL.map(([n]) => [n, old[n] == null ? '' : String(old[n])]))), [tried, setTried] = useState(false)
  return <Sheet title={`Il tuo 730-3, redditi ${year}`} onSubmit={async () => {
    setTried(true); if (Object.values(v).some(x => bad(x, true))) return
    await saveItem('check', year, { values: Object.fromEntries(Object.entries(v).filter(([, x]) => x.trim()).map(([k, x]) => [k, Math.round(parseMoney(x)! / 100)])) }, `tax_${year}_check`); close(); toast('Valori salvati')
  }} extra={<Del item={item} what="Valori eliminati" />}>
    <p className="hint">Copia i valori dal prospetto di liquidazione che ti ha dato il CAF o il sito dell’Agenzia. Compila solo i righi che vuoi confrontare. Per i crediti dei righi 60, 91, 92 e 93 metti il segno meno.</p>
    <div className="row2">{REAL.map(([n, l]) => <Cash key={n} label={`Rigo ${n}, ${l.toLowerCase().replace('irpef', 'IRPEF')}`} value={v[n]} on={x => set({ [n]: x })} neg tried={tried} />)}</div>
  </Sheet>
}
