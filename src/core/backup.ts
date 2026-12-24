import { checkSnapshot } from './merge'
import type { Snapshot } from './types'

// AES-256-GCM con chiave derivata dalla password (PBKDF2-SHA256).
export const ITERATIONS = 600_000
const APP = 'bilancio-backup'
interface File { app: string; v: number; createdAt: string; iter: number; salt: string; iv: string; data: string }

const b64 = (u: Uint8Array) => {
  let s = ''
  for (let i = 0; i < u.length; i += 0x8000) s += String.fromCharCode(...u.subarray(i, i + 0x8000))
  return btoa(s)
}
const unb64 = (s: string) => Uint8Array.from(atob(s), c => c.charCodeAt(0))

async function key(password: string, salt: Uint8Array<ArrayBuffer>, iter: number) {
  const base = await crypto.subtle.importKey('raw', new TextEncoder().encode(password.normalize('NFC')), 'PBKDF2', false, ['deriveKey'])
  return crypto.subtle.deriveKey({ name: 'PBKDF2', hash: 'SHA-256', salt, iterations: iter }, base, { name: 'AES-GCM', length: 256 }, false, ['encrypt', 'decrypt'])
}

export async function encryptBackup(snap: Snapshot, password: string, iter = ITERATIONS): Promise<string> {
  const salt = crypto.getRandomValues(new Uint8Array(16)), iv = crypto.getRandomValues(new Uint8Array(12))
  const plain = new TextEncoder().encode(JSON.stringify(snap))
  const data = await crypto.subtle.encrypt({ name: 'AES-GCM', iv }, await key(password, salt, iter), plain)
  const f: File = { app: APP, v: 1, createdAt: new Date().toISOString(), iter, salt: b64(salt), iv: b64(iv), data: b64(new Uint8Array(data)) }
  return JSON.stringify(f)
}

export function readHeader(text: string): File {
  let f: File
  try { f = JSON.parse(text) } catch { throw new Error('Questo file non è un backup di Bilancio.') }
  if (f?.app !== APP) throw new Error('Questo file non è un backup di Bilancio.')
  if (f.v > 1) throw new Error('Backup creato con una versione più recente: aggiorna l’app su questo dispositivo e riprova.')
  if (!(f.iter > 0 && f.iter <= 10_000_000)) throw new Error('Il backup è incompleto o danneggiato.')
  return f
}

export async function decryptBackup(text: string, password: string): Promise<{ snap: Snapshot; createdAt: string }> {
  const f = readHeader(text)
  let plain: ArrayBuffer
  try {
    plain = await crypto.subtle.decrypt({ name: 'AES-GCM', iv: unb64(f.iv) }, await key(password, unb64(f.salt), f.iter), unb64(f.data))
  } catch { throw new Error('Password errata, oppure file danneggiato.') }
  return { snap: checkSnapshot(JSON.parse(new TextDecoder().decode(plain))), createdAt: f.createdAt }
}
