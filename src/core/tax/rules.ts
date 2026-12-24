/** Regole per anno d'imposta. Fonti: istruzioni 730/2026 (redditi 2025), bozza istruzioni 730/2027 (redditi 2026),
 *  circolare Agenzia delle Entrate 4/E del 16 maggio 2025. Importi in euro. */
export interface Rules { brackets: [number, number][]; pension: number; draft: boolean; cut200k: number }
export const RULES: Record<number, Rules> = {
  2025: { brackets: [[28000, 23], [50000, 35], [Infinity, 43]], pension: 5164.57, draft: false, cut200k: 0 },
  2026: { brackets: [[28000, 23], [50000, 33], [Infinity, 43]], pension: 5300, draft: true, cut200k: 440 },
}
export const YEARS = Object.keys(RULES).map(Number)
/** Arrotondamento all'euro, per eccesso da 50 centesimi. */
export const eu = (x: number) => Math.sign(x) * Math.floor(Math.abs(x) + 0.5 + 1e-9)
/** Rapporti delle detrazioni: prime quattro cifre decimali. */
const r4 = (x: number) => Math.floor(x * 1e4 + 1e-7) / 1e4
export const bracketTax = (x: number, b: [number, number][]) => { let t = 0, low = 0; for (const [up, r] of b) { if (x > low) t += (Math.min(x, up) - low) * r / 100; low = up } return t }
export const irpef = (year: number, x: number) => bracketTax(x, RULES[year].brackets)
export const marginal = (year: number, x: number) => RULES[year].brackets.find(([up]) => x <= up)![1]

/** Detrazione per lavoro dipendente e assimilati della sezione I del quadro C. fixed = tempo determinato. */
export function workDed(R: number, days: number, fixed: boolean) {
  if (days <= 0 || R > 50000) return 0
  const d = Math.min(days, 365) / 365
  const full = R <= 15000 ? 1955 : R <= 28000 ? 1910 + 1190 * r4((28000 - R) / 13000) : 1910 * r4((50000 - R) / 22000)
  const v = R <= 15000 ? Math.max(full * d, fixed ? 1380 : 690) : full * d
  return v + (R > 25000 && R <= 35000 ? 65 : 0)
}
/** Detrazione per assimilati della sezione II e compensi occasionali: non dipende dai giorni. */
export const otherDed = (R: number) => R > 50000 ? 0 : (R <= 5500 ? 1265 : R <= 28000 ? 500 + 765 * r4((28000 - R) / 22500) : 500 * r4((50000 - R) / 22000)) + (R > 11000 && R <= 17000 ? 50 : 0)
export const extraDed = (R: number, days: number) => (R <= 20000 || R > 40000 ? 0 : R <= 32000 ? 1000 : 1000 * r4((40000 - R) / 8000)) * Math.min(days, 365) / 365
/** Somma che non concorre al reddito (L. 207/2024, comma 4): solo lavoro dipendente, reddito fino a 20.000 euro. */
export function sommaEsente(R: number, dip: number, days: number) {
  if (R > 20000 || dip <= 0 || days <= 0) return 0
  const year = dip / Math.min(days, 365) * 365
  return dip * (year <= 8500 ? 7.1 : year <= 15000 ? 5.3 : 4.8) / 100
}
export function spouseDed(R: number) {
  if (R <= 15000) { const q = r4(R / 15000); return q >= 1 ? 690 : 800 - 110 * q }
  if (R > 80000) return 0
  if (R > 40000) return 690 * r4((80000 - R) / 40000)
  return R <= 29000 ? 690 : R <= 29200 ? 700 : R <= 34700 ? 710 : R <= 35000 ? 720 : R <= 35100 ? 710 : R <= 35200 ? 700 : 690
}
export const childDed = (R: number, n: number) => { const top = 95000 + 15000 * (n - 1); return R >= top ? 0 : 950 * r4((top - R) / top) }
export const parentDed = (R: number) => R >= 80000 ? 0 : 750 * r4((80000 - R) / 80000)
/** Mesi dell'anno in cui il figlio ha diritto alla detrazione: dal mese dei 21 anni a quello prima dei 30 (senza limite con disabilità). */
export function childMonths(birth: string | undefined, year: number, disabled?: boolean) {
  if (!birth) return 0
  const [y, m] = birth.split('-').map(Number)
  let n = 0
  for (let i = 1; i <= 12; i++) { const age = (year - y) * 12 + i - m; if (age >= 252 && (disabled || age < 360)) n++ }
  return n
}

