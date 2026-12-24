import { Smartphone } from 'lucide-react'
import { loadDemo } from '../demo'
import { Guilloche } from '../ui/Guilloche'
import { canInstall, install, isIOS, isStandalone } from '../ui/install'
import { AccountFields, Restore } from './More'
import { useApi } from '../ui/kit'

export function Welcome() {
  const { toast } = useApi()
  return <main className="welcome">
    <section className="hero"><Guilloche /><strong>Bilancio</strong><p>Entrate, uscite, budget e scadenze. I dati restano solo su questo dispositivo.</p></section>
    {isIOS() && !isStandalone() && <p className="notice"><Smartphone aria-hidden /><span><b>Prima installa l’app.</b> Tocca Condividi e poi “Aggiungi alla schermata Home”. I dati inseriti qui in Safari non passano all’app installata.</span></p>}
    {canInstall() && <p className="notice"><Smartphone aria-hidden /><span><b>Puoi installarla come app.</b> <button className="link" onClick={install}>Installa</button></span></p>}
    <div className="grid">
      <AccountFields onDone={() => toast('Conto creato: ora puoi aggiungere i movimenti')} submit={(fields, go) => <section className="card pad"><h2>Comincia dal tuo primo conto</h2>
        <form noValidate onSubmit={e => { e.preventDefault(); go() }}>{fields}<button className="btn main">Crea il conto</button></form><p className="hint">Gli altri conti, i contanti e le carte si aggiungono dopo.</p></section>} />
      <div><Restore first /><section className="card pad"><h2>Voglio prima provarla</h2><p>Carica un anno di movimenti inventati. Si cancellano con un tocco.</p><button className="btn" onClick={loadDemo}>Usa dati di esempio</button></section></div>
    </div></main>
}
