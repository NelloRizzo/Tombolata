import { useState } from "react";
import { apiRequest } from "../api.js";
import { playExtract, playWin, playWrong } from "../utils/audio.js";
import { smorfiaFor } from "../utils/smorfia.js";
import ExtractedNumbers from "./ExtractedNumbers.jsx";
import NumberGrid from "./NumberGrid.jsx";
import ChatPanel from "./ChatPanel.jsx";

export default function PresenterPanel({ ws, gameId }) {
  const game = ws?.game || null;
  const extracted = game?.extractedNumbers || [];
  const last = game?.currentNumber || extracted[extracted.length - 1];
  const [extracting, setExtracting] = useState(false);
  const [error, setError] = useState(null);

  const ref = gameId || game?._id || null;

  async function extract() {
    if (!game) return;
    setExtracting(true);
    setError(null);
    try {
      await apiRequest("/api/game/extract", {
        method: "POST",
        body: ref ? JSON.stringify({ gameId: ref }) : undefined
      });
      playExtract();
    } catch (e) {
      setError(e.message);
    } finally {
      setExtracting(false);
    }
  }

  function playSound(fn) {
    try { fn(); } catch (e) { /* ignore */ }
  }

  const lastWin = game?.lastWin || null;
  // Smorfia dell'ultimo estratto: il presentatore legge numero + nome in
  // napoletano e in italiano.
  const lastSmorfia = last ? smorfiaFor(last) : null;

  return (
    <div className="presenter-panel">
      {error && <div className="error-banner">{error}</div>}

      <div className="presenter-top">
        <div className="presenter-left">
          <div className="presenter-extract">
            <button
              className="btn-extract"
              onClick={extract}
              disabled={!game || extracting || extracted.length >= 90}
            >
              {extracting ? "Estrazione..." : "Estrai numero"}
            </button>
            <label className="console-stats">
              Estratti: {extracted.length}/90 · Cartelle: {game?.boards?.length || 0}
              {lastWin ? ` · Ultima vincita: ${lastWin.type}` : ""}
            </label>
            {lastSmorfia && (
              <div className="presenter-smorfia" key={last}>
                <div className="presenter-smorfia-num">{last}</div>
                <div className="presenter-smorfia-texts">
                  <div className="presenter-smorfia-line">
                    <span className="presenter-smorfia-tag">Napoletano</span>
                    <span className="presenter-smorfia-nap">{lastSmorfia.nap}</span>
                  </div>
                  <div className="presenter-smorfia-line">
                    <span className="presenter-smorfia-tag">Italiano</span>
                    <span className="presenter-smorfia-it">{lastSmorfia.it}</span>
                  </div>
                </div>
              </div>
            )}
          </div>
          <div className="presenter-numbers">
            <ExtractedNumbers numbers={extracted} last={last} showSmorfia />
          </div>
        </div>

        <div className="presenter-right">
          <NumberGrid extracted={extracted} />
        </div>
      </div>

      <div className="presenter-bottom">
        <div className="presenter-sounds">
          <div className="quick-sounds">
            <button className="quick-sound" onClick={() => playSound(playWin)} title="Vincita">
              <span className="quick-icon">🎉</span>
              <span className="quick-label">Vincita</span>
            </button>
            <button className="quick-sound" onClick={() => playSound(playWrong)} title="Boo!">
              <span className="quick-icon">👎</span>
              <span className="quick-label">Boo!</span>
            </button>
          </div>
        </div>

        <div className="presenter-chat">
          <ChatPanel
            gameId={gameId}
            quickReplies={["OK", "SPIEGA MEGLIO", "NON SONO D'ACCORDO"]}
          />
        </div>
      </div>
    </div>
  );
}