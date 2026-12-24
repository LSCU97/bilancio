import towns from '../src/core/tax/comuni.txt?raw'
import { describe, expect, it } from 'vitest'
import { compute, homeIncome, project, slipMath, unionDays, workRate } from '../src/core/tax/engine'
import { comTax, parseCom, provRegion, REGIONS, regionTax } from '../src/core/tax/local'
import { childDed, childMonths, extraDed, irpef, otherDed, sommaEsente, spouseDed, workDed } from '../src/core/tax/rules'
import type { CU, Job, Payloads, Slip, TaxItem, TaxKind } from '../src/core/tax/types'

let n = 0
const item = <K extends TaxKind>(kind: K, data: Payloads[K], year = 2026, id = kind + n++): TaxItem => ({ id, updatedAt: 1, year, kind, data })
const job = (o: Partial<Job> = {}, y = 2026): Job => ({ name: 'Scuola', type: 'noipa', fixed: false, from: `${y}-01-01`, to: `${y}-12-31`, m13: true, m14: false, ...o })
const cu = (income: number, irpef: number, o: Partial<CU> = {}): CU => ({ income: income * 100, irpef: irpef * 100, reg: 0, com: 0, comNext: 0, ti: 0, somma: 0, ...o })
const kids = { n: 0, weight: 0, disabled: 0, minors: 0 }, ctx = { gross: 0, kids, disabled: false }

describe('tabelle ufficiali', () => {
  it('scaglioni IRPEF 2025 e 2026', () => {
    expect([28000, 50000, 60000].map(x => irpef(2025, x))).toEqual([6440, 14140, 18440])
    expect([28000, 50000, 60000].map(x => Math.round(irpef(2026, x)))).toEqual([6440, 13700, 18000])
  })
  it('detrazione da lavoro: giorni, minimi, aumento di 65 euro e azzeramento', () => {
    expect(workDed(12000, 365, false)).toBe(1955); expect(workDed(12000, 60, false)).toBe(690); expect(workDed(12000, 60, true)).toBe(1380)
    expect(workDed(28000, 365, false)).toBeCloseTo(1975, 5); expect(workDed(20000, 365, false)).toBeCloseTo(1910 + 1190 * 0.6153, 5)
    expect(workDed(39000, 365, false)).toBeCloseTo(955, 5); expect(workDed(50001, 365, false)).toBe(0)
    expect(otherDed(400)).toBe(1265); expect(otherDed(30000)).toBeCloseTo(500 * 0.909, 5)
  })
  it('somma esente: esempi della circolare 4/E del 2025', () => {
    expect(sommaEsente(2000, 2000, 62)).toBeCloseTo(106, 5); expect(sommaEsente(3000, 3000, 92)).toBeCloseTo(159, 5)
    expect(sommaEsente(20001, 18000, 365)).toBe(0); expect(sommaEsente(18000, 18000, 365)).toBeCloseTo(864, 5)
  })
  it('ulteriore detrazione tra 20.000 e 40.000 euro', () => { expect([20000, 20001, 32000, 36000, 40000].map(x => extraDed(x, 365))).toEqual([0, 1000, 1000, 500, 0]) })
  it('coniuge e figli a carico', () => {
    expect([15000, 20000, 34000, 34800, 35150, 60000, 80001].map(spouseDed)).toEqual([690, 690, 710, 720, 700, 345, 0])
    expect(childDed(30000, 1)).toBeCloseTo(950 * 0.6842, 5); expect(childDed(30000, 2)).toBeCloseTo(950 * 0.7272, 5)
    expect(childMonths('2005-04-20', 2026)).toBe(9); expect(childMonths('1996-04-20', 2026)).toBe(3); expect(childMonths('1990-01-01', 2026)).toBe(0); expect(childMonths('1990-01-01', 2026, true)).toBe(12); expect(childMonths('2010-01-01', 2026)).toBe(0)
  })
})

