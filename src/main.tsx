import '@fontsource-variable/instrument-sans/wght.css'
import { createRoot } from 'react-dom/client'
import { App } from './App'
import './style.css'

createRoot(document.getElementById('app')!).render(<App />)

if (import.meta.env.PROD && import.meta.env.MODE !== 'preview' && 'serviceWorker' in navigator && location.protocol.startsWith('http')) {
  const offer = (w: ServiceWorker | null) => { if (w && navigator.serviceWorker.controller) dispatchEvent(new CustomEvent('app-update', { detail: w })) }
  navigator.serviceWorker.register('./sw.js').then(reg => {
    offer(reg.waiting)
    reg.addEventListener('updatefound', () => { const w = reg.installing; w?.addEventListener('statechange', () => { if (w.state === 'installed') offer(w) }) })
    document.addEventListener('visibilitychange', () => { if (document.visibilityState === 'visible') reg.update().catch(() => {}) })
  }).catch(console.error)
  let had = !!navigator.serviceWorker.controller
  navigator.serviceWorker.addEventListener('controllerchange', () => { if (had) location.reload(); had = true })
}
