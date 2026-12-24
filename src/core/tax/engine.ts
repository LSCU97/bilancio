import { diffDays } from '../dates'
import { comTax, regionTax, type Kids, type LocalCtx } from './local'
import { DEDUCTIONS, EXPENSES, RULES, WORKS, childDed, childMonths, eu, extraDed, irpef, marginal, mobiliCap, otherDed, parentDed, sommaEsente, spouseDed, workDed } from './rules'
import { DIP, isKind, type CU, type Home, type Job, type Person, type Slip, type SlipParts, type TaxItem, type TaxProfile, type Work } from './types'

const c = (cents?: number) => eu((cents ?? 0) / 100)
const sum = <T>(l: T[], f: (x: T) => number) => l.reduce((a, x) => a + f(x), 0)
const clampYear = (d: string, y: number, end: boolean) => d < `${y}-01-01` ? `${y}-01-01` : d > `${y}-12-31` ? `${y}-12-31` : d || (end ? `${y}-12-31` : `${y}-01-01`)
export const jobDays = (j: Job, y: number) => { const a = clampYear(j.from, y, false), b = clampYear(j.to, y, true); return a > b ? 0 : Math.min(365, diffDays(a, b) + 1) }
/** Giorni coperti da almeno un rapporto: i periodi contemporanei contano una volta sola. */
export function unionDays(jobs: Job[], y: number) {
  let end = '', n = 0
  for (const [a, b] of jobs.map(j => [clampYear(j.from, y, false), clampYear(j.to, y, true)]).sort((p, q) => p[0] < q[0] ? -1 : 1)) {
    if (a > b) continue
    if (!end || a > end) { n += diffDays(a, b) + 1; end = b } else if (b > end) { n += diffDays(end, b); end = b }
  }
  return Math.min(n, 365, sum(jobs, j => j.cu?.days ?? jobDays(j, y)))
}

/** Un reddito pronto per il calcolo, in euro interi. */
export interface Source { id: string; job: Job; income: number; days: number; irpef: number; reg: number; com: number; comNext: number; ti: number; somma: number; from: 'cu' | 'slips' | 'forecast' | 'empty'; seen: number; missing: number[]
  /** Somma dei cedolini inseriti, prima della previsione. */ paid?: { income: number; irpef: number }
  /** Conguaglio che il datore deve ancora fare in busta, positivo se a debito. */ later?: number }
