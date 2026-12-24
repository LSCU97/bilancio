import { dayLabel } from '../core/dates'
import { fmt, fmtSigned } from '../core/money'
import type { Tx } from '../core/types'
import { CatIcon, useApi, useData } from './kit'
import { TxSheet } from './TxSheet'

export function TxList({ txs }: { txs: Tx[] }) {
  const { today, cat, account } = useData(), { open } = useApi()
  const days = new Map<string, Tx[]>()
  for (const t of txs) days.set(t.date, [...(days.get(t.date) ?? []), t])
  return <>{[...days].map(([d, list]) => {
    const net = d > today ? 0 : list.reduce((s, t) => s + (t.type === 'in' ? t.cents : t.type === 'out' ? -t.cents : 0), 0)
    return (
      <section className="day" key={d}>
        <h3>{dayLabel(d, today)}{d > today && <em>in programma</em>}{net !== 0 && <span>{fmtSigned(net)}</span>}</h3>
        <ul className="list">{list.map(t => {
          const c = cat(t.categoryId), name = t.type === 'transfer' ? 'Trasferimento' : c?.name ?? 'Senza categoria'
          const where = t.type === 'transfer' ? `${account(t.accountId)?.name ?? '?'} → ${account(t.toAccountId)?.name ?? '?'}` : account(t.accountId)?.name ?? ''
          return <li key={t.id}><button onClick={() => open(<TxSheet tx={t} />)}>
            <CatIcon cat={c} transfer={t.type === 'transfer'} />
            <span className="what"><b>{t.note || name}</b><small>{t.note ? `${name} · ${where}` : where}</small></span>
            <span className={'amt ' + t.type}>{t.type === 'in' ? '+' : t.type === 'out' ? '−' : ''}{fmt(t.cents)}</span>
          </button></li>
        })}</ul>
      </section>)
  })}</>
}
