# Deploy su Render (blueprint)

Il file [`render.yaml`](./render.yaml) alla radice del repo definisce l'intera
infrastruttura:

| Servizio | Tipo | Cosa fa |
| --- | --- | --- |
| `tombolata-backend` | Web service Node | API REST, WebSocket `/ws`, upload e serving di `/uploads` |
| `tombolata` | Static site | React/Vite + rewrite SPA (`/console`, `/monitor`, …) |

MongoDB **non** viene creato dal blueprint: serve un cluster **MongoDB Atlas**
(Render non ha MongoDB gestito).

## Prima di iniziare

1. Push del branch `main` su GitHub (il blueprint legge da `main`).
2. Cluster Atlas pronto, con la connection string `mongodb+srv://...`
   (va benissimo il piano **M0 gratuito**).
3. In Atlas: *Network Access* → consentire l'accesso da anywhere (`0.0.0.0/0`)
   oppure aggiungere gli IP di uscita di Render.
4. Il blueprint usa **solo il piano gratuito**: non serve inserire dati di
   pagamento. In cambio accetti i limiti free (vedi "Punti importanti"):
   spegnimento dopo 15 minuti di inattività e filesystem effimero.

## Procedura

1. Render Dashboard → **New → Blueprint**.
2. Collega il repo GitHub `NelloRizzo/Tombolata` e il branch `main`.
3. Render rileva `render.yaml` e chiede i valori `sync: false`. Compila:

   | Variabile | Valore |
   | --- | --- |
   | `MONGODB_URI` | connection string Atlas, es. `mongodb+srv://user:pass@cluster.mongodb.net` |
   | `ADMIN_PASSWORD` | password scelta per l'utente `admin` |
   | `SUPERADMIN_PASSWORD` | password scelta per l'utente `superadmin` |
   | `VITE_BACKEND_URL` | URL **completo** del backend: `https://tombolata-backend.onrender.com` |

   Se cambi i nomi dei servizi nel blueprint, cambia di conseguenza
   `VITE_BACKEND_URL`.

4. Conferma: Render crea i due servizi e avvia i deploy.
5. Verifica:
   - `https://tombolata-backend.onrender.com/health` → `{"ok":true,"db":"connected"}`
   - apri l'URL del frontend → tabellone pubblico `/`, monitor `/monitor`,
     console `/console` (login `admin` + la password scelta).

## Punti importanti

- **Piano free e spegnimento**: il web service si addormenta dopo 15 minuti
  senza traffico. Al primo accesso riparte in 30–60 secondi (cold start). In
  serata basta tenere aperta la console: il WebSocket attivo conta come
  traffico e tiene il servizio sveglio. Prima dell'evento, per evitare il
  risveglio lento, pinga `https://tombolata-backend.onrender.com/health` ogni
  10 minuti (cron-job.org, UptimeRobot, ecc.).
- **`VITE_BACKEND_URL` è fissato alla build.** Se lo cambi dalle impostazioni
  del sito statico, usa *Save, rebuild and deploy*: un semplice *Save and
  deploy* non ricompila il bundle. Se il frontend chiama `localhost:3001`, è
  perché questa variabile non era impostata al momento della build.
- **WebSocket**: il frontend trasforma `https://…` in `wss://…`; Render li
  supporta nativamente sul web service.
- **Upload media (filesystem effimero)**: senza disco persistente i file
  caricati finiscono in `app/backend/uploads` e **si perdono a ogni deploy o
  restart** del servizio. Per i video/audio della serata conviene usare un URL
  esterno nel campo `source` (il player accetta URL), oppure ricaricare i file
  dopo un deploy. Il piano free ha inoltre 512 MB di RAM: preferisci l'upload
  a stream (non base64) per i file grandi.
- **Deploy = restart**: ogni deploy riavvia il servizio (qualche secondo di
  downtime) e svuota gli upload. Evita di deployare mentre è in corso la
  serata.
- **CORS**: il backend usa `cors()` senza restrizioni di origine. Se vuoi
  limitarlo, aggiungi `CLIENT_ORIGIN` al blueprint e sincronizza
  `app.use(cors({ origin: process.env.CLIENT_ORIGIN }))` in `index.js`.
- **Seed iniziale**: al primo avvio il backend crea solo gli utenti admin e
  superadmin. Cast, cartelle, video e trigger si configurano dalla console.

## Validazione locale (opzionale)

Con Render CLI ≥ 2.7:

```bash
render blueprints validate render.yaml
```

Oppure installa l'estensione YAML di VS Code: lo schema ufficiale Render è
`https://render.com/schema/render.yaml.json`.