describe('addizionali', () => {
  it('ci sono tutte le regioni e le province autonome', () => { expect(Object.keys(REGIONS)).toHaveLength(21) })
  it('scaglioni, soglie e regole particolari', () => {
    expect(regionTax('16', 2026, 30000, ctx)).toBeCloseTo(369); expect(regionTax('10', 2026, 30000, ctx)).toBeCloseTo(184.5 + 205.4 + 34.4)
    expect(regionTax('08', 2026, 28000, ctx)).toBeCloseTo(484.4); expect(regionTax('08', 2026, 32000, ctx)).toBeCloseTo(259.5 + 17000 * 0.0333); expect(regionTax('08', 2025, 32000, ctx)).toBeCloseTo(259.5 + 17000 * 0.0333 - 60)
    expect(regionTax('18', 2026, 30000, ctx)).toBe(0); expect(regionTax('07', 2026, 15000, ctx)).toBeCloseTo(105); expect(regionTax('20', 2026, 14000, { ...ctx, gross: 15000 })).toBe(0)
    expect(regionTax('05', 2026, 20000, { ...ctx, kids: { n: 2, weight: 1, disabled: 0, minors: 0 } })).toBeCloseTo(259.5 + 148 - 30)
  })
  it('comuni: elenco completo e leggibile, ogni provincia ha la sua regione', () => {
    const rows = towns.split('\n').map(l => l.split(';'))
    expect(rows.length).toBeGreaterThan(7890); expect(rows.filter(r => r.length !== 5 || !provRegion(r[2]))).toEqual([])
    const bad = rows.flatMap(r => [r[3], r[4]]).filter(x => !'=?-'.includes(x) && (parseCom(x).rates.some(v => !(v >= 0 && v <= 1.2)) || ![1, 3, 4].includes(parseCom(x).rates.length) || parseCom(x).exempt > 50000))
    expect(bad).toEqual([]); expect(rows.find(r => r[1] === 'Roma')).toEqual(['H501', 'Roma', 'RM', '0.9@14000', '='])
  })
  it('esenzione comunale: sopra la soglia si paga su tutto', () => { expect(comTax('0.8@12000', 12000)).toBe(0); expect(comTax('0.8@12000', 12001)).toBeCloseTo(96.008); expect(comTax('0.2/0.5/0.8', 60000)).toBeCloseTo(56 + 110 + 80); expect(comTax('?', 30000)).toBe(0) })
})

