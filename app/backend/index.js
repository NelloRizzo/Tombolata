import express from "express";
import cors from "cors";
import { createServer } from "http";
import { WebSocketServer } from "ws";
import dotenv from "dotenv";
import { connectDB, getDbStatus } from "./services/db.js";
import gameRoutes from "./routes/game.js";
import cardRoutes from "./routes/cards.js";
import authRoutes from "./routes/auth.js";
import triggerRoutes from "./routes/triggers.js";
import videoRoutes from "./routes/videos.js";
import soundRoutes from "./routes/sounds.js";
import uploadRoutes from "./routes/upload.js";
import minigameRoutes from "./routes/games.js";
import lotteryRoutes from "./routes/lottery.js";
import chatRoutes from "./routes/chat.js";
import { getGameState } from "./services/gameService.js";
import { getNarrationState } from "./services/triggerService.js";
import { getColorGameState } from "./services/colorGameService.js";
import { bootstrap } from "./services/bootstrap.js";
import { broadcastToClients } from "./services/broadcast.js";
import { setClockWss } from "./services/clockTicker.js";
import { join, isAbsolute, dirname } from "path";
import { fileURLToPath } from "url";

dotenv.config();

const __filename = fileURLToPath(import.meta.url);
const __dirname = dirname(__filename);
// In Docker UPLOAD_DIR è assoluto e va usato tale e quale; in dev è relativo
// e va risolto rispetto a __dirname (dove scrive anche la route upload).
const UPLOAD_DIR =
  process.env.UPLOAD_DIR && isAbsolute(process.env.UPLOAD_DIR)
    ? process.env.UPLOAD_DIR
    : join(__dirname, process.env.UPLOAD_DIR || "./uploads");

const app = express();
const PORT = process.env.PORT || 3001;

app.use(cors());
// Upload media in base64 dentro JSON: limite alto (il base64 aggiunge ~33%).
app.use(express.json({ limit: "500mb" }));
app.use(
  "/uploads",
  express.static(UPLOAD_DIR, {
    // I nomi dei file caricati sono univoci (timestamp + random): possiamo
    // lasciarli in cache al browser a lungo. Serve a evitare ri-scaricamenti
    // durante la proiezione.
    maxAge: "365d",
    immutable: true
  })
);
app.use("/lottery-assets", express.static(join(__dirname, "assets")));

app.get("/", (req, res) => {
  res.json({
    ok: true,
    service: "tombolata-backend",
    db: getDbStatus() ? "connected" : "disconnected",
    time: new Date().toISOString()
  });
});

app.get("/health", (req, res) => {
  res.json({ ok: true, db: getDbStatus() ? "connected" : "disconnected" });
});

app.use("/api/auth", authRoutes);
app.use("/api/game", gameRoutes);
app.use("/api/cards", cardRoutes);
app.use("/api/triggers", triggerRoutes);
app.use("/api/videos", videoRoutes);
app.use("/api/sounds", soundRoutes);
app.use("/api/upload", uploadRoutes);
app.use("/api/games", minigameRoutes);
app.use("/api/lottery", lotteryRoutes);
app.use("/api/chat", chatRoutes);

const server = createServer(app);
const wss = new WebSocketServer({ server, path: "/ws" });
app.set("wss", wss);
setClockWss(wss);

// Export mantenuto per compatibilità: invia l'evento a tutti.
function broadcast(type, payload) {
  return broadcastToClients(wss, type, payload, null);
}

wss.on("connection", async (ws) => {
  // Canale per partita: il client si connette con ?gameId=xxx e riceve solo
  // gli eventi della propria partita (null = partita attiva, legacy).
  const query = (ws.url || "").split("?")[1] || "";
  ws.gameId = new URLSearchParams(query).get("gameId") || null;
  console.log(`Nuovo client connesso via WebSocket (gameId: ${ws.gameId || "auto"})`);

  try {
    const state = await getGameState(ws.gameId);
    ws.send(JSON.stringify({ type: "game:state", payload: state }));
  } catch (error) {
    console.error("Errore nell'inviare lo stato iniziale:", error.message);
  }

  try {
    const narration = await getNarrationState(ws.gameId);
    ws.send(JSON.stringify({ type: "narration:state", payload: narration }));
  } catch (error) {
    console.error("Errore nell'inviare lo stato narrazione:", error.message);
  }

  try {
    // Il minigioco è un evento globale proiettato sul tabellone unico: lo stato
    // al connect è sempre il doc "main", indipendentemente dal gameId del client.
    const minigame = await getColorGameState(null);
    ws.send(JSON.stringify({ type: "minigame:state", payload: minigame }));
  } catch (error) {
    console.error("Errore nell'inviare lo stato minigioco:", error.message);
  }

  // Nota: lo stato della lotteria NON viene inviato automaticamente all'apertura
  // del tabellone: l'estrazione viene mostrata solo a seguito di una scelta
  // esplicita dalla console di admin (che genera un evento lottery:update).

  ws.on("message", (raw) => {
    try {
      const message = JSON.parse(raw);
      if (message.type === "ping") {
        ws.send(JSON.stringify({ type: "pong" }));
      }
    } catch (error) {
      // messaggio non JSON: ignoriamo
    }
  });

  ws.on("close", () => {
    console.log("Client disconnesso");
  });
});

async function start() {
  await connectDB();
  await bootstrap();

  server.listen(PORT, () => {
    console.log(`✓ Backend tombolata in ascolto sulla porta ${PORT}`);
  });
}

start().catch((error) => {
  console.error("Impossibile avviare il server:", error.message);
  process.exit(1);
});

export { broadcast };
