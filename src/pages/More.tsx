import { ChevronRight, Download, FileSpreadsheet, FileText, Info as InfoI, Landmark, Plus, ShieldCheck, Smartphone, Tag, Upload } from 'lucide-react'
import { useState, type ReactNode } from 'react'
import { decryptBackup, encryptBackup, readHeader } from '../core/backup'
import { toCsv } from '../core/csvExport'
import { diffDays, shortDate, todayISO } from '../core/dates'
import { candidates, columns, extract, guessMapping, type Candidate, type Mapping } from '../core/importer'
import { fmt, parseMoney, toInput } from '../core/money'
import { readGrid, type Grid } from '../core/table'
import { TABLES, type Account, type AccountKind, type Category, type Snapshot } from '../core/types'
import { addTxs, applyMerge, db, newId, remove, replaceAll, runAutomatic, save, setMeta, snapshot, wipe } from '../db'
import { CAT_ICONS, CatIcon, ConfirmBtn, Empty, Field, KINDS, Money, PREVIEW, PageHead, Seg, Sheet, saveFile, share, shareable, useApi, useData } from '../ui/kit'
import { canInstall, install, isIOS, isStandalone } from '../ui/install'

const Row = ({ to, icon, title, text }: { to: string; icon: ReactNode; title: string; text: ReactNode }) => {
  const { go } = useApi()
  return <li><button onClick={() => go(to)}><span className="cat-icon" aria-hidden>{icon}</span><span className="what"><b>{title}</b><small>{text}</small></span><ChevronRight aria-hidden className="chev" /></button></li>
}
const backupAge = (last: string | undefined, today: string) => !last ? 'Mai fatto' : last === today ? 'Ultimo: oggi' : `Ultimo: ${shortDate(last, today)}, ${diffDays(last, today)} giorni fa`

export function More() {
  const d = useData()
  return <><PageHead title="Altro" />
    <section className="card"><h2>Strumenti</h2><ul className="list">
      <Row to="730" icon={<FileText />} title="Conguaglio 730" text="Quanto sarà a debito o a favore" /></ul></section>
    <section className="card"><h2>I tuoi dati</h2><ul className="list">
      <Row to="backup" icon={<ShieldCheck />} title="Backup e passaggio al PC" text={backupAge(d.meta.lastBackup as string, d.today)} />
      <Row to="importa" icon={<Upload />} title="Importa dalla banca" text="Estratto conto in CSV o Excel" />
      <Row to="esporta" icon={<FileSpreadsheet />} title="Esporta per Excel" text="Tutti i movimenti in un foglio" /></ul></section>
    <section className="card"><h2>Impostazioni</h2><ul className="list">
      <Row to="conti" icon={<Landmark />} title="Conti" text={d.accounts.length === 1 ? '1 conto' : `${d.accounts.length} conti`} />
      <Row to="categorie" icon={<Tag />} title="Categorie" text={`${d.cats.length} categorie`} />
      <Row to="info" icon={<InfoI />} title="Installazione e privacy" text="Come installare l’app e dove stanno i dati" /></ul></section>
  </>
}