/** Spese con detrazione d'imposta. cap = spesa massima; each = il limite vale per ogni voce; fr = franchigia; taper = si riduce oltre 120.000 euro;
 *  free = fuori dal riordino oltre 75.000 euro; max = reddito massimo; fixed = importo di detrazione già calcolato. */
export interface ExpType { label: string; group: string; rate: number; hint: string; cap?: number; each?: boolean; fr?: number; taper?: boolean; free?: boolean; max?: number; old?: boolean; fixed?: boolean; noCut?: boolean }
export const EXPENSES: Record<string, ExpType> = {
  sanitarie: { label: 'Spese mediche', group: 'Salute', rate: 19, fr: 129, free: true, noCut: true, hint: 'Visite, esami, farmaci con scontrino parlante, dentista, occhiali. Rigo E1: conta la parte oltre 129,11 €.' },
  disabili: { label: 'Spese sanitarie per disabilità', group: 'Salute', rate: 19, free: true, noCut: true, hint: 'Accompagnamento, ausili, mezzi per la mobilità. Rigo E3: detrazione su tutta la spesa.' },
  veicolo: { label: 'Veicolo per persona con disabilità', group: 'Salute', rate: 19, cap: 18076, free: true, noCut: true, hint: 'Rigo E4, spesa massima 18.075,99 €.' },
  veterinarie: { label: 'Spese veterinarie', group: 'Salute', rate: 19, cap: 550, fr: 129, taper: true, hint: 'Codice 29: massimo 550 €, conta la parte oltre 129,11 €.' },
  scuola: { label: 'Scuola, dall’infanzia alle superiori', group: 'Figli e istruzione', rate: 19, cap: 1000, each: true, taper: true, hint: 'Codice 12: mensa, gite, contributi. Massimo 1.000 € per studente: una voce per ogni figlio.' },
  universita: { label: 'Università', group: 'Figli e istruzione', rate: 19, taper: true, hint: 'Codice 13: statale per intero; per le private vale il limite fissato ogni anno dal Ministero, scrivi l’importo entro quel limite.' },
  affittostud: { label: 'Affitto studente fuori sede', group: 'Figli e istruzione', rate: 19, cap: 2633, taper: true, hint: 'Codice 18: massimo 2.633 €, università ad almeno 100 km e in un’altra provincia.' },
  sport: { label: 'Sport dei figli (5-18 anni)', group: 'Figli e istruzione', rate: 19, cap: 210, each: true, taper: true, hint: 'Codice 16: massimo 210 € per ragazzo, una voce per ognuno.' },
  nido: { label: 'Asilo nido', group: 'Figli e istruzione', rate: 19, cap: 632, each: true, taper: true, hint: 'Codice 33: massimo 632 € per figlio. Non si somma al bonus nido INPS.' },
  musica: { label: 'Corsi di musica (5-18 anni)', group: 'Figli e istruzione', rate: 19, cap: 1000, each: true, taper: true, max: 36000, hint: 'Codice 45: massimo 1.000 € per ragazzo, solo con reddito fino a 36.000 €.' },
  dsa: { label: 'Strumenti per DSA', group: 'Figli e istruzione', rate: 19, taper: true, hint: 'Codice 44: ausili e sussidi con certificazione.' },
  riscatto: { label: 'Riscatto laurea di familiari a carico', group: 'Figli e istruzione', rate: 19, taper: true, hint: 'Codice 32. Il tuo riscatto invece va tra gli oneri deducibili.' },
  mutuo: { label: 'Interessi del mutuo prima casa', group: 'Casa', rate: 19, cap: 4000, free: true, noCut: true, hint: 'Rigo E7, mutuo stipulato fino al 2024: massimo 4.000 € in tutto fra i cointestatari, scrivi la tua quota.' },
  mutuoold: { label: 'Interessi del mutuo prima casa, stipulato entro il 2021', group: 'Casa', rate: 19, cap: 4000, free: true, old: true, noCut: true, hint: 'Rigo E7, codice 7: massimo 4.000 €. La data conta per il trattamento integrativo.' },
  mutuo25: { label: 'Interessi del mutuo prima casa, stipulato dal 2025', group: 'Casa', rate: 19, cap: 4000, hint: 'Rigo E7, codice 57: massimo 4.000 €.' },
  mutuocostr: { label: 'Interessi del mutuo per costruire la prima casa', group: 'Casa', rate: 19, cap: 2582, free: true, noCut: true, hint: 'Massimo 2.582,28 €.' },
  agenzia: { label: 'Agenzia immobiliare, prima casa', group: 'Casa', rate: 19, cap: 1000, taper: true, hint: 'Codice 17: massimo 1.000 €, una sola volta.' },
  calamita: { label: 'Assicurazione casa contro calamità', group: 'Casa', rate: 19, taper: true, hint: 'Codici 43 e 54: polizze contro eventi calamitosi su abitazioni.' },
  vita: { label: 'Assicurazione vita o infortuni', group: 'Altro', rate: 19, cap: 530, taper: true, hint: 'Codice 36: rischio morte o invalidità, massimo 530 €.' },
  nonauto: { label: 'Assicurazione per non autosufficienza', group: 'Altro', rate: 19, cap: 1291, taper: true, hint: 'Codice 39: massimo 1.291,14 €.' },
  trasporto: { label: 'Abbonamento ai mezzi pubblici', group: 'Altro', rate: 19, cap: 250, taper: true, hint: 'Codice 40: massimo 250 € in tutto, anche per i familiari a carico.' },
  badante: { label: 'Badante per persona non autosufficiente', group: 'Altro', rate: 19, cap: 2100, taper: true, max: 40000, hint: 'Codice 15: massimo 2.100 €, solo con reddito fino a 40.000 €. I contributi vanno tra gli oneri deducibili.' },
  funebri: { label: 'Spese funebri', group: 'Altro', rate: 19, cap: 1550, each: true, taper: true, hint: 'Codice 14: massimo 1.550 € per ogni decesso.' },
  ets: { label: 'Donazioni a enti del Terzo settore', group: 'Donazioni', rate: 30, cap: 30000, hint: 'Codice 71: detrazione del 30%.' },
  odv: { label: 'Donazioni a organizzazioni di volontariato', group: 'Donazioni', rate: 35, cap: 30000, hint: 'Codice 76: detrazione del 35%.' },
  onlus: { label: 'Donazioni a ONLUS o per calamità', group: 'Donazioni', rate: 26, cap: 30000, taper: true, hint: 'Codice 61: detrazione del 26%.' },
  partiti: { label: 'Donazioni a partiti politici', group: 'Donazioni', rate: 26, cap: 30000, hint: 'Codice 62: da 30 a 30.000 €, detrazione del 26%.' },
  scuole: { label: 'Donazioni a scuole', group: 'Donazioni', rate: 19, taper: true, hint: 'Codice 31.' },
  asd: { label: 'Donazioni a società sportive dilettantistiche', group: 'Donazioni', rate: 19, cap: 1500, taper: true, hint: 'Codice 21: massimo 1.500 €.' },
  altra19: { label: 'Altra spesa al 19%', group: 'Altro', rate: 19, taper: true, hint: 'Per i codici che non trovi: scrivi la spesa entro il suo limite.' },
  altradet: { label: 'Altra detrazione, importo già calcolato', group: 'Altro', rate: 100, fixed: true, free: true, noCut: true, hint: 'Per esempio la detrazione per il comparto sicurezza e difesa: scrivi la detrazione, non la spesa.' },
}
export const DEDUCTIONS: Record<string, { label: string; hint: string; cap?: number; each?: boolean }> = {
  contributi: { label: 'Contributi previdenziali e riscatto laurea', hint: 'Rigo E21: contributi obbligatori o volontari versati da te, INPS, riscatto e ricongiunzione. Non quelli già trattenuti in busta.' },
  pensione: { label: 'Fondo pensione', hint: 'Righi da E27 a E30: solo i versamenti fatti da te. Quelli trattenuti in busta sono già dedotti (CU, punto 412).' },
  colf: { label: 'Contributi per colf e badanti', cap: 1549, hint: 'Rigo E23: quota a tuo carico, massimo 1.549,37 €.' },
  assegno: { label: 'Assegno all’ex coniuge', hint: 'Rigo E22: solo il mantenimento del coniuge, non quello dei figli.' },
  disabili: { label: 'Spese mediche e assistenza per disabilità', hint: 'Rigo E25: spese mediche generiche e assistenza specifica.' },
  sanint: { label: 'Fondi sanitari integrativi', cap: 3615, hint: 'Rigo E26, codice 6: massimo 3.615,20 €, compresi quelli già dedotti in busta.' },
  religiose: { label: 'Donazioni a istituzioni religiose', cap: 1033, each: true, hint: 'Rigo E24: massimo 1.032,91 € per ogni istituzione.' },
  altra: { label: 'Altra deduzione', hint: 'Scrivi l’importo deducibile entro il suo limite: donazioni in deduzione, somme restituite, acquisto di casa da affittare.' },
}

