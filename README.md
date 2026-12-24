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

## Prossime parti

1. Calcolo conguaglio a debito o a favore 730
2. Previsione di investimenti, con titoli e debiti