// ---------- Conti ----------
export function AccountFields({ a, submit, onDone }: { a?: Account; submit?: (el: ReactNode, go: () => void) => ReactNode; onDone: () => void }) {
  const d = useData(), current = a ? d.bal(a.id) : 0
  const [name, setName] = useState(a?.name ?? ''), [kind, setKind] = useState<AccountKind>(a?.kind ?? 'banca'), [v, setV] = useState(a ? toInput(current) : ''), [tried, setTried] = useState(false)
  const cents = v.trim() ? parseMoney(v) : 0
  const go = async () => {
    setTried(true); if (!name.trim() || cents === null) return
    await save('accounts', a ? { ...a, name: name.trim(), kind, opening: a.opening + cents - current }
      : { id: newId(), name: name.trim(), kind, opening: cents, openingDate: d.today, order: Math.max(0, ...d.accounts.map(x => x.order + 1)) })
    navigator.storage?.persist?.().catch(() => {}); onDone()
  }
  return submit!(<>
    <Field label="Nome" error={tried && !name.trim() && 'Dai un nome al conto.'}><input value={name} maxLength={40} onChange={e => setName(e.target.value)} placeholder="Conto corrente" /></Field>
    <Field label="Tipo"><select value={kind} onChange={e => setKind(e.target.value as AccountKind)}>{Object.entries(KINDS).map(([k, x]) => <option key={k} value={k}>{x.label}</option>)}</select></Field>
    <Field label="Saldo di oggi" error={tried && cents === null && 'Importo non valido: scrivi per esempio 1.250,00.'}
      hint={a ? 'Se non corrisponde a quello reale, correggilo qui.' : 'Se il conto è in rosso, metti il segno meno davanti.'}><Money sign value={v} onChange={setV} /></Field></>, go)
}
function AccountSheet({ a }: { a?: Account }) {
  const d = useData(), { close, toast } = useApi(), used = a && (d.txs.some(t => t.accountId === a.id || t.toAccountId === a.id) || d.recs.some(r => r.accountId === a.id))
  return <AccountFields a={a} onDone={() => { close(); toast('Conto salvato') }} submit={(fields, go) => <Sheet title={a ? 'Modifica conto' : 'Nuovo conto'} onSubmit={go}
    extra={a && (used ? <button type="button" className="btn" onClick={async () => { await save('accounts', { ...a, archived: !a.archived }); close(); toast(a.archived ? 'Conto riattivato' : 'Conto archiviato: i suoi movimenti restano') }}>{a.archived ? 'Riattiva' : 'Archivia'}</button>
      : <button type="button" className="btn danger" onClick={async () => { await remove('accounts', a.id); close(); toast('Conto eliminato', () => save('accounts', a)) }}>Elimina</button>)}>{fields}</Sheet>} />
}
export function Accounts() {
  const d = useData(), { open } = useApi()
  return <><PageHead title="Conti" back><button className="btn main" onClick={() => open(<AccountSheet />)}><Plus aria-hidden />Conto</button></PageHead>
    <section className="card"><ul className="list">{d.accounts.map(a => { const I = KINDS[a.kind].icon; return <li key={a.id}><button onClick={() => open(<AccountSheet a={a} />)}><span className="cat-icon" aria-hidden><I /></span>
      <span className="what"><b>{a.name}</b><small>{KINDS[a.kind].label}{a.archived && ', archiviato'}</small></span><span className="amt">{fmt(d.bal(a.id))}</span></button></li> })}</ul></section>
    <p className="hint">Per spostare denaro da un conto all’altro, per esempio un prelievo, aggiungi un movimento di tipo “Trasferimento”: non conta come spesa.</p></>
}

// ---------- Categorie ----------
function CatSheet({ c, type: t0 }: { c?: Category; type: 'in' | 'out' }) {
  const { close, toast } = useApi(), [name, setName] = useState(c?.name ?? ''), [icon, setIcon] = useState(c?.icon ?? 'tag'), [tried, setTried] = useState(false)
  return <Sheet title={c ? 'Modifica categoria' : t0 === 'out' ? 'Nuova categoria di uscita' : 'Nuova categoria di entrata'} onSubmit={async () => {
    setTried(true); if (!name.trim()) return
    await save('categories', { id: c?.id ?? newId(), name: name.trim(), type: t0, icon }); close(); toast('Categoria salvata')
  }} extra={c && <button type="button" className="btn danger" onClick={async () => { await remove('categories', c.id); close(); toast('Categoria eliminata: i suoi movimenti restano senza categoria', () => save('categories', c)) }}>Elimina</button>}>
    <Field label="Nome" error={tried && !name.trim() && 'Dai un nome alla categoria.'}><input value={name} maxLength={30} data-auto={!c || undefined} onChange={e => setName(e.target.value)} /></Field>
    <fieldset className="icons"><legend>Icona</legend>{Object.entries(CAT_ICONS).map(([k, I]) => <button key={k} type="button" aria-label={k} aria-pressed={k === icon} onClick={() => setIcon(k)}><I /></button>)}</fieldset></Sheet>
}
export function Categories() {
  const d = useData(), { open } = useApi(), [type, setType] = useState<'in' | 'out'>('out')
  return <><PageHead title="Categorie" back><button className="btn main" onClick={() => open(<CatSheet type={type} />)}><Plus aria-hidden />Categoria</button></PageHead>
    <Seg label="Tipo" value={type} onChange={setType} options={[['out', 'Uscite'], ['in', 'Entrate']]} />
    <section className="card"><ul className="list">{d.cats.filter(c => c.type === type).map(c => <li key={c.id}><button onClick={() => open(<CatSheet c={c} type={type} />)}><CatIcon cat={c} /><span className="what"><b>{c.name}</b></span><ChevronRight aria-hidden className="chev" /></button></li>)}</ul></section></>
}