interface EmployerCtx { year: number; profile: TaxProfile; com?: string; family: (R: number) => number; local: Omit<LocalCtx, 'gross'> }
/** Quanto trattiene un datore di lavoro che conosce solo il proprio stipendio (conguaglio di fine anno). */
export function employer(j: Job, income: number, days: number, x: EmployerCtx) {
  const gross = irpef(x.year, income), dip = DIP.includes(j.type)
  const work = j.noDed || j.type === 'assimilato' ? 0 : workDed(income, days, j.fixed), extra = dip && !j.noDed ? extraDed(income, days) : 0
  const net = eu(Math.max(0, gross - work - extra - (j.family ? x.family(income) : 0)))
  const ti = j.noDed || j.type === 'assimilato' || income > 15000 || gross <= work - 75 * days / 365 ? 0 : eu(1200 * days / 365)
  const reg = net > 0 ? eu(regionTax(x.profile.region, x.year, income, { ...x.local, gross: income })) : 0, com = net > 0 ? eu(comTax(x.com, income)) : 0
  return { irpef: net, ti, somma: dip && !j.noDed ? eu(sommaEsente(income, income, days)) : 0, reg, com, comNext: eu(com * 0.3) }
}
const rank = (m: number) => m === 14 ? 6.5 : m === 13 ? 11.5 : m
/** Previsione dell'anno dai cedolini: i mesi mancanti valgono come la media di quelli inseriti. Importi in centesimi. */
/** I cedolini che contano: l'ultimo con i progressivi vale per tutti i mesi prima. */
const used = (slips: Slip[]) => {
  const list = [...slips].sort((p, q) => rank(p.month) - rank(q.month)), i = list.findLastIndex(s => s.ytd || s.ac)
  if (i < 0) return list
  const s = list[i], till = (f: (s: Slip) => number | undefined) => sum(list.slice(0, i + 1), x => f(x) ?? 0)
  return [s.ac ? { ...s, ytd: true, ...s.ac, ti: till(x => x.ti), somma: till(x => x.somma) } : s, ...list.slice(i + 1)]
}
export function project(j: Job, slips: Slip[], year: number) {
  const a = +clampYear(j.from, year, false).slice(5, 7), b = +clampYear(j.to, year, true).slice(5, 7), months = Math.max(0, b - a + 1)
  const all = used(slips), last = all.find(s => s.ytd), rest = all.filter(s => s !== last), seen = new Set(rest.map(s => s.month))
  if (last) { for (let m = a; m <= Math.min(b, last.month > 12 ? Math.floor(rank(last.month)) : last.month); m++) seen.add(m); if (rank(last.month) >= 6.5) seen.add(14); if (rank(last.month) >= 11.5) seen.add(13) }
  const wanted = [...Array.from({ length: months }, (_, i) => a + i), ...(j.m13 ? [13] : []), ...(j.m14 ? [14] : [])]
  const unit = (m: number) => m > 12 ? months / 12 : 1, missing = wanted.filter(m => !seen.has(m))
  const income = sum(all, s => s.income), units = sum(wanted.filter(m => seen.has(m)), unit)
  return { income: income + (units ? Math.round(income / units * sum(missing, unit)) : 0), irpef: sum(all, s => s.irpef), mean: units ? income / units : 0, units, extra: sum(missing.filter(m => m > 12), unit), ti: sum(all, s => s.ti ?? 0), somma: sum(all, s => s.somma ?? 0), seen: wanted.length - missing.length, missing }
}
export function source(id: string, j: Job, slips: Slip[], x: EmployerCtx): Source {
  const days = j.cu?.days ?? jobDays(j, x.year), base = { id, job: j, days, seen: 0, missing: [] as number[] }
  if (j.type === 'occasionale') return { ...base, income: Math.max(0, c(j.cu?.income) - c(j.cu?.costs)), irpef: c(j.cu?.irpef), reg: 0, com: 0, comNext: 0, ti: 0, somma: 0, from: j.cu ? 'cu' : 'empty' }
  const fromCU = (cu: CU): Source => {
    const income = c(cu.income), e = employer(j, income, days, x), has = c(cu.irpef) > 0
    return { ...base, income, irpef: c(cu.irpef), reg: cu.reg != null ? c(cu.reg) : has ? e.reg : 0, com: cu.com != null ? c(cu.com) : has ? e.com : 0, comNext: cu.comNext != null ? c(cu.comNext) : has ? e.comNext : 0, ti: c(cu.ti), somma: c(cu.somma), from: 'cu' }
  }
  if (j.cu) return fromCU(j.cu)
  if (!slips.length) return { ...base, income: 0, irpef: 0, reg: 0, com: 0, comNext: 0, ti: 0, somma: 0, from: 'empty' }
  const p = project(j, slips, x.year), income = c(p.income), e = employer(j, income, days, x), done = !p.missing.length
  const paid = { income: c(sum(used(slips), s => s.income)), irpef: c(p.irpef) }, settled = slips.some(s => s.parts?.adj)
  // Mesi mancanti: stessa IRPEF media di quelli inseriti. Tredicesima e quattordicesima: aliquota piena, senza detrazioni.
  const months = p.missing.filter(m => m < 13).length, withheld = c(p.irpef + (p.units ? p.irpef / p.units * months : 0) + p.mean * p.extra * marginal(x.year, income) / 100)
  const later = settled ? undefined : e.irpef - withheld
  // NoiPA chiude l'anno a febbraio di quello dopo: la CU riporta le ritenute già conguagliate, non la somma dei cedolini.
  if (done && j.type === 'noipa' && !settled) return { ...base, income, ...e, from: 'slips', seen: p.seen, paid, later }
  return { ...base, paid, later: done ? undefined : later, income, irpef: done ? c(p.irpef) : e.irpef, reg: e.reg, com: e.com, comNext: e.comNext, ti: done ? c(p.ti) : e.ti, somma: done ? c(p.somma) : e.somma, from: done ? 'slips' : 'forecast', seen: p.seen, missing: p.missing }
}