/** Lavori in casa: aliquote e rate proposte, sempre modificabili. */
export interface WorkType { label: string; line: '29' | '30' | '31' | '40'; from: number; to: number; cap?: number; hint?: string; rate: (y: number, main: boolean) => number; parts: (y: number) => number }
const std = (old: number) => (y: number, main: boolean) => y <= 2024 ? old : main ? 50 : 36
export const WORKS: Record<string, WorkType> = {
  ristr: { label: 'Ristrutturazione', line: '29', from: 2016, to: 2026, cap: 96000, rate: std(50), parts: () => 10, hint: 'Limite di 96.000 € per abitazione: scrivi la tua quota.' },
  mobili: { label: 'Mobili ed elettrodomestici', line: '30', from: 2016, to: 2026, rate: () => 50, parts: () => 10, hint: 'Solo insieme a una ristrutturazione.' },
  eco: { label: 'Risparmio energetico (ecobonus)', line: '31', from: 2016, to: 2026, rate: std(65), parts: () => 10, hint: 'Per infissi, schermature e alcune caldaie fino al 2024 l’aliquota è 50%.' },
  sisma: { label: 'Misure antisismiche', line: '29', from: 2017, to: 2026, cap: 96000, rate: std(50), parts: y => y <= 2023 ? 5 : 10, hint: 'Fino al 2024 l’aliquota va dal 50% all’85% secondo il miglioramento.' },
  super: { label: 'Superbonus', line: '31', from: 2020, to: 2025, rate: y => y <= 2022 ? 110 : y === 2023 ? 90 : y === 2024 ? 70 : 65, parts: y => y <= 2021 ? 5 : y <= 2023 ? 4 : 10, hint: 'Se è antisismico finisce nel rigo 29 invece che nel 31: il totale non cambia.' },
  facciate: { label: 'Bonus facciate', line: '29', from: 2020, to: 2022, rate: y => y <= 2021 ? 90 : 60, parts: () => 10 },
  barriere: { label: 'Barriere architettoniche', line: '29', from: 2022, to: 2025, rate: () => 75, parts: y => y <= 2023 ? 5 : 10 },
  verde: { label: 'Bonus verde', line: '29', from: 2018, to: 2024, cap: 5000, rate: () => 36, parts: () => 10 },
  colonnine: { label: 'Colonnine di ricarica', line: '40', from: 2019, to: 2021, cap: 3000, rate: () => 50, parts: () => 10 },
  pace: { label: 'Riscatto di periodi non coperti (pace contributiva)', line: '40', from: 2019, to: 2023, rate: () => 50, parts: () => 5 },
}
export const mobiliCap = (y: number) => y <= 2020 ? 10000 : y === 2021 ? 16000 : y === 2022 ? 10000 : y === 2023 ? 8000 : 5000