// ---------- Importazione ----------
export function Import() {
  const d = useData(), { toast, go } = useApi(), active = d.accounts.filter(a => !a.archived)
  const [grid, setGrid] = useState<Grid>(), [map, setMap] = useState<Mapping>(), [acc, setAcc] = useState(active[0]?.id ?? ''), [err, setErr] = useState(''), [file, setFile] = useState('')
  const [pick, setPick] = useState<Record<string, boolean>>({}), [cats, setCats] = useState<Record<string, string>>({}), [limit, setLimit] = useState(100)
  const load = async (f?: File) => {
    setErr(''); setGrid(undefined); setPick({}); setCats({}); setLimit(100); if (!f) return
    try {
      if (f.size > 25e6) throw new Error('Il file è troppo grande.')
      const g = readGrid(new Uint8Array(await f.arrayBuffer())); if (!g.length) throw new Error('Il file è vuoto.')
      setGrid(g); setMap(guessMapping(g)); setFile(f.name)
    } catch (e) { setErr(e instanceof Error && e.message ? e.message : 'Non riesco a leggere questo file.') }
  }
  const res = grid && map ? extract(grid, map) : null
  const list: Candidate[] = res ? candidates(res.rows, acc, d.txs, d.seen, d.cats).sort((a, b) => a.tx.date < b.tx.date ? 1 : -1) : []
  const live = new Set(d.txs.map(t => t.id)), on = (c: Candidate) => pick[c.tx.id] ?? c.status === 'new'
  const chosen = list.filter(c => on(c) && !live.has(c.tx.id)), known = list.filter(c => c.status === 'known').length, similar = list.filter(c => c.status === 'similar').length
  const opening = d.account(acc)?.openingDate ?? '', before = chosen.filter(c => c.tx.date < opening).length
  const cols = grid && map ? columns(grid, map.header) : []
  const col = (label: string, k: 'date' | 'desc' | 'amount' | 'debit' | 'credit') => <Field label={label}><select value={map![k]} onChange={e => setMap({ ...map!, [k]: +e.target.value })}><option value={-1}>Nessuna</option>{cols.map(c => <option key={c.i} value={c.i}>{c.label}</option>)}</select></Field>
  const run = async () => {
    const txs = chosen.map(c => { const cat = cats[c.tx.id] ?? c.tx.categoryId; return { ...c.tx, categoryId: cat || undefined } })
    const old = (await db.txs.bulkGet(txs.map(t => t.id))).filter(Boolean)
    await addTxs(txs); go('movimenti', { month: '', account: acc, cat: '', text: '' })
    toast(txs.length === 1 ? '1 movimento importato' : `${txs.length} movimenti importati`, async () => { await db.txs.bulkDelete(txs.map(t => t.id)); await db.txs.bulkPut(old as never) })
  }
  return <><PageHead title="Importa dalla banca" back />
    <section className="card pad"><p className="hint">Dal sito o dall’app della banca scarica i movimenti in formato CSV o Excel (.xlsx), poi scegli il file. Resta sul dispositivo: non viene inviato a nessuno.</p>
      <div className="row2"><Field label="Conto di destinazione"><select value={acc} onChange={e => setAcc(e.target.value)}>{active.map(a => <option key={a.id} value={a.id}>{a.name}</option>)}</select></Field>
        <Field label="File" error={err}><input type="file" id="bank-file" onChange={e => load(e.target.files?.[0])} /></Field></div></section>
    {grid && map && <>
      <section className="card pad"><h2>Colonne di {file}</h2><p className="hint">Le ho riconosciute dal file: controllale con l’elenco qui sotto.</p>
        <Seg label="Importi" value={map.amount >= 0 || (map.debit < 0 && map.credit < 0) ? 'one' : 'two'} onChange={v => setMap(v === 'one' ? { ...map, amount: map.amount >= 0 ? map.amount : Math.max(map.credit, map.debit, 0), debit: -1, credit: -1 } : { ...map, debit: map.amount, credit: map.amount + 1 < cols.length ? map.amount + 1 : -1, amount: -1 })} options={[['one', 'Un’unica colonna importo'], ['two', 'Entrate e uscite separate']]} />
        <div className="row2">{col('Data', 'date')}{col('Descrizione', 'desc')}{map.amount >= 0 || (map.debit < 0 && map.credit < 0) ? col('Importo', 'amount') : <>{col('Uscite', 'debit')}{col('Entrate', 'credit')}</>}</div>
        <label className="check"><input type="checkbox" checked={map.invert} onChange={e => setMap({ ...map, invert: e.target.checked })} />Inverti entrate e uscite (serve per alcune carte di credito)</label></section>
      {list.length ? <section className="card"><h2>{list.length === 1 ? '1 movimento trovato' : `${list.length} movimenti trovati`}</h2>
        <p className="summary">{known > 0 && <span><b>{known}</b> già importati</span>}{similar > 0 && <span><b>{similar}</b> forse già scritti a mano, non selezionati</span>}{res!.skipped > 0 && <span><b>{res!.skipped}</b> righe senza data o importo, ignorate</span>}{before > 0 && <span><b>{before}</b> precedenti al {shortDate(opening)}: entrano nelle statistiche ma non cambiano il saldo</span>}</p>
        <ul className="list import">{list.slice(0, limit).map(c => { const dead = live.has(c.tx.id); return <li key={c.tx.id} className={dead ? 'dim' : ''}><label><input type="checkbox" disabled={dead} checked={!dead && on(c)} onChange={e => setPick({ ...pick, [c.tx.id]: e.target.checked })} />
          <span className="what"><b>{c.tx.note || 'Senza descrizione'}</b><small>{shortDate(c.tx.date, d.today)}{dead ? ', già importato' : c.status === 'known' ? ', eliminato in precedenza' : c.similar ? `, simile a “${c.similar.note || d.cat(c.similar.categoryId)?.name || 'movimento'}” del ${shortDate(c.similar.date, d.today)}` : ''}</small></span>
          <span className={'amt ' + c.tx.type}>{c.tx.type === 'in' ? '+' : '−'}{fmt(c.tx.cents)}</span></label>
          {!dead && <select aria-label={`Categoria di ${c.tx.note}`} value={cats[c.tx.id] ?? c.tx.categoryId ?? ''} onChange={e => setCats({ ...cats, [c.tx.id]: e.target.value })}><option value="">Senza categoria</option>{d.cats.filter(k => k.type === c.tx.type).map(k => <option key={k.id} value={k.id}>{k.name}</option>)}</select>}</li> })}</ul>
        {list.length > limit && <button className="btn wide" onClick={() => setLimit(limit + 200)}>Mostra altri ({list.length - limit})</button>}
        <div className="bar"><button className="btn main" disabled={!chosen.length} onClick={run}>{chosen.length === 1 ? 'Importa 1 movimento' : `Importa ${chosen.length} movimenti`}</button></div></section>
        : <Empty title="Non trovo movimenti con queste colonne"><p>Prova a scegliere altre colonne per data e importo.</p></Empty>}</>}
  </>
}