describe('conguaglio', () => {
  // Stipendio 25.000: lorda 5.750, lavoro 1910+1190*0,2307=2.184,53, ulteriore 1.000 → netta 2.565
  const one = item('job', job({ cu: cu(25000, 2565) }), 2026, 'a')
  it('un solo datore di lavoro: conguaglio zero', () => {
    const r = compute(2026, [one])
    expect([r.l[16], r.l[25], r.l[34], r.l[50], r.l[60], r.balance]).toEqual([5750, 2185, 1000, 2565, 0, 0]); expect(r.nextTotal).toBe(0)
  })
  it('un piccolo contratto universitario crea un debito, anche se ha già pagato il 23%', () => {
    const uni = (irpef: number) => item('job', job({ name: 'Università', type: 'cococo', fixed: true, from: '2026-03-01', to: '2026-03-31', cu: cu(400, irpef) }))
    const r = compute(2026, [one, uni(0)])
    // 25.400: lorda 5.842; lavoro 1910+1190*0,2=2.148+65; ulteriore 1.000 → 2.629
    expect(r.l[50]).toBe(2629); expect(r.balance).toBe(64); expect(r.days).toBe(365); expect(r.next.map(x => x.value)).toEqual([64]); expect(r.why.join()).toContain('Università')
    expect(compute(2026, [one, uni(92)]).balance).toBe(-28)
  })
  it('compenso occasionale: ritenuta del 20% e spese', () => {
    const r = compute(2026, [one, item('job', job({ name: 'Conferenza', type: 'occasionale', cu: { income: 40000, costs: 0, irpef: 8000 } }))])
    expect(r.l[5]).toBe(400); expect(r.l[27]).toBe(0); expect(r.l[50]).toBe(2629); expect(r.balance).toBe(-16)
  })
  it('sotto i 12 euro non si trattiene e non si rimborsa', () => { const r = compute(2026, [item('job', job({ cu: cu(25000, 2555) }))]); expect(r.parts[0]).toMatchObject({ value: 10, skipped: true }); expect(r.balance).toBe(0) })
  it('due lavori: trattamento integrativo e bonus cuneo da restituire', () => {
    const half = (name: string, from: string, to: string) => item('job', job({ name, type: 'privato', fixed: true, from, to, cu: cu(13000, 1500, { ti: 60000, somma: 62400 }) }))
    const r = compute(2026, [half('Uno', '2026-01-01', '2026-06-30'), half('Due', '2026-07-01', '2026-12-31')])
    expect(r.R).toBe(26000); expect(r.l[70]).toBe(1200); expect(r.l[67]).toBe(1248); expect(r.l[34]).toBe(1000); expect(r.why.some(w => w.includes('trattamento integrativo'))).toBe(true)
  })
  it('trattamento integrativo pieno sotto i 15.000 euro, in proporzione ai giorni', () => {
    const r = compute(2025, [item('job', job({ from: '2025-01-01', to: '2025-06-30', fixed: true, cu: cu(9000, 600) }, 2025), 2025)])
    expect(r.l[25]).toBe(1380); expect(r.l[68]).toBe(595); expect(r.l[69]).toBe(595)
  })
  it('detrazioni incapienti alte fanno spettare parte del trattamento integrativo tra 15.000 e 28.000', () => {
    const r = compute(2026, [item('job', job({ cu: cu(16000, 0) })), item('work', { type: 'ristr', year: 2021, amount: 5000000, rate: 50, parts: 10 })])
    expect(r.l[29]).toBe(2500); expect(r.l[16]).toBe(3680); expect(r.l[68]).toBe(Math.min(1200, r.l[25] + 2500 - 3680))
  })
  it('spese: franchigia, tetti per studente, reddito massimo', () => {
    const e = (code: string, amount: number) => item('expense', { code, amount: amount * 100 })
    expect(compute(2026, [one, e('sanitarie', 600), e('sanitarie', 529)]).l[28]).toBe(190)
    expect(compute(2026, [one, e('scuola', 1500), e('scuola', 300)]).l[28]).toBe(247); expect(compute(2026, [one, e('mutuo', 5000)]).l[28]).toBe(760)
    expect(compute(2026, [item('job', job({ cu: cu(41000, 0) })), e('badante', 2100)]).l[28]).toBe(0)
  })
  it('oneri deducibili: tetto della previdenza al netto di quanto già dedotto in busta', () => {
    const d = (y: number) => compute(y, [item('job', job({ cu: cu(40000, 0) }, y), y), item('deduction', { code: 'pensione', amount: 600000, used: 100000 }, y)]).l[13]
    expect([d(2025), d(2026)]).toEqual([4165, 4300])
  })
  it('inquilini: la parte che non trova capienza diventa un credito', () => {
    const r = compute(2026, [item('job', job({ cu: cu(8000, 0) })), item('lease', { type: 'libero', days: 365, share: 100, canone: 0 })])
    expect(r.l[37]).toBe(0); expect(r.l[58]).toBe(300); expect(r.l[91]).toBeLessThan(-299)
  })
  it('acconti: soglie di 51,65 e 257,52 euro', () => {
    const a = (paid: number) => { const l = compute(2026, [item('job', job({ cu: cu(25000, paid) }))]).l; return [l[94], l[95]] }
    expect([a(2514), a(2513), a(2308), a(2307), a(1565)]).toEqual([[0, 0], [0, 52], [0, 257], [103, 155], [400, 600]])
  })
  it('addizionali: dovute sul totale, ogni datore le ha calcolate solo sulla sua parte', () => {
    const p = item('profile', { region: '10', comRates: '0.8@23000' })
    const r = compute(2026, [p, item('job', job({ cu: cu(20000, 1500, { reg: 26350, com: 0 }) })), item('job', job({ type: 'privato', cu: cu(6000, 0) }))])
    expect(r.l[72]).toBe(358); expect(r.l[75]).toBe(208); expect(r.l[92]).toBe(94); expect(r.l[78]).toBe(62)
  })
  it('redditi alti: riordino oltre 75.000 e riduzione oltre 120.000', () => {
    const e = (code: string, amount: number) => item('expense', { code, amount: amount * 100 })
    const w = item('work', { type: 'ristr', year: 2026, amount: 9600000, rate: 50, parts: 10 })
    expect(compute(2026, [item('job', job({ cu: cu(80000, 0) })), w, e('sanitarie', 1129)]).l).toMatchObject({ 28: 190, 29: 3500 })
    expect(compute(2026, [item('job', job({ cu: cu(180000, 0) })), e('vita', 530)]).l[28]).toBe(50); expect(compute(2026, [item('job', job({ cu: cu(210000, 0) })), e('scuola', 1000)]).l[28]).toBe(0)
  })
})

