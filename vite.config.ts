import react from '@vitejs/plugin-react'
import { createHash } from 'node:crypto'
import { readdirSync, readFileSync } from 'node:fs'
import { defineConfig, type Plugin } from 'vite'
import { viteSingleFile } from 'vite-plugin-singlefile'

/** Service worker minimo: mette in cache tutti i file dell'app, che così funziona senza connessione. */
const CSP = "default-src 'self'; script-src 'self'; style-src 'self' 'unsafe-inline'; img-src 'self' data: blob:; font-src 'self' data:; connect-src 'self'; object-src 'none'; base-uri 'none'; form-action 'none'"
const offline = (): Plugin => ({
  name: 'offline', apply: 'build', enforce: 'post',
  // La pagina non può contattare altri siti: i dati non possono uscire dal dispositivo.
  transformIndexHtml: () => [{ tag: 'meta', attrs: { 'http-equiv': 'Content-Security-Policy', content: CSP }, injectTo: 'head-prepend' }],
  generateBundle(_, bundle) {
    const pub = readdirSync('public'), h = createHash('sha256')
    for (const [n, f] of Object.entries(bundle).sort(([a], [b]) => a < b ? -1 : 1)) h.update(n).update(f.type === 'chunk' ? f.code : f.source)
    for (const n of pub) h.update(readFileSync('public/' + n))
    const files = ['./', ...Object.keys(bundle).filter(n => n !== 'index.html'), ...pub]
    this.emitFile({ type: 'asset', fileName: 'sw.js', source: `const CACHE='bilancio-${h.digest('hex').slice(0, 12)}',FILES=${JSON.stringify(files)};
addEventListener('install',e=>e.waitUntil(caches.open(CACHE).then(c=>c.addAll(FILES.map(f=>new Request(f,{cache:'reload'}))))));
addEventListener('activate',e=>e.waitUntil(caches.keys().then(k=>Promise.all(k.filter(n=>n.startsWith('bilancio-')&&n!==CACHE).map(n=>caches.delete(n)))).then(()=>clients.claim())));
addEventListener('message',e=>{if(e.data==='update')skipWaiting()});
addEventListener('fetch',e=>{const u=new URL(e.request.url);if(e.request.method!=='GET'||u.origin!==location.origin)return;
e.respondWith(caches.open(CACHE).then(c=>c.match(e.request.mode==='navigate'?'./':e.request,{ignoreSearch:true,ignoreVary:true})).then(r=>r||fetch(e.request)))});
` })
  },
})

/** Anteprima in un solo file, con dati inventati. */
const previewPage = (): Plugin => ({
  name: 'preview-page',
  transformIndexHtml: html => html.replace(/<link rel="(manifest|icon|apple-touch-icon)"[^>]*>\n/g, '').replace('</title>', `</title>
<meta name="claude:search" content="App per gestire le finanze personali in italiano: conti, entrate e uscite, budget mensili, obiettivi di risparmio e scadenze. Mostra il saldo totale su una fascia petrolio con un rosone da banconota, un grafico dei mesi e la classifica delle spese. Detta anche bilancio familiare, budget tracker o gestione spese. Contiene dati inventati.">`),
})

export default defineConfig(({ mode }) => mode === 'preview'
  ? { base: './', publicDir: false, plugins: [react(), viteSingleFile(), previewPage()], build: { outDir: 'dist-preview', assetsInlineLimit: 1e8 } }
  : { base: './', plugins: [react(), offline()] })
