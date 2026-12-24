interface PromptEvent extends Event { prompt: () => Promise<void> }
let evt: PromptEvent | null = null
addEventListener('beforeinstallprompt', e => { e.preventDefault(); evt = e as PromptEvent })
addEventListener('appinstalled', () => { evt = null })
export const canInstall = () => !!evt
export const install = () => { evt?.prompt(); evt = null }
export const isStandalone = () => matchMedia('(display-mode: standalone)').matches || (navigator as { standalone?: boolean }).standalone === true
export const isIOS = () => /iPhone|iPad|iPod/.test(navigator.userAgent) || (navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1)
