// Rigenera le icone in public/ (serve Playwright).
const { chromium } = require('playwright')
const ring = (R, petals, depth, copies, w) => Array.from({ length: copies }, (_, c) => {
  let d = ''
  for (let i = 0; i <= 400; i++) { const t = i / 400 * 2 * Math.PI, r = R * (1 + depth * Math.sin(petals * t + c / copies * 2 * Math.PI)); d += (i ? 'L' : 'M') + (r * Math.cos(t)).toFixed(2) + ' ' + (r * Math.sin(t)).toFixed(2) }
  return `<path d="${d}Z" fill="none" stroke="#7fd0c6" stroke-width="${w}"/>`
}).join('')
const svg = (size, scale, radius) => `<svg xmlns="http://www.w3.org/2000/svg" width="${size}" height="${size}" viewBox="-50 -50 100 100"><rect x="-50" y="-50" width="100" height="100" rx="${radius}" fill="#0b3f47"/><g transform="scale(${scale})">${ring(35, 9, .2, 5, 1.1)}<g fill="#fff"><rect x="-15" y="-3" width="7.5" height="16" rx="1.6"/><rect x="-3.75" y="-16" width="7.5" height="29" rx="1.6" fill="#fff"/><rect x="7.5" y="-9" width="7.5" height="22" rx="1.6" fill="#ff8a4c"/></g></g></svg>`
;(async () => {
  const b = await chromium.launch(), p = await b.newPage()
  for (const [n, s, k, r] of [['icon-192', 192, 1, 22], ['icon-512', 512, 1, 22], ['icon-maskable', 512, .78, 0], ['apple-touch-icon', 180, .92, 0]]) {
    await p.setViewportSize({ width: s, height: s }); await p.setContent(`<style>*{margin:0}svg{display:block}</style>${svg(s, k, r)}`)
    await p.screenshot({ path: `public/${n}.png`, omitBackground: true })
  }
  await b.close()
})()
