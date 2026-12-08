# Deploy su Render (blueprint)

Il file [`render.yaml`](./render.yaml) alla radice del repo definisce l'intera
infrastruttura:

| Servizio | Tipo | Cosa fa |
| --- | --- | --- |
| `tombolata-backend` | Web service Node | API REST, WebSocket `/ws`, upload e serving di `/uploads` |
| `tombolata-frontend` | Static site | React/Vite + rewrite SPA (`/console`, `/monitor`, …) |

MongoDB **non** viene creato dal blueprint: serve un cluster **MongoDB Atlas**
(Render non ha MongoDB gestito).

## Prima di iniziare

1. Push del branch `main` su GitHub (il blueprint legge da `main`).
2. Cluster Atlas pronto, con la connection string `mongodb+srv://...`.
3. In Atlas: *Network Access* → consentire l'accesso da anywhere (`0.0.0.0/0`)
   oppure aggiungere gli IP di uscita di Render.
4. Workspace Render con un piano a pagamento: il backend usa un **disco
   persistente** e il piano `0.5c-512mb` evita lo spegnimento dopo 15 minuti di
   inattività (fondamentale durante la serata).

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

4. Conferma: Render crea i due servizi, il disco e avvia i deploy.
5. Verifica:
   - `https://tombolata-backend.onrender.com/health` → `{"ok":true,"db":"connected"}`
   - apri l'URL del frontend → tabellone pubblico `/`, monitor `/monitor`,
     console `/console` (login `admin` + la password scelta).

## Punti importanti

- **`VITE_BACKEND_URL` è fissato alla build.** Se lo cambi dalle impostazioni
  del sito statico, usa *Save, rebuild and deploy*: un semplice *Save and
  deploy* non ricompila il bundle. Se il frontend chiama `localhost:3001`, è
  perché questa variabile non era impostata al momento della build.
- **WebSocket**: il frontend trasforma `https://…` in `wss://…`; Render li
  supporta nativamente sul web service.
- **Upload media**: i file vanno su `/var/data/uploads` (disco da 10 GB
  montato dal blueprint) e restano disponibili dopo i deploy. Per filmati
  grandi usa l'upload a stream della console, non il base64. Per aumentare lo
  spazio, modifica `sizeGB` nel blueprint (aumentare sì, diminuire no).
- **Il disco disabilita il deploy senza downtime** sul backend: durante un
  deploy la tombola può avere un breve downtime. Evita di deployare mentre è
  in corso la serata.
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
