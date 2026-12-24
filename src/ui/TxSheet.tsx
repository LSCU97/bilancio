import { useState } from 'react'
import { addDays } from '../core/dates'
import { toInput } from '../core/money'
import type { Tx, TxType } from '../core/types'
import { newId, remove, save, setMeta } from '../db'
import { AccountSelect, CatPicker, Field, Money, Seg, Sheet, positive, useApi, useData } from './kit'

export function useDeleteTx() {
  const { toast, close } = useApi(), { recs } = useData()
  return async (tx: Tx) => {
    const manual = recs.some(r => !r.auto && tx.id.startsWith(`rec_${r.id}_`))
    await remove('txs', tx.id, manual); close()
    toast(manual ? 'Movimento eliminato: la scadenza è di nuovo da pagare' : 'Movimento eliminato', () => save('txs', tx))
  }
}

export function TxSheet({ tx }: { tx?: Tx }) {
  const { accounts, today, meta } = useData(), { close, toast } = useApi(), del = useDeleteTx()
  const active = accounts.filter(a => !a.archived)
  const last = active.find(a => a.id === meta.lastAccount)?.id ?? active[0]?.id ?? ''
  const [type, setType] = useState<TxType>(tx?.type ?? 'out')
  const [amount, setAmount] = useState(tx ? toInput(tx.cents) : '')
  const [cat, setCat] = useState(tx?.categoryId)
  const [acc, setAcc] = useState(tx?.accountId ?? last)
  const [to, setTo] = useState(tx?.toAccountId ?? '')
  const [date, setDate] = useState(tx?.date ?? today)
  const [note, setNote] = useState(tx?.note ?? '')
  const [tried, setTried] = useState(false)
  const cents = positive(amount), needTo = type === 'transfer' && (!to || to === acc)

  const submit = async () => {
    setTried(true)
    if (!cents || !date || !acc || needTo) return
    await save('txs', {
      id: tx?.id ?? newId(), type, cents, date, accountId: acc, note: note.trim(),
      ...(type === 'transfer' ? { toAccountId: to } : { categoryId: cat }),
    })
    await setMeta('lastAccount', acc)
    close(); toast(tx ? 'Movimento aggiornato' : 'Movimento salvato')
  }
  return (
    <Sheet title={tx ? 'Modifica movimento' : 'Nuovo movimento'} onSubmit={submit}
      extra={tx && <button type="button" className="btn danger" onClick={() => del(tx)}>Elimina</button>}>
      <Seg label="Tipo" value={type} onChange={v => { setType(v); setCat(undefined) }} options={[['out', 'Uscita'], ['in', 'Entrata'], ['transfer', 'Trasferimento']]} />
      <Money big auto={!tx} label="Importo in euro" value={amount} onChange={setAmount} />
      {tried && !cents && <small className="err" role="alert">Scrivi un importo maggiore di zero, per esempio 12,50.</small>}
      {type !== 'transfer' && <CatPicker type={type} value={cat} onChange={setCat} />}
      <div className="row2">
        <Field label={type === 'transfer' ? 'Dal conto' : 'Conto'}><AccountSelect value={acc} onChange={setAcc} /></Field>
        {type === 'transfer' && <Field label="Al conto" error={tried && needTo && (active.length < 2 ? 'Serve un secondo conto: crealo in Altro, Conti.' : 'Scegli il conto di arrivo.')}>
          <AccountSelect value={to} onChange={setTo} except={acc} empty="Scegli" /></Field>}
        <Field label="Data" error={tried && !date && 'Scegli una data.'}><input type="date" value={date} onChange={e => setDate(e.target.value)} /></Field>
      </div>
      <div className="quick">{[['Oggi', today], ['Ieri', addDays(today, -1)]].map(([l, d]) =>
        <button key={l} type="button" aria-pressed={date === d} onClick={() => setDate(d)}>{l}</button>)}</div>
      <Field label="Descrizione (facoltativa)"><input value={note} maxLength={200} onChange={e => setNote(e.target.value)} placeholder={type === 'in' ? 'Stipendio di dicembre' : type === 'out' ? 'Spesa al mercato' : 'Prelievo'} /></Field>
    </Sheet>
  )
}