/** Reddito di un immobile: quota tassata con l'IRPEF e quota in cedolare secca. */
export function homeIncome(h: Home) {
  const q = h.share / 100, d = Math.min(h.days, 365) / 365, riv = c(h.rendita) * 1.05 * d * q
  if (h.use === 'land') return { land: c(h.agrario) * 1.7 * 1.3 * d * q, dom: h.imu ? 0 : c(h.rendita) * 1.8 * 1.3 * d * q, main: 0, tax: 0, ced: 0, rate: 0 }
  const z = { land: 0, dom: 0, main: 0, tax: 0, ced: 0, rate: 0 }
  if (h.use === 'main' || h.use === 'pert') return h.imu ? z : { ...z, main: riv }
  if (h.use === 'rent') {
    const rent = c(h.rent) * q
    if (h.tax === 'irpef' || h.tax === 'irpefconc' || !h.tax) return { ...z, tax: Math.max(rent * (100 - (h.cut ?? 5)) / 100, riv) * (h.tax === 'irpefconc' ? 0.7 : 1) }
    return { ...z, ced: Math.max(rent, riv), rate: +h.tax.slice(3) }
  }
  const full = riv * (h.use === 'vacant' ? 4 / 3 : 1)
  return { ...z, tax: !h.imu ? full : h.sameTown ? full / 2 : 0 }
}
export function workRate(w: Work, year: number) {
  const t = WORKS[w.type], n = year - w.year + 1, cap = w.type === 'mobili' ? mobiliCap(w.year) : t.cap
  const spent = Math.min(c(w.amount), cap ?? Infinity)
  return { n, on: n >= 1 && n <= w.parts, spent, det: n >= 1 && n <= w.parts ? spent * w.rate / 100 / w.parts : 0 }
}

/** Ricava dalle voci del cedolino imponibile, IRPEF e netto attesi. Importi in centesimi. */
export function slipMath(p: SlipParts, x: { income?: number; irpef?: number; ti?: number; somma?: number }) {
  const n = (v?: number) => v ?? 0, all = (...v: (number | undefined)[]) => v.some(k => k != null) ? v.reduce<number>((a, k) => a + n(k), 0) : undefined
  const gross = all(p.base, p.extra, p.prize, p.exempt), social = p.social ?? all(p.soc1, p.soc2, p.soc3), left = gross != null && social != null ? gross - social - n(p.fund) : undefined
  const autoIncome = left != null ? left - n(p.exempt) : undefined, autoIrpef = p.grossTax != null ? Math.max(0, p.grossTax - n(p.ded) - n(p.dedFam) - n(p.dedCut)) : undefined
  const income = x.income ?? autoIncome, irpef = x.irpef ?? autoIrpef
  const net = left != null && irpef != null ? left - irpef - n(p.adj) - n(p.conf) - n(p.reg) - n(p.com) - n(p.comAcc) - n(p.other) + n(x.ti) + n(x.somma) : undefined
  return { gross, social: all(social, p.fund), autoIncome, autoIrpef, income, irpef, net }
}

export interface Result {
  year: number; sources: Source[]; R: number; gross: number; days: number
  /** Righi del 730-3, in euro interi. */ l: Record<number, number>
  /** Positivo = a debito, negativo = a favore. */ parts: { key: string; label: string; value: number; skipped?: boolean }[]
  balance: number; next: { label: string; value: number }[]; nextTotal: number
  why: string[]; warn: string[]; ready: boolean; forecast: boolean
}
const euro = (x: number) => new Intl.NumberFormat('it-IT', { maximumFractionDigits: 0, useGrouping: 'always' } as never).format(x) + ' €'
export const kidsOf = (people: Person[], year: number): Kids => {
  const k = people.filter(p => p.role === 'figlio'), w = (p: Person) => p.share / 100 * Math.min(p.months, 12) / 12
  return { n: k.length, weight: sum(k, w), disabled: sum(k.filter(p => p.disabled), w), minors: sum(k.filter(p => p.birth && year - +p.birth.slice(0, 4) < 18), w) }
}

