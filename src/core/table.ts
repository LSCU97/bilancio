import { strFromU8, unzipSync } from 'fflate'
import { iso } from './dates'

export type Cell = string | number | null
export type Grid = Cell[][]

/** Legge un estratto conto CSV, XLSX o XLS "finto" (una tabella HTML, come lo generano alcune banche). */
export function readGrid(bytes: Uint8Array): Grid {
  if (bytes[0] === 0x50 && bytes[1] === 0x4b) return readXlsx(bytes)
  if (bytes[0] === 0xd0 && bytes[1] === 0xcf)
    throw new Error('È un vecchio file .xls: aprilo con Excel, salvalo come .xlsx o CSV e riprova.')
  if (bytes[0] === 0x25 && bytes[1] === 0x50) throw new Error('È un PDF: dal sito della banca scarica i movimenti in formato CSV o Excel.')
  const text = decode(bytes)
  if (/^\s*</.test(text)) {
    const rows = [...new DOMParser().parseFromString(text, 'text/html').querySelectorAll('tr')]
      .map(tr => [...tr.children].map(td => td.textContent?.replace(/\s+/g, ' ').trim() || null))
    if (!rows.length) throw new Error('Non trovo una tabella di movimenti in questo file.')
    return rows
  }
  return parseCsv(text)
}

export function decode(b: Uint8Array): string {
  if (b[0] === 0xff && b[1] === 0xfe) return new TextDecoder('utf-16le').decode(b)
  try { return new TextDecoder('utf-8', { fatal: true }).decode(b) } catch { return new TextDecoder('windows-1252').decode(b) }
}

export function parseCsv(text: string): Grid {
  const split = (delim: string) => {
    const rows: string[][] = [[]]
    let cur = '', quoted = false
    const push = () => { rows[rows.length - 1].push(cur.trim()); cur = '' }
    for (let i = 0; i < text.length; i++) {
      const c = text[i]
      if (quoted) {
        if (c !== '"') cur += c
        else if (text[i + 1] === '"') { cur += '"'; i++ } else quoted = false
      } else if (c === '"' && !cur.trim()) { quoted = true; cur = '' }
      else if (c === delim) push()
      else if (c === '\n' || c === '\r') { if (c === '\r' && text[i + 1] === '\n') i++; push(); rows.push([]) }
      else cur += c
    }
    push()
    return rows.filter(r => r.some(Boolean))
  }
  // Il separatore giusto è quello che dà più righe con lo stesso numero di colonne.
  let best: string[][] = [], score = -1
  for (const d of [';', '\t', ',', '|']) {
    const rows = split(d), counts = new Map<number, number>()
    for (const r of rows) if (r.length > 1) counts.set(r.length, (counts.get(r.length) ?? 0) + 1)
    const s = Math.max(0, ...[...counts].map(([cols, n]) => n * Math.min(cols, 6)))
    if (s > score) { best = rows; score = s }
  }
  return best.map(r => r.map(c => c || null))
}

const xml = (s: string) => new DOMParser().parseFromString(s, 'application/xml')
const tags = (n: Document | Element, name: string) => [...n.getElementsByTagNameNS('*', name)]

export function readXlsx(bytes: Uint8Array): Grid {
  let total = 0
  const files = unzipSync(bytes, {
    filter: f => {
      if (!/^xl\/(workbook|sharedStrings|styles|worksheets\/[^/]+)\.xml$/.test(f.name)) return false
      if ((total += f.originalSize) > 150e6) throw new Error('Il file è troppo grande.')
      return true
    },
  })
  const get = (n: string) => files[n] ? xml(strFromU8(files[n])) : null
  const wb = get('xl/workbook.xml')
  if (!wb) throw new Error('Non riesco a leggere questo file Excel.')
  const is1904 = /^(1|true)$/.test(tags(wb, 'workbookPr')[0]?.getAttribute('date1904') ?? '')
  const shared = tags(get('xl/sharedStrings.xml') ?? xml('<x/>'), 'si')
    .map(si => tags(si, 't').filter(t => t.parentElement?.localName !== 'rPh').map(t => t.textContent).join(''))
  const styles = get('xl/styles.xml')
  const custom = new Map(styles ? tags(styles, 'numFmt').map(n => [n.getAttribute('numFmtId'), n.getAttribute('formatCode') ?? '']) : [])
  const isDate = (styles ? tags(tags(styles, 'cellXfs')[0] ?? styles, 'xf') : []).map(xf => {
    const id = xf.getAttribute('numFmtId') ?? '0', n = +id
    return custom.has(id) ? /[dy]/i.test(custom.get(id)!.replace(/"[^"]*"|\[[^\]]*\]|\\./g, '')) : (n >= 14 && n <= 17) || n === 22 || (n >= 27 && n <= 36) || (n >= 50 && n <= 58)
  })
  const toDate = (n: number) => {
    const t = new Date(Date.UTC(is1904 ? 1904 : 1899, is1904 ? 0 : 11, is1904 ? 1 : 30) + Math.floor(n) * 864e5)
    return iso(t.getUTCFullYear(), t.getUTCMonth() + 1, t.getUTCDate())
  }
  const sheets = Object.keys(files).filter(n => n.includes('worksheets/')).sort((a, b) => a.localeCompare(b, 'en', { numeric: true }))
  let best: Grid = []
  for (const name of sheets) {
    const grid: Grid = tags(get(name)!, 'row').map(row => {
      const out: Cell[] = []
      for (const c of tags(row, 'c')) {
        const ref = (c.getAttribute('r') ?? '').replace(/\d+/g, '')
        const col = ref ? [...ref].reduce((n, ch) => n * 26 + ch.charCodeAt(0) - 64, 0) - 1 : out.length
        if (col > 200) continue
        while (out.length < col) out.push(null)
        const t = c.getAttribute('t'), v = tags(c, 'v')[0]?.textContent ?? ''
        out[col] = t === 's' ? shared[+v]?.trim() || null
          : t === 'inlineStr' ? tags(c, 't').map(x => x.textContent).join('').trim() || null
          : t === 'str' || t === 'd' ? v.trim() || null
          : t === 'e' || t === 'b' || v === '' ? null
          : isDate[+(c.getAttribute('s') ?? 0)] ? toDate(+v) : +v
      }
      return out
    }).filter(r => r.some(c => c !== null))
    if (grid.length > best.length) best = grid
  }
  if (!best.length) throw new Error('Il file Excel è vuoto.')
  return best
}
