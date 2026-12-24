# Bilancio

App di gestione delle finanze personali per iPhone, Android e PC. È una web app installabile: funziona senza connessione e tiene i dati **solo sul dispositivo** (IndexedDB). Non ha server né account, e la pagina pubblicata non può contattare altri siti (Content Security Policy).

## Comandi

```bash
npm install
npm run dev            # sviluppo
npm test               # test della logica e dell'archivio
npm run build          # app da pubblicare, in dist/
npm run build:preview  # anteprima in un solo file, con dati inventati
```

`dist/` si pubblica su qualsiasi spazio web con **https**, necessario per l'installazione e per la cifratura dei backup.

A ogni modifica del ramo `main`, GitHub esegue i test e pubblica l'app su GitHub Pages (`.github/workflows/pubblica.yml`). Serve attivarlo una volta in Settings, Pages, Source: GitHub Actions.

## Com'è fatta

- `src/core/`: logica pura, coperta dai test. Importi in centesimi interi, date come testo `AAAA-MM-GG`.
- `src/db.ts`: archivio e salvataggi.
- `src/pages/`, `src/ui/`: schermate e componenti.

### Backup e unione

Il backup è cifrato con AES-256-GCM e chiave derivata dalla password (PBKDF2-SHA256, 600.000 iterazioni). Unendo un backup, per ogni dato vince la modifica più recente. I dati eliminati lasciano una traccia vuota, così spariscono anche dall'altro dispositivo.

Movimenti automatici e righe importate dalla banca hanno un identificativo calcolato dal contenuto: registrarli su due dispositivi, o importare due volte lo stesso estratto conto, non crea doppioni.

### Conguaglio 730

`src/core/tax/` ricalcola il prospetto di liquidazione (730-3) dai cedolini o dalla CU:

- `rules.ts`: regole nazionali per anno. Per aggiungere un anno si aggiunge una voce a `RULES` e si rivedono le funzioni.
- `local.ts`: addizionali regionali, con soglie e detrazioni di ogni regione.
- `comuni.txt`: aliquote di tutti i comuni, generato da `scripts/comuni.py` dagli elenchi ufficiali.
- `src/pages/TaxSheets.tsx`, `LAYOUTS`: un modulo per ogni cedolino (NoiPA, azienda, altro ente) con le voci nell'ordine del foglio. Quello NoiPA segue la guida ufficiale di NoiPA alla lettura del cedolino.
- `engine.ts`: lettura del cedolino voce per voce (`slipMath`), previsione di fine anno, conguaglio atteso in busta, calcolo dei righi, saldo, acconti e spiegazioni.

Fonti: istruzioni 730/2026, bozza delle istruzioni 730/2027, circolare 4/E del 16 maggio 2025 (Agenzia delle Entrate); addizionali regionali e comunali 2025 e 2026 (Dipartimento delle Finanze, dicembre 2026). Il risultato è una stima. **Da rivedere quando escono le istruzioni definitive del 730/2027.**

Non sono previsti: dichiarazione congiunta, redditi esteri, regime agevolato degli impatriati, crediti d'imposta del quadro G, plusvalenze e redditi di pensione.

## Prossima parte

Previsione di investimenti, con titoli e debiti.