/** Ricalcola l'anno come il modello 730. comRates = aliquote del comune ("0.8@12000"). */
export function compute(year: number, items: TaxItem[], comRates?: string): Result {
  const rule = RULES[year], mine = items.filter(i => i.year === year && !i.deleted)
  const profile = mine.find(isKind('profile'))?.data ?? {}, people = mine.filter(isKind('person')).map(i => i.data), slips = mine.filter(isKind('slip')).map(i => i.data)
  const com = profile.comRates || comRates, kids = kidsOf(people, year), local = { kids, disabled: !!profile.disabled }
  const family = (R: number) => {
    const sons = people.filter(p => p.role === 'figlio').map(p => ({ p, m: Math.min(childMonths(p.birth, year, p.disabled), p.months) })).filter(x => x.m > 0)
    const share = (p: Person, m: number) => p.share / 100 * m / 12, one = childDed(R, sons.length)
    let alone = false
    return { spouse: sum(people.filter(p => p.role === 'coniuge'), p => spouseDed(R) * Math.min(p.months, 12) / 12),
      sons: sum(sons, ({ p, m }) => { const v = one * share(p, m); if (!p.alone || alone) return v; alone = true; return Math.max(v, spouseDed(R) * m / 12) }),
      others: sum(people.filter(p => p.role === 'altro'), p => parentDed(R) * share(p, p.months)) }
  }
  const ctx: EmployerCtx = { year, profile, com, local, family: R => { const f = family(R); return f.spouse + f.sons + f.others } }
  const sources = mine.filter(isKind('job')).map(j => source(j.id, j.data, slips.filter(s => s.jobId === j.id), ctx)), live = sources.filter(s => s.income > 0)
  const of = (...t: string[]) => live.filter(s => t.includes(s.job.type)), dipS = of(...DIP), s1 = of(...DIP, 'cococo')
  const dip = sum(dipS, s => s.income), inc1 = sum(s1, s => s.income), assim = sum(of('assimilato'), s => s.income), occ = sum(of('occasionale'), s => s.income)
  const days = unionDays(s1.map(s => s.job), year), dipDays = unionDays(dipS.map(s => s.job), year), anyFixed = s1.some(s => s.job.fixed || s.job.type === 'cococo')

  const l: Record<number, number> = {}, set = (n: number, v: number) => l[n] = eu(v)
  const homes = mine.filter(isKind('home')).map(h => homeIncome(h.data)), main = eu(sum(homes, h => h.main)), build = eu(sum(homes, h => h.tax)) + main
  set(1, sum(homes, h => h.dom)); set(2, sum(homes, h => h.land)); set(3, build); set(4, inc1 + assim); set(5, occ); set(6, sum(homes, h => h.ced)); set(7, main)
  set(11, l[1] + l[2] + build + l[4] + occ); set(12, main)
  const R = l[11] - main + l[6]; l[137] = R
  const deds = mine.filter(isKind('deduction')).map(d => d.data)
  const cap = (code: string, v: number, used = 0) => Math.min(v, Math.max(0, (code === 'pensione' ? eu(rule.pension) : DEDUCTIONS[code]?.cap ?? Infinity) - used))
  const byCode = <T extends { code: string }>(list: T[]) => { const m = new Map<string, T[]>(); for (const x of list) m.set(x.code, [...m.get(x.code) ?? [], x]); return [...m] }
  set(13, sum(byCode(deds), ([k, list]) => DEDUCTIONS[k]?.each ? sum(list, d => cap(k, c(d.amount))) : cap(k, sum(list, d => c(d.amount)), sum(list, d => c(d.used)))))
  l[14] = Math.max(0, l[11] - l[12] - l[13]); set(16, irpef(year, l[14]))

  const f = family(R); set(21, f.spouse); set(22, f.sons); set(24, f.others)
  const w1 = inc1 ? workDed(R, days, anyFixed) : 0, w2 = assim || occ ? otherDed(R) : 0
  set(25, w1 >= w2 ? w1 : 0); set(27, w2 > w1 ? w2 : 0)

  // Spese, lavori in casa e limiti oltre 75.000 e 120.000 euro
  interface Row { line: number; spent: number; rate: number; free: boolean; taper: boolean; old: boolean; noCut: boolean; det: number }
  const rows: Row[] = byCode(mine.filter(isKind('expense')).map(e => e.data)).filter(([k]) => EXPENSES[k]).map(([k, list]) => {
    const t = EXPENSES[k], raw = t.each ? sum(list, e => Math.min(c(e.amount), t.cap!)) : Math.min(sum(list, e => c(e.amount)), t.cap ?? Infinity)
    const spent = t.max && R > t.max ? 0 : Math.max(0, raw - (t.fr ?? 0))
    return { line: t.fixed ? 38 : 28, spent, rate: t.rate, free: !!t.free, taper: !!t.taper, old: !!t.old, noCut: !!t.noCut || t.rate !== 19 && k !== 'partiti', det: 0 }
  })
  for (const { data: w } of mine.filter(isKind('work'))) { const x = workRate(w, year); if (x.on && WORKS[w.type]) rows.push({ line: +WORKS[w.type].line, spent: x.spent / w.parts, rate: w.rate, free: w.year <= 2024, taper: false, old: w.year <= 2021, noCut: true, det: 0 }) }
  const heavy = kids.n >= 3 || kids.disabled > 0 ? 1 : [0.5, 0.7, 0.85][kids.n]
  let room = R <= 75000 ? Infinity : (R <= 100000 ? 14000 : 8000) * heavy
  const over = room < sum(rows.filter(r => !r.free), r => r.spent)
  for (const r of [...rows].sort((a, b) => b.rate - a.rate)) {
    const ok = r.free ? r.spent : Math.min(r.spent, room); if (!r.free) room -= ok
    r.det = ok * r.rate / 100 * (r.taper && R > 120000 ? Math.max(0, (240000 - R) / 120000) : 1)
  }
  const line = (n: number) => sum(rows.filter(r => r.line === n), r => r.det)
  set(28, Math.max(0, line(28) - (R > 200000 ? Math.min(rule.cut200k, sum(rows.filter(r => r.line === 28 && !r.noCut), r => r.det)) : 0)))
  for (const n of [29, 30, 31, 38, 40]) set(n, line(n))
  set(34, dip ? extraDed(R, dipDays) : 0)
  const leases = mine.filter(isKind('lease')).map(x => x.data)
  const rentDed = eu(sum(leases, x => {
    const k = x.days / 365 * x.share / 100, low = R <= 15493.71, mid = R <= 30987.41
    if (x.type === 'giovani') return low ? Math.min(2000, Math.max(991.6, c(x.canone) * 0.2)) * k : 0
    const [a, b] = x.type === 'libero' ? [300, 150] : x.type === 'concordato' ? [495.8, 247.9] : [991.6, 495.8]
    return (low ? a : mid ? b : 0) * k
  }))
  const personal = l[21] + l[22] + l[24] + l[25] + l[27], lost = Math.max(0, rentDed - Math.max(0, l[16] - personal))
  l[37] = rentDed - lost; l[58] = lost
  l[48] = personal + l[28] + l[29] + l[30] + l[31] + l[34] + l[37] + l[38] + l[40]
  l[50] = Math.max(0, l[16] - l[48]); l[59] = sum(live, s => s.irpef); l[60] = l[50] - l[58] - l[59]
  l[61] = c(profile.credit); l[62] = c(profile.acc1) + c(profile.acc2)

  // Bonus in busta: quanto spetta sul reddito totale contro quanto è già arrivato
  const somma = eu(sommaEsente(R, dip, dipDays)), gotSomma = sum(live, s => s.somma)
  l[65] = somma; l[66] = Math.max(0, somma - gotSomma); l[67] = Math.max(0, gotSomma - somma)
  const oldDet = l[21] + l[22] + l[24] + l[25] + sum(rows.filter(r => r.old), r => r.det)
  const ti = !inc1 ? 0 : R <= 15000 ? irpef(year, inc1) > w1 - 75 * days / 365 ? eu(1200 * days / 365) : 0 : R <= 28000 ? Math.min(1200, Math.max(0, eu(oldDet - l[16]))) : 0
  const gotTi = sum(live, s => s.ti)
  l[68] = ti; l[69] = Math.max(0, ti - gotTi); l[70] = Math.max(0, gotTi - ti)

  // Addizionali: dovute solo se c'è IRPEF netta
  const due = l[50] - l[58] > 0
  l[71] = l[14]; set(72, due ? regionTax(profile.region, year, l[14], { ...local, gross: l[11] }) : 0); l[73] = sum(live, s => s.reg)
  set(75, due ? comTax(com, l[14]) : 0); l[76] = sum(live, s => s.com) + c(profile.comAccPaid); set(78, l[75] * 0.3); l[79] = sum(live, s => s.comNext)
  set(80, sum(homes, h => h.ced * h.rate / 100)); l[81] = l[80]; l[83] = c(profile.cedAcc)

  const list = [
    { key: 'irpef', label: 'IRPEF', value: l[60] - l[61] - l[62] }, { key: 'ti', label: 'Trattamento integrativo', value: l[70] - l[69] }, { key: 'somma', label: 'Bonus cuneo fiscale', value: l[67] - l[66] },
    { key: 'reg', label: 'Addizionale regionale', value: l[72] - l[73] }, { key: 'com', label: 'Addizionale comunale', value: l[75] - l[76] }, { key: 'ced', label: 'Cedolare secca', value: l[80] - l[83] }]
  const small = (v: number) => Math.abs(v) <= 12, irpefAll = list[0].value + list[1].value + list[2].value
  l[91] = small(irpefAll) ? 0 : irpefAll; l[92] = small(list[3].value) ? 0 : list[3].value; l[93] = small(list[4].value) ? 0 : list[4].value; l[99] = small(list[5].value) ? 0 : list[5].value
  const parts = list.map((p, i) => ({ ...p, skipped: i < 3 ? small(irpefAll) && irpefAll !== 0 : small(p.value) && p.value !== 0 }))
  const adv = (base: number): [number, number] => base <= 51.65 ? [0, 0] : base < 257.52 ? [0, base] : [eu(base * 0.4), base - eu(base * 0.4)]
  ;[l[94], l[95]] = adv(l[60]); [l[100], l[101]] = adv(l[80]); const mun = Math.max(0, l[78] - l[79]); l[97] = small(mun) ? 0 : mun
  const next = [{ label: `Prima rata acconto IRPEF ${year + 1}, a luglio`, value: l[94] }, { label: `Seconda o unica rata acconto IRPEF ${year + 1}, a novembre`, value: l[95] }, { label: `Acconto comunale ${year + 1}`, value: l[97] },
    { label: `Prima rata acconto cedolare ${year + 1}`, value: l[100] }, { label: `Seconda o unica rata acconto cedolare ${year + 1}`, value: l[101] }].filter(x => x.value > 0)
  const balance = l[91] + l[92] + l[93] + l[99]

  const why: string[] = [], warn: string[] = [], top = (n: number) => marginal(year, n)
  if (live.length > 1) {
    const biggest = [...live].sort((a, b) => b.income - a.income)[0]
    for (const s of live.filter(x => x !== biggest)) {
      const paid = s.income ? Math.round(s.irpef / s.income * 100) : 0, real = top(l[14])
      if (paid < real) why.push(`${s.job.name}: su ${euro(s.income)} ${s.irpef ? `sono stati trattenuti ${euro(s.irpef)} di IRPEF, circa il ${paid}%` : 'non è stata trattenuta IRPEF'}. Sommati agli altri redditi pagano il ${real}%.`)
    }
    const given = sum(live, s => s.job.noDed || s.job.type === 'assimilato' || s.job.type === 'occasionale' ? 0 : workDed(s.income, s.days, s.job.fixed)), right = Math.max(w1, w2)
    if (s1.length > 1 && given > right + 50) why.push(`Le detrazioni da lavoro spettano una volta sola: i datori di lavoro insieme ne hanno riconosciute circa ${euro(given)}, sul reddito totale spettano ${euro(right)}.`)
  }
  for (const s of live) if (s.from === 'slips' && s.job.type !== 'noipa' && !slips.some(x => x.jobId === s.id && x.parts?.adj)) {
    const e = employer(s.job, s.income, s.days, ctx), gap = e.irpef - s.irpef
    if (Math.abs(gap) > 50) warn.push(`${s.job.name}: l’IRPEF dei cedolini è ${euro(Math.abs(gap))} ${gap > 0 ? 'in meno' : 'in più'} di quella dovuta su questo stipendio. Controlla se nell’ultimo cedolino c’è un conguaglio da inserire.`)
  }
  if (l[70] > 0) why.push(`Va restituito il trattamento integrativo per ${euro(l[70])}: con un reddito di ${euro(R)} ${ti ? 'spetta solo in parte' : 'non spetta più'}.`)
  if (l[69] > 0) why.push(`Ti spettano ${euro(l[69])} di trattamento integrativo non ancora ricevuti.`)
  if (l[67] > 0) why.push(`Va restituito il bonus cuneo fiscale per ${euro(l[67])}: ${R > 20000 ? 'il reddito supera 20.000 €' : 'ricalcolato su tutti i redditi è più basso'}.`)
  if (l[66] > 0) why.push(`Ti spettano ${euro(l[66])} di bonus cuneo fiscale non ancora ricevuti.`)
  const oneri = l[28] + l[29] + l[30] + l[31] + l[37] + l[38] + l[40] + l[58]
  if (oneri > 0) why.push(`Spese, lavori e affitto ti fanno recuperare fino a ${euro(oneri)} di detrazioni.`)
  if (l[13] > 0) why.push(`Gli oneri deducibili abbassano il reddito tassato di ${euro(l[13])}: un risparmio di circa ${euro(irpef(year, l[14] + l[13]) - l[16])} di IRPEF.`)
  if (l[48] > l[16] && l[16] > 0 && oneri > 0) warn.push(`Le detrazioni superano l’imposta di ${euro(l[48] - l[16])}: quella parte si perde.`)
  if (over) warn.push('Con un reddito oltre 75.000 € le spese detraibili sono ammesse solo entro un tetto: ho dato la precedenza a quelle con la percentuale più alta.')
  if (!profile.region) warn.push('Manca la regione: l’addizionale regionale vale zero.')
  if (!com) warn.push('Manca il comune: l’addizionale comunale vale zero.')
  if (com === '?' || com === '-') warn.push('Per questo comune l’elenco ufficiale non dà un’aliquota unica: scrivila a mano nei tuoi dati.')
  for (const p of people) if (p.role === 'figlio' && !p.birth) warn.push(`${p.name || 'Figlio'}: manca la data di nascita, la detrazione vale zero.`)
  for (const s of sources) if (s.from === 'empty') warn.push(`${s.job.name}: non hai ancora inserito importi, quindi non è nel calcolo.`)
  return { year, sources, R, gross: l[11], days, l, parts, balance, next, nextTotal: sum(next, n => n.value), why, warn, ready: live.length > 0, forecast: sources.some(s => s.from === 'forecast') }
}

