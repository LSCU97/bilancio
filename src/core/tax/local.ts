import { bracketTax } from './rules'

const STD = [15000, 28000, 50000, Infinity]
const steps = (r: number[]): [number, number][] => r.map((x, i) => [STD[i], x])
const flat = (r: number): [number, number][] => [[Infinity, r]]
/** Figli fiscalmente a carico pesati per quota e mesi; n = quanti sono. */
export interface Kids { n: number; weight: number; disabled: number; minors: number }
export interface LocalCtx { gross: number; kids: Kids; disabled: boolean }
interface Region { name: string; prov: string; tax: (year: number, x: number, c: LocalCtx) => number }
const simple = (r: number[] | ((y: number) => number[])) => (y: number, x: number) => { const v = typeof r === 'function' ? r(y) : r; return bracketTax(x, v.length === 1 ? flat(v[0]) : steps(v)) }

/** Addizionali regionali 2025 e 2026 (finanze.gov.it). Codici regione del modello 730. */
export const REGIONS: Record<string, Region> = {
  '01': { name: 'Abruzzo', prov: 'AQ CH PE TE', tax: simple([1.67, 1.67, 2.87, 3.33]) },
  '02': { name: 'Basilicata', prov: 'MT PZ', tax: simple([1.23]) },
  '03': { name: 'Bolzano (provincia autonoma)', prov: 'BZ', tax: (y, x, c) => Math.max(0, simple([1.23, 1.23, 1.23, 1.73])(y, x) - (x <= 90000 ? 430.5 + 340 * c.kids.weight : 0) - (x > 50000 ? Math.min(125, 125 * (x - 50000) / 25000) : 0)) },
  '04': { name: 'Calabria', prov: 'CS CZ KR RC VV', tax: simple([1.73]) },
  '05': { name: 'Campania', prov: 'AV BN CE NA SA', tax: (y, x, c) => simple([1.73, 2.96, 3.2, 3.33])(y, x) - (x <= 28000 ? (c.kids.n >= 2 ? 30 * c.kids.weight : 0) + 40 * c.kids.disabled : 0) },
  '06': { name: 'Emilia-Romagna', prov: 'BO FC FE MO PC PR RA RE RN', tax: simple(y => [1.33, 1.93, y === 2025 ? 2.93 : 2.78, 3.33]) },
  '07': { name: 'Friuli-Venezia Giulia', prov: 'GO PN TS UD', tax: (_, x) => x * (x <= 15000 ? 0.7 : 1.23) / 100 },
  '08': { name: 'Lazio', prov: 'FR LT RI RM VT', tax: (y, x) => x <= 28000 ? x * 1.73 / 100 : simple([1.73, 3.33, 3.33, 3.33])(y, x) - (x <= (y === 2025 ? 35000 : 30000) ? 60 : 0) },
  '09': { name: 'Liguria', prov: 'GE IM SP SV', tax: (y, x, c) => simple([1.23, 1.23, 3.18, 3.23])(y, x) - (y === 2025 && x <= 28000 ? (c.kids.n >= 2 ? 45 * (c.kids.weight - c.kids.disabled) : 0) + 50 * c.kids.disabled : 0) },
  '10': { name: 'Lombardia', prov: 'BG BS CO CR LC LO MB MI MN PV SO VA', tax: simple([1.23, 1.58, 1.72, 1.73]) },
  '11': { name: 'Marche', prov: 'AN AP FM MC PU', tax: (y, x, c) => x <= 50000 && c.kids.disabled > 0 ? x * 1.23 / 100 : simple([1.23, 1.53, 1.7, 1.73])(y, x) },
  '12': { name: 'Molise', prov: 'CB IS', tax: simple([2.03, 2.23, 3.63, 3.63]) },
  '13': { name: 'Piemonte', prov: 'AL AT BI CN NO TO VB VC', tax: (y, x, c) => simple(y === 2025 ? [1.62, 2.13, 2.75, 3.33] : [1.62, 2.68, 3.31, 3.33])(y, x) - (c.kids.n > (y === 2025 ? 3 : 2) ? 100 * c.kids.weight : 0) - (y === 2025 ? 250 : 500) * c.kids.disabled },
  '14': { name: 'Puglia', prov: 'BA BR BT FG LE TA', tax: (y, x, c) => simple(y === 2025 ? [1.33, 1.43, 1.63, 1.85] : [1.33, 2.13, 3.23, 3.33])(y, x) - (c.kids.n > 3 ? 20 * c.kids.weight + 375 * c.kids.disabled : 0) },
  '15': { name: 'Sardegna', prov: 'CA NU OG OR OT SS SU VS', tax: (_, x, c) => x * 1.23 / 100 - (x <= 50000 ? 200 * c.kids.minors + 100 * Math.min(c.kids.minors, c.kids.disabled) : 0) },
  '16': { name: 'Sicilia', prov: 'AG CL CT EN ME PA RG SR TP', tax: simple([1.23]) },
  '17': { name: 'Toscana', prov: 'AR FI GR LI LU MS PI PO PT SI', tax: simple([1.42, 1.43, 3.32, 3.33]) },
  '18': { name: 'Trento (provincia autonoma)', prov: 'TN', tax: (y, x, c) => x <= 30000 ? 0 : simple([1.23, 1.23, 1.23, 1.73])(y, x) - (x <= 50000 ? 246 * c.kids.weight : 0) },
  '19': { name: 'Umbria', prov: 'PG TR', tax: (y, x) => x <= 28000 ? x * 1.23 / 100 : simple([1.73, 3.02, 3.12, 3.33])(y, x) - (x <= 50000 ? 150 : 0) },
  '20': { name: 'Valle d’Aosta', prov: 'AO', tax: (_, x, c) => c.gross <= 15000 ? 0 : x * 1.23 / 100 },
  '21': { name: 'Veneto', prov: 'BL PD RO TV VE VI VR', tax: (_, x, c) => x * (x <= 50000 && (c.disabled || c.kids.disabled > 0) ? 0.9 : 1.23) / 100 },
}
export const regionTax = (code: string | undefined, year: number, x: number, c: LocalCtx) => code && REGIONS[code] ? Math.max(0, REGIONS[code].tax(year, x, c)) : 0
/** "0.8", "0.5/0.6/0.8" (scaglioni 28/50 o 15/28/50 mila), "@12000" soglia di esenzione. */
export function parseCom(s: string) {
  const [r, e] = s.replace('*', '').split('@'), v = r.split('/').map(Number)
  return { rates: v, exempt: Number(e || 0), special: s.endsWith('*') }
}
export function comTax(s: string | undefined, x: number) {
  if (!s || s === '?' || s === '-') return 0
  const { rates, exempt } = parseCom(s); if (x <= exempt) return 0
  return bracketTax(x, rates.length === 1 ? flat(rates[0]) : rates.length === 3 ? [[28000, rates[0]], [50000, rates[1]], [Infinity, rates[2]]] : steps(rates))
}
export interface Town { code: string; name: string; prov: string; rates: Record<number, string> }
let towns: Promise<Town[]> | undefined
/** Elenco ufficiale dei comuni: caricato solo quando serve. */
export const loadTowns = () => towns ??= import('./comuni.txt?raw').then(m => m.default.split('\n').map(l => { const [code, name, prov, a, b] = l.split(';'); return { code, name, prov, rates: { 2025: a, 2026: b === '=' ? a : b } } }))
export const provRegion = (prov: string) => Object.entries(REGIONS).find(([, r]) => r.prov.split(' ').includes(prov))?.[0]
