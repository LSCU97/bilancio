import { useEffect, useRef, useState } from 'react'
import { monthLabel, monthShort } from '../core/dates'
import { fmt, fmtSigned } from '../core/money'

interface Row { month: string; in: number; out: number }
const nice = (v: number) => {
  const p = 10 ** Math.floor(Math.log10(v || 1)), f = v / p
  return (f <= 1 ? 1 : f <= 2 ? 2 : f <= 2.5 ? 2.5 : f <= 5 ? 5 : 10) * p
}
const num = new Intl.NumberFormat('it-IT', { useGrouping: 'always' } as Intl.NumberFormatOptions)

export function MonthBars({ rows, selected, onSelect }: { rows: Row[]; selected: string; onSelect: (m: string) => void }) {
  const box = useRef<HTMLDivElement>(null), [w, setW] = useState(0), [tip, setTip] = useState<number | null>(null)
  useEffect(() => { const ro = new ResizeObserver(e => setW(e[0].contentRect.width)); ro.observe(box.current!); return () => ro.disconnect() }, [])
  const H = 176, top = 10, left = 46, step = nice(Math.max(100, ...rows.flatMap(r => [r.in, r.out])) / 100 / 4), max = step * Math.max(1, Math.ceil(Math.max(...rows.flatMap(r => [r.in, r.out])) / 100 / step))
  const y = (euro: number) => top + (H - top) * (1 - euro / max)
  const band = (w - left) / rows.length, bw = Math.min(22, Math.max(5, (band - 14) / 2))
  const bar = (x: number, cents: number, cls: string) => {
    const h = H - y(cents / 100), r = Math.min(4, h, bw / 2)
    return cents > 0 && <path className={cls} d={`M${x} ${H}V${H - h + r}q0 ${-r} ${r} ${-r}h${bw - 2 * r}q${r} 0 ${r} ${r}V${H}Z`} />
  }
  const t = tip == null ? null : rows[tip]
  return (
    <div className="chart" ref={box} onPointerLeave={() => setTip(null)}>
      <p className="legend"><span><i className="k-in" />Entrate</span><span><i className="k-out" />Uscite</span></p>
      {w > 0 && <svg width={w} height={H + 28} role="group" aria-label="Entrate e uscite per mese">
        {Array.from({ length: Math.round(max / step) + 1 }, (_, i) => i * step).map(v => <g key={v}>
          <line className={v ? 'grid' : 'base'} x1={left} x2={w} y1={y(v)} y2={y(v)} /><text x={left - 8} y={y(v) + 4} textAnchor="end">{num.format(v)}</text></g>)}
        {rows.map((r, i) => {
          const c = left + band * (i + 0.5)
          return <g key={r.month} className={'m' + (r.month === selected ? ' on' : '')} tabIndex={0} role="button" aria-pressed={r.month === selected}
            aria-label={`${monthLabel(r.month)}: entrate ${fmt(r.in)}, uscite ${fmt(r.out)}`} onClick={() => onSelect(r.month)}
            onKeyDown={e => { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); onSelect(r.month) } }}
            onPointerMove={() => setTip(i)} onFocus={() => setTip(i)} onBlur={() => setTip(null)}>
            <rect className="hit" x={left + band * i} y={0} width={band} height={H + 28} rx={8} />
            {bar(c - bw - 1, r.in, 'b-in')}{bar(c + 1, r.out, 'b-out')}
            <text x={c} y={H + 19} textAnchor="middle">{monthShort(r.month)}</text>
          </g>
        })}
      </svg>}
      {t && <div className="tip" style={{ left: Math.min(w - 172, Math.max(0, left + band * (tip! + 0.5) - 86)) }}>
        <b>{monthLabel(t.month)}</b><span><i className="k-in" /><strong>{fmt(t.in)}</strong> entrate</span><span><i className="k-out" /><strong>{fmt(t.out)}</strong> uscite</span>
        <span className="net"><strong>{fmtSigned(t.in - t.out)}</strong> differenza</span></div>}
      <details><summary>Vedi i numeri</summary><table><thead><tr><th>Mese</th><th>Entrate</th><th>Uscite</th><th>Differenza</th></tr></thead>
        <tbody>{rows.map(r => <tr key={r.month}><td>{monthLabel(r.month)}</td><td>{fmt(r.in)}</td><td>{fmt(r.out)}</td><td>{fmtSigned(r.in - r.out)}</td></tr>)}</tbody></table></details>
    </div>
  )
}