export const LINES: [number, string][] = [
  [3, 'Redditi dei fabbricati'], [4, 'Redditi di lavoro dipendente e assimilati'], [5, 'Altri redditi'], [6, 'Imponibile cedolare secca'], [11, 'Reddito complessivo'], [12, 'Deduzione abitazione principale'], [13, 'Oneri deducibili'], [14, 'Reddito imponibile'], [16, 'Imposta lorda'],
  [21, 'Detrazione coniuge a carico'], [22, 'Detrazione figli a carico'], [24, 'Detrazione altri familiari'], [25, 'Detrazione lavoro dipendente'], [27, 'Detrazione redditi assimilati e altri'], [28, 'Detrazione oneri e donazioni'], [29, 'Detrazione recupero edilizio e antisismico'], [30, 'Detrazione mobili'], [31, 'Detrazione risparmio energetico'], [34, 'Ulteriore detrazione (cuneo fiscale)'], [37, 'Detrazioni inquilini'], [38, 'Altre detrazioni'], [40, 'Pace contributiva e colonnine'], [48, 'Totale detrazioni'],
  [50, 'Imposta netta'], [58, 'Crediti per detrazioni incapienti'], [59, 'Ritenute'], [60, 'Differenza'], [61, 'Eccedenza della dichiarazione precedente'], [62, 'Acconti versati'], [66, 'Somma esente riconosciuta'], [67, 'Somma esente da restituire'], [69, 'Trattamento integrativo riconosciuto'], [70, 'Trattamento integrativo da restituire'],
  [72, 'Addizionale regionale dovuta'], [73, 'Addizionale regionale trattenuta'], [75, 'Addizionale comunale dovuta'], [76, 'Addizionale comunale trattenuta'], [78, 'Acconto comunale dell’anno dopo'], [79, 'Acconto comunale già certificato'], [80, 'Cedolare secca dovuta'], [83, 'Acconti cedolare versati'],
  [91, 'Saldo IRPEF'], [92, 'Saldo addizionale regionale'], [93, 'Saldo addizionale comunale'], [99, 'Saldo cedolare secca'], [94, 'Prima rata acconto IRPEF'], [95, 'Seconda o unica rata acconto IRPEF'], [97, 'Acconto addizionale comunale']]