// ---------- Esportazione ----------
export function Export() {
  const d = useData(), { toast } = useApi()
  return <><PageHead title="Esporta per Excel" back /><section className="card pad"><p>Crea un foglio con {d.txs.length === 1 ? 'il tuo movimento' : `i tuoi ${d.txs.length} movimenti`}, da aprire con Excel o Fogli Google.</p>
    <p className="hint">Questo file non è protetto da password e non serve come backup: per quello usa “Backup e passaggio al PC”.</p>
    <button className="btn main" disabled={!d.txs.length} onClick={async () => {
      if (PREVIEW) return toast('Nell’anteprima non si possono creare file: funziona nell’app installata')
      const text = toCsv(d.txs, d.accounts, d.cats), name = `movimenti-${todayISO()}.csv`, f = shareable(name, text, 'text/csv')
      if (f && matchMedia('(pointer: coarse)').matches) await share(f); else saveFile(name, text, 'text/csv')
    }}><Download aria-hidden />Crea il file</button></section></>
}

// ---------- Backup ----------
const MIN = 8
export function BackupPage() {
  const d = useData()
  return <><PageHead title="Backup e passaggio al PC" back /><div className="grid"><Create /><Restore /></div>
    <section className="card pad"><h2>Come usare l’app anche sul PC</h2><ol className="steps">
      <li>Sul telefono crea il backup e mandalo al PC: e-mail, WhatsApp Web, chiavetta o cartella condivisa vanno bene, perché il file è cifrato.</li>
      <li>Sul PC apri l’app e carica il file con “Unisci”.</li><li>Quando hai finito sul PC, fai il percorso inverso: crea il backup lì e uniscilo sul telefono.</li></ol>
      <p className="hint">Se modifichi lo stesso movimento su entrambi, resta la modifica più recente. {backupAge(d.meta.lastBackup as string, d.today)}.</p></section></>
}
function Create() {
  const d = useData(), { toast } = useApi(), [p, setP] = useState(''), [p2, setP2] = useState(''), [show, setShow] = useState(false), [busy, setBusy] = useState(false), [out, setOut] = useState(''), [tried, setTried] = useState(false)
  const name = `bilancio-${d.today}.bilancio.json`, f = out ? shareable(name, out, 'application/json') : null
  const done = async (msg: string) => { await setMeta('lastBackup', d.today); setOut(''); setP(''); setP2(''); setTried(false); toast(msg) }
  if (PREVIEW) return <section className="card pad"><h2>Crea un backup</h2><p>In questa anteprima non si possono salvare file. Nell’app installata qui scegli una password e ottieni un file cifrato da mandare al PC.</p></section>
  return <section className="card pad"><h2>Crea un backup</h2>{out ? <>
    <p><b>Il backup è pronto.</b> Salvalo o condividilo adesso.</p>
    <div className="btns">{f && <button className="btn main" onClick={async () => { try { if (await share(f)) await done('Backup condiviso') } catch { toast('Condivisione non riuscita: usa “Salva”') } }}>Condividi</button>}
      <button className={'btn' + (f ? '' : ' main')} onClick={() => { saveFile(name, out, 'application/json'); done('Backup salvato nei download') }}>Salva sul dispositivo</button></div></>
    : <form noValidate onSubmit={async e => {
      e.preventDefault(); setTried(true); if (p.length < MIN || p !== p2) return
      setBusy(true); try { setOut(await encryptBackup(await snapshot(), p)) } catch { toast('Non riesco a cifrare: apri l’app dal suo indirizzo https') } setBusy(false)
    }}>
      <p className="hint">Il file contiene tutti i tuoi dati, protetti dalla password che scegli. <b>Se la dimentichi il backup non si può più aprire.</b></p>
      <Field label="Password" error={tried && p.length < MIN && `Almeno ${MIN} caratteri.`}><input type={show ? 'text' : 'password'} id="new-password" autoComplete="new-password" value={p} onChange={e => setP(e.target.value)} /></Field>
      <Field label="Ripeti la password" error={tried && p.length >= MIN && p !== p2 && 'Le due password sono diverse.'}><input type={show ? 'text' : 'password'} id="new-password-2" autoComplete="new-password" value={p2} onChange={e => setP2(e.target.value)} /></Field>
      <label className="check"><input type="checkbox" checked={show} onChange={e => setShow(e.target.checked)} />Mostra la password</label>
      <button className="btn main" disabled={busy}>{busy ? 'Cifratura in corso…' : 'Crea il backup'}</button></form>}</section>
}
export function Restore({ first }: { first?: boolean }) {
  const d = useData(), { toast, go } = useApi(), [text, setText] = useState(''), [p, setP] = useState(''), [err, setErr] = useState(''), [busy, setBusy] = useState(false), [res, setRes] = useState<{ snap: Snapshot; createdAt: string }>()
  const live = (k: (typeof TABLES)[number]) => res!.snap[k].filter(r => !r.deleted).length
  const end = async (msg: string) => { await db.meta.delete('demo'); await runAutomatic(); setRes(undefined); setText(''); setP(''); go('riepilogo'); toast(msg) }
  return <section className="card pad"><h2>{first ? 'Ho già un backup' : 'Carica un backup'}</h2>
    <Field label="File di backup" error={err}><input type="file" id="backup-file" onChange={async e => {
      setErr(''); setRes(undefined); setText(''); const f = e.target.files?.[0]; if (!f) return
      try { const t = await f.text(); readHeader(t); setText(t) } catch (x) { setErr((x as Error).message) }
    }} /></Field>
    {text && !res && <form onSubmit={async e => { e.preventDefault(); setErr(''); setBusy(true); try { setRes(await decryptBackup(text, p)) } catch (x) { setErr((x as Error).message) } setBusy(false) }}>
      <Field label="Password del backup"><input type="password" id="backup-password" autoComplete="current-password" value={p} onChange={e => setP(e.target.value)} /></Field><button className="btn main" disabled={busy || !p}>{busy ? 'Apertura…' : 'Apri il backup'}</button></form>}
    {res && <><p>Backup del <b>{new Date(res.createdAt).toLocaleString('it-IT', { dateStyle: 'long', timeStyle: 'short' })}</b>: {live('accounts')} conti, {live('txs')} movimenti, {live('recurrings')} scadenze{live('tax') > 0 && ' e i dati del 730'}.</p>
      <div className="btns"><button className="btn main" onClick={async () => { const r = await applyMerge(res.snap); end(r.added + r.updated + r.removed ? `Backup unito: ${r.added} nuovi, ${r.updated} aggiornati, ${r.removed} eliminati` : 'Era già tutto aggiornato') }}>{first ? 'Carica' : 'Unisci'}</button>
        {!first && <ConfirmBtn label="Sostituisci tutto" ask="Confermi? Cancella i dati attuali" onConfirm={async () => { await replaceAll(res.snap); end('Archivio sostituito con il backup') }} />}</div>
      {!first && <p className="hint">“Unisci” aggiunge le novità e tiene i dati di questo dispositivo{d.meta.demo ? ' (per ora sono quelli di esempio)' : ''}. “Sostituisci tutto” li cancella e li rimpiazza.</p>}</>}
  </section>
}

