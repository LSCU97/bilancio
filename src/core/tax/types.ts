import type { Rec } from '../types'

/** Importi in centesimi, come nel resto dell'app; il calcolo li arrotonda all'euro come il modello 730. */
export type JobType = 'noipa' | 'pubblico' | 'privato' | 'cococo' | 'assimilato' | 'occasionale'
export type HomeUse = 'main' | 'pert' | 'vacant' | 'family' | 'other' | 'rent' | 'land'
export type RentTax = 'irpef' | 'irpefconc' | 'ced21' | 'ced10' | 'ced26'

export interface TaxProfile { region?: string; comune?: string; /** Aliquote scritte a mano, stesso formato dell'elenco. */ comRates?: string; disabled?: boolean
  /** Dalla dichiarazione precedente: eccedenza a credito, acconti trattenuti o versati. */
  credit?: number; acc1?: number; acc2?: number; cedAcc?: number; comAccPaid?: number }
/** Certificazione Unica, oppure ricevuta della prestazione occasionale. */
export interface CU { income: number; costs?: number; days?: number; irpef?: number; reg?: number; com?: number; comNext?: number; ti?: number; somma?: number }
/** fixed = contratto a tempo determinato; m13 e m14 = mensilità aggiuntive; noDed = il datore non applica le detrazioni. */
export interface Job { name: string; type: JobType; fixed: boolean; from: string; to: string; m13: boolean; m14: boolean; family?: boolean; noDed?: boolean; cu?: CU }
/** Mese 1-12, 13 = tredicesima, 14 = quattordicesima. Con ytd gli importi sono i progressivi dell'anno. */
export interface Slip { jobId: string; month: number; ytd?: boolean; income: number; irpef: number; ti?: number; somma?: number; parts?: SlipParts
  /** Progressivi da inizio anno letti sullo stesso cedolino: valgono al posto dei mesi precedenti. */ ac?: { income: number; irpef: number } }
/** Le altre voci del cedolino, come le scrive l'utente: ogni tipo di cedolino ne usa una parte. Importi in centesimi.
 *  exempt = competenze esenti; soc1-3 = singoli contributi, social = il loro totale se è quello che si copia.
 *  conf = conguagli e addizionali in un solo totale (NoiPA); adj = conguaglio IRPEF dell'anno (positivo se a debito), già compreso in irpef.
 *  autoIncome e autoIrpef: valori ricavati dalle altre voci e non scritti a mano. */
export interface SlipParts { base?: number; extra?: number; prize?: number; exempt?: number; social?: number; soc1?: number; soc2?: number; soc3?: number; fund?: number; grossTax?: number; ded?: number; dedFam?: number; dedCut?: number
  adj?: number; conf?: number; reg?: number; com?: number; comAcc?: number; other?: number; net?: number; autoIncome?: boolean; autoIrpef?: boolean }
export interface Person { name: string; role: 'coniuge' | 'figlio' | 'altro'; birth?: string; share: number; months: number; disabled?: boolean; alone?: boolean }
export interface Expense { code: string; amount: number; note?: string }
export interface Deduction { code: string; amount: number; /** Già dedotti dal datore (solo previdenza complementare). */ used?: number; note?: string }
export interface Home { use: HomeUse; name?: string; rendita: number; share: number; days: number; imu: boolean; sameTown?: boolean; rent?: number; tax?: RentTax; cut?: number; /** Terreni: reddito agrario; in rendita il dominicale. */ agrario?: number }
export interface Work { type: string; year: number; amount: number; rate: number; parts: number; note?: string }
export interface Lease { type: 'libero' | 'concordato' | 'giovani' | 'trasferito'; days: number; share: number; canone: number }

export interface Payloads { profile: TaxProfile; job: Job; slip: Slip; person: Person; expense: Expense; deduction: Deduction; home: Home; work: Work; lease: Lease
  /** Valori del 730-3 vero, per rigo, in euro interi. */ check: { values: Record<string, number> } }
export type TaxKind = keyof Payloads
export interface TaxItem extends Rec { year: number; kind: TaxKind; data: Payloads[TaxKind] }
export interface TaxOf<K extends TaxKind> extends TaxItem { kind: K; data: Payloads[K] }
export const isKind = <K extends TaxKind>(k: K) => (x: TaxItem): x is TaxOf<K> => x.kind === k
export const DIP: JobType[] = ['noipa', 'pubblico', 'privato']