describe('casa', () => {
  const h = { rendita: 50000, share: 100, days: 365, imu: true }
  it('immobili', () => {
    expect(homeIncome({ ...h, use: 'main', imu: false }).main).toBe(525); expect(homeIncome({ ...h, use: 'vacant' }).tax).toBe(0); expect(homeIncome({ ...h, use: 'vacant', sameTown: true }).tax).toBeCloseTo(350); expect(homeIncome({ ...h, use: 'family', sameTown: true }).tax).toBeCloseTo(262.5)
    expect(homeIncome({ ...h, use: 'rent', rent: 600000, tax: 'irpef' }).tax).toBeCloseTo(5700); expect(homeIncome({ ...h, use: 'rent', rent: 600000, tax: 'irpefconc' }).tax).toBeCloseTo(3990); expect(homeIncome({ ...h, use: 'rent', rent: 600000, tax: 'ced10', share: 50 })).toMatchObject({ ced: 3000, rate: 10, tax: 0 })
  })
  it('la prima casa entra nel reddito complessivo ma non si paga; la cedolare conta per le detrazioni', () => {
    const j = item('job', job({ cu: cu(25000, 2565) })), a = compute(2026, [j, item('home', { ...h, use: 'main', imu: false })])
    expect([a.l[11], a.l[12], a.l[14], a.balance]).toEqual([25525, 525, 25000, 0])
    const b = compute(2026, [j, item('home', { ...h, use: 'rent', rent: 600000, tax: 'ced21' })]); expect([b.R, b.l[14], b.l[80]]).toEqual([31000, 25000, 1260]); expect(b.l[25]).toBeLessThan(2185)
  })
  it('lavori: la rata giusta, i limiti e la fine', () => {
    const w = { type: 'ristr', year: 2024, amount: 12000000, rate: 50, parts: 10 }
    expect(workRate(w, 2026)).toMatchObject({ n: 3, on: true, det: 4800 }); expect(workRate(w, 2034).on).toBe(false); expect(workRate({ ...w, type: 'mobili', year: 2025 }, 2026).det).toBe(250)
  })
})