// ---------- Info ----------
export function Info() {
  const { toast, go } = useApi()
  return <><PageHead title="Installazione e privacy" back />
    <section className="card pad"><h2>Installa l’app</h2>{isStandalone() ? <p>L’app è installata su questo dispositivo.</p> : <>
      {canInstall() && <button className="btn main" onClick={install}><Smartphone aria-hidden />Installa su questo dispositivo</button>}
      <ul className="steps"><li><b>iPhone:</b> apri l’indirizzo in Safari, tocca Condividi e poi “Aggiungi alla schermata Home”.</li><li><b>Android:</b> apri l’indirizzo in Chrome, tocca il menu con i tre puntini e poi “Installa app”.</li><li><b>PC Windows:</b> apri l’indirizzo in Edge o Chrome e clicca l’icona di installazione nella barra degli indirizzi.</li></ul></>}
      {isIOS() && !isStandalone() && <p className="hint">Su iPhone l’app installata ha un archivio separato da Safari: installala prima di inserire i dati.</p>}</section>
    <section className="card pad"><h2>Dove stanno i tuoi dati</h2><p>Solo su questo dispositivo. L’app non ha server né account e non invia nulla a nessuno.</p>
      <p>Per questo, se perdi il telefono, disinstalli l’app o cancelli i dati del browser, l’unica copia è il backup. Chi usa il tuo dispositivo sbloccato può aprire l’app: tieni attivo il blocco schermo.</p></section>
    <section className="card pad"><h2>Cancella tutto</h2><p>Elimina conti, movimenti e impostazioni da questo dispositivo. I backup già creati restano validi.</p><ConfirmBtn label="Cancella tutti i dati" ask="Confermi? Non si può annullare" onConfirm={async () => { await wipe(); go('riepilogo'); toast('Archivio cancellato') }} /></section></>
}
