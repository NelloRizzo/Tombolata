import { useEffect, useState, useRef } from "react";

import { useWebSocket } from "../hooks/useWebSocket.js";
import useVideoPreload from "../hooks/useVideoPreload.js";
import { apiRequest } from "../api.js";
import NumberGrid from "./NumberGrid.jsx";
import ExtractedNumbers from "./ExtractedNumbers.jsx";
import LastNumber from "./LastNumber.jsx";
import WinNotification from "./WinNotification.jsx";
import PublicBoardPopup from "./PublicBoardPopup.jsx";
import MinigameOverlay from "./MinigameOverlay.jsx";
import LotteryOverlay from "./LotteryOverlay.jsx";
import { playExtract, playWin, playTombola, unlockAudio, isAudioUnlocked } from "../utils/audio.js";

// Dimensione leggibile per il badge di precaricamento.
function formatMb(bytes) {
  const mb = (bytes || 0) / (1024 * 1024);
  if (mb < 1) return "<1 MB";
  return `${Math.round(mb)} MB`;
}

// Vista tabellone riutilizzabile.
// - showChrome=true: mostra l'header di stato (Board pubblico).
// - showChrome=false: render a tutto schermo senza header (Monitor proiettore).
// - gameId: partita corrente (null = partita attiva).
export default function BoardView({ showChrome = true, gameId = null }) {
  const { connected, on } = useWebSocket(gameId);
  const [game, setGame] = useState(null);
  const [narration, setNarration] = useState(null);
  const [lastWin, setLastWin] = useState(null);
  const [minigame, setMinigame] = useState(null);
  const [lottery, setLottery] = useState(null);
  const [videos, setVideos] = useState([]);
  const [audioOn, setAudioOn] = useState(() => {
    try { return localStorage.getItem("tombolata_audio_on") === "1"; } catch { return false; }
  });

  function handleAudioToggle() {
    const next = !audioOn;
    if (next) {
      unlockAudio();
      // beep di conferma (sblocca anche il contesto audio browser)
      try {
        const Ctx = window.AudioContext || window.webkitAudioContext;
        if (Ctx) {
          const c = new Ctx();
          const o = c.createOscillator();
          const g = c.createGain();
          o.frequency.value = 880;
          g.gain.value = 0.04;
          o.connect(g); g.connect(c.destination);
          o.start(); o.stop(c.currentTime + 0.08);
        }
      } catch {}
    }
    setAudioOn(next);
    try { localStorage.setItem("tombolata_audio_on", next ? "1" : "0"); } catch {}
  }

  // Ripristina lo stato lotteria al montaggio (es. dopo refresh della pagina)
  useEffect(() => {
    (async () => {
      try {
        const json = await apiRequest("/api/lottery/display");
        if (json.ok && json.data) setLottery(json.data);
      } catch {}
    })();
  }, []);
  const prevNumberRef = useRef(null);
  const hydratedRef = useRef(false);

  // Lista video della partita attiva: serve sia al player sia al precaricamento.
  // Il tabellone pubblico non ha gameId: il doc narrazione lo fornisce appena
  // arriva lo stato, così si recuperano anche i video dedicati alla partita.
  const videoGameId = narration?.gameId || gameId;
  useEffect(() => {
    let cancelled = false;
    (async () => {
      try {
        const qs = videoGameId ? `?gameId=${encodeURIComponent(videoGameId)}` : "";
        const json = await apiRequest(`/api/videos${qs}`);
        if (!cancelled && json.ok) {
          setVideos(json.data.filter((v) => v.active !== false && v.source));
        }
      } catch (e) {
        // lista vuota: il player userà comunque l'URL diretto del video
      }
    })();
    return () => {
      cancelled = true;
    };
  }, [videoGameId]);

  // Precarica in memoria i video appena il tabellone si apre: quando il trigger
  // li manda in onda non c'è più nulla da scaricare e la riproduzione non si
  // blocca a bufferizzare.
  const preload = useVideoPreload(videos.map((v) => v.source));
  const preloadPending = preload.total > 0 && preload.ready < preload.total;

  const gameMatches = (item) => {
    if (!item) return false;
    if (!gameId) return true;
    return String(item._id) === String(gameId);
  };

  // Suono di estrazione sul tabellone. L'annuncio vocale, invece, parte solo
  // dalla console regia (vedi useNumberAnnouncements).
  // Al primo stato ricevuto non suona: evita il beep dopo un refresh.
  useEffect(() => {
    if (!game) return;
    const current = Number(game.currentNumber) || 0;

    if (!hydratedRef.current) {
      hydratedRef.current = true;
      prevNumberRef.current = current || null;
      return;
    }

    if (!current) {
      prevNumberRef.current = null;
      return;
    }

    if (current === prevNumberRef.current) return;
    prevNumberRef.current = current;
    playExtract();
  }, [game]);

  useEffect(() => {
    const offs = [];
    offs.push(on("game:state", (s) => gameMatches(s) && setGame(s)));
    offs.push(on("game:update", (s) => gameMatches(s) && setGame(s)));
    offs.push(on("game:new", (s) => gameMatches(s) && setGame(s)));
    offs.push(on("game:selected", (s) => gameMatches(s) && setGame(s)));
    offs.push(
      on("game:win", (wins) => {
        if (wins && wins.length > 0) {
          const latest = wins[wins.length - 1];
          setLastWin(latest);
          if (latest.type === "tombola") playTombola();
          else playWin();
          setTimeout(() => setLastWin(null), 5000);
        }
      })
    );
    offs.push(
      on("narration:state", (n) => {
        if (n && (!n.gameId || !gameId || String(n.gameId) === String(gameId))) setNarration(n);
      })
    );
    offs.push(
      on("narration:update", (n) => {
        if (n && (!n.gameId || !gameId || String(n.gameId) === String(gameId))) setNarration(n);
      })
    );
    offs.push(
      on("narration:clock", (c) => {
        setNarration((prev) => {
          if (!prev || !c || c.videoId !== prev.player?.videoId) return prev;
          return { ...prev, player: { ...prev.player, clockMs: c.clockMs } };
        });
      })
    );
    offs.push(
      on("minigame:state", (m) => {
        if (m && (!m.gameId || !gameId || String(m.gameId) === String(gameId))) setMinigame(m);
      })
    );
    offs.push(
      on("minigame:update", (m) => {
        if (m && (!m.gameId || !gameId || String(m.gameId) === String(gameId))) setMinigame(m);
      })
    );
    offs.push(on("lottery:state", (m) => { if (m) setLottery(m); }));
    offs.push(on("lottery:update", (m) => { if (m) setLottery(m); }));

    return () => offs.forEach((off) => off());
  }, [on, gameId]);

  // Vista proiettore: attiva automaticamente il fullscreen all'apertura.
  useEffect(() => {
    if (showChrome) return;
    const el = document.documentElement;
    const goFullscreen = () => {
      if (!document.fullscreenElement && el.requestFullscreen) {
        el.requestFullscreen().catch(() => {});
      }
    };
    goFullscreen();
    const onFsChange = () => {
      if (!document.fullscreenElement) goFullscreen();
    };
    document.addEventListener("fullscreenchange", onFsChange);
    return () => {
      if (document.fullscreenElement) document.exitFullscreen().catch(() => {});
      document.removeEventListener("fullscreenchange", onFsChange);
    };
  }, [showChrome]);

  return (
    <div className={showChrome ? "board-page" : "board-page board-fullscreen"}>
      {showChrome && (
        <header className="board-header">
          <div className="board-status">
            {connected ? (
              <span className="status-dot connected" />
            ) : (
              <span className="status-dot disconnected" />
            )}
            <span>{connected ? "Connesso" : "Riconnessione..."}</span>
          </div>
        </header>
      )}

      <main className="board-main">
        <div className="board-vertical-title" title={game?.name || "Tombolata"}>
          {game?.name || "Tombolata"}
        </div>
        <div className="board-left">
          <NumberGrid extracted={game?.extractedNumbers || []} fill />
        </div>
        <div className="board-right">
          <LastNumber number={game?.currentNumber} />
          <ExtractedNumbers
            numbers={game?.extractedNumbers || []}
            last={game?.currentNumber}
          />
        </div>
      </main>

      {showChrome && lastWin && <WinNotification win={lastWin} />}

      {preloadPending && (
        <div className={`media-warmup ${preload.errors > 0 ? "has-error" : ""}`}>
          <span className="media-warmup-dot" />
          <span>
            Video pronti {preload.ready}/{preload.total}
            {preload.totalBytes > 0 &&
              ` · ${formatMb(preload.loadedBytes)} di ${formatMb(preload.totalBytes)}`}
            {preload.errors > 0 && ` · ${preload.errors} in riproduzione diretta`}
          </span>
        </div>
      )}

      <div className="board-controls">
        <button
          type="button"
          className={`audio-toggle ${audioOn ? "on" : ""}`}
          onClick={handleAudioToggle}
          title={audioOn ? "Audio video abilitato (clicca per disattivare)" : "Abilita audio video"}
          aria-label={audioOn ? "Disattiva audio video" : "Abilita audio video"}
          aria-pressed={audioOn}
        >
          <span className="audio-toggle-icon">{audioOn ? "🔊" : "🔇"}</span>
          <span className="audio-toggle-label">{audioOn ? "Audio on" : "Audio"}</span>
        </button>
      </div>

      <PublicBoardPopup narration={narration} gameId={gameId} videos={videos} audioEnabled={audioOn} />
      <MinigameOverlay minigame={minigame} />
      <LotteryOverlay lottery={lottery} />
    </div>
  );
}