describe('previsione dai cedolini', () => {
  const s = (month: number, income: number, o: Partial<Slip> = {}): Slip => ({ jobId: 'a', month, income: income * 100, irpef: 20000, ...o })
  it('completa i mesi mancanti e la tredicesima con la media', () => { expect(project(job(), [s(1, 1800), s(2, 2000)], 2026)).toMatchObject({ income: 1900 * 13 * 100, seen: 2, missing: [3, 4, 5, 6, 7, 8, 9, 10, 11, 12, 13] }) })
  it('i progressivi sostituiscono i mesi precedenti', () => {
    const p = project(job(), [s(1, 1800), s(2, 2000), s(6, 12000, { ytd: true, irpef: 150000 }), s(7, 2000)], 2026)
    expect(p.missing).toEqual([8, 9, 10, 11, 12, 13]); expect(p.irpef).toBe(170000); expect(p.income).toBe(2600000)
    expect(project(job(), [s(12, 26000, { ytd: true })], 2026)).toMatchObject({ income: 2600000, missing: [] })
  })
  it('rapporto di pochi mesi: tredicesima in proporzione', () => { expect(project(job({ from: '2026-09-01' }), [s(9, 1800)], 2026).income).toBe(Math.round(180000 * (4 + 4 / 12))) })
  it('anno in corso, un solo lavoro: il datore fa il conguaglio e il saldo è zero', () => {
    const r = compute(2026, [item('profile', { region: '15', comRates: '0.5' }), item('job', job(), 2026, 'a'), item('slip', s(10, 21000, { ytd: true, irpef: 180000 }))])
    expect(r.forecast).toBe(true); expect(r.l[4]).toBe(27300); expect(r.balance).toBe(0)
  })
  it('un solo datore che fa bene il conguaglio dà sempre zero (a meno degli arrotondamenti), in ogni regione e per ogni reddito', () => {
    const wrong: string[] = []
    for (const year of [2025, 2026]) for (const region of Object.keys(REGIONS)) for (let income = 3000; income <= 90000; income += 1500) {
      const r = compute(year, [item('profile', { region, comRates: '0.5/0.7/0.8@12000' }, year), item('job', job({ m13: false }, year), year, 'a'), item('slip', s(11, income / 12 * 11, { ytd: true }), year)])
      if (r.balance !== 0 || r.parts.some(p => Math.abs(p.value) > 2)) wrong.push(`${year} ${region} ${income}: ${JSON.stringify(r.parts.filter(p => p.value))}`)
    }
    expect(wrong).toEqual([])
  })
  it('cedolino: ricava imponibile, IRPEF e netto dalle voci', () => {
    const p = { base: 212400, extra: 14500, social: 20761, grossTax: 47412, ded: 18260, dedCut: 8330, reg: 4270, com: 1990, comAcc: 880 }
    expect(slipMath(p, {})).toEqual({ gross: 226900, social: 20761, autoIncome: 206139, autoIrpef: 20822, income: 206139, irpef: 20822, net: 178177 })
    expect(slipMath({ ...p, adj: 5000, fund: 1000 }, { income: 205000, irpef: 20000, ti: 100 })).toMatchObject({ income: 205000, irpef: 20000, net: 178177 + 822 - 5000 - 1000 + 100 })
    expect(slipMath({ grossTax: 10000, ded: 15000 }, {})).toMatchObject({ autoIrpef: 0, income: undefined, net: undefined })
  })
  it('cedolino NoiPA: l’esempio della guida ufficiale torna al centesimo', () => {
    const r = slipMath({ base: 213157, prize: 32750, extra: 33800, social: 30513, other: 1504, conf: 8164 }, { irpef: 53568 })
    expect(r).toMatchObject({ gross: 279707, income: 249194, net: 185958 })
  })
  it('busta paga privata: contributi, voci esenti e detrazioni separate', () => {
    const r = slipMath({ base: 190000, extra: 12000, prize: 8000, exempt: 6000, soc1: 19299, soc2: 560, fund: 2100, grossTax: 43247, ded: 16000, dedFam: 5000, dedCut: 8300, reg: 3000, com: 900, comAcc: 400, other: 1500 }, { ti: 0 })
    expect(r).toMatchObject({ gross: 216000, social: 21959, autoIncome: 188041, autoIrpef: 13947, net: 216000 - 21959 - 13947 - 5800 })
  })
  it('i progressivi scritti sul cedolino valgono al posto dei mesi prima', () => {
    const p = project(job(), [s(1, 1800, { ti: 5000 }), s(6, 2000, { ti: 5000, ac: { income: 1200000, irpef: 150000 } }), s(7, 2000)], 2026)
    expect(p.missing).toEqual([8, 9, 10, 11, 12, 13]); expect([p.irpef, p.income, p.ti]).toEqual([170000, 2600000, 10000])
  })
  it('conguaglio in busta: NoiPA lo fa a febbraio, fuori dal 730; gli altri nell’ultimo cedolino', () => {
    const all = (o: Partial<Slip> = {}) => Array.from({ length: 13 }, (_, i) => item('slip', s(i + 1, 2000, { irpef: 20000, ...(i === 11 ? o : {}) }), 2026, 's' + i))
    const run = (type: Job['type'], o?: Partial<Slip>) => compute(2026, [item('job', job({ type }), 2026, 'a'), ...all(o)]), due = 26000 * 0.23 - (1910 + 1190 * 2000 / 13000) - 65 - 1000
    const n = run('noipa'); expect(n.balance).toBe(0); expect(n.sources[0].later).toBeCloseTo(due - 2600, -1); expect(n.sources[0].paid).toEqual({ income: 26000, irpef: 2600 })
    const gap = Math.round(due - 2600), a = run('privato'); expect(a.warn.some(w => w.includes('conguaglio'))).toBe(true); expect(Math.abs(a.parts[0].value - gap)).toBeLessThan(3)
    const b = run('privato', { irpef: 20000 + gap * 100, parts: { adj: gap * 100 } }); expect(b.balance).toBe(0); expect(b.warn.some(w => w.includes('conguaglio'))).toBe(false)
  })
  it('giorni contemporanei contati una volta', () => {
    expect(unionDays([job({ from: '2026-01-01', to: '2026-06-30' }), job({ from: '2026-06-01', to: '2026-08-31' })], 2026)).toBe(243); expect(unionDays([job({ from: '2025-09-01', to: '2027-08-31' })], 2026)).toBe(365)
  })
})
