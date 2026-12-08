import { useEffect, useState } from "react";
import { apiRequest } from "../api.js";
import ConfirmModal from "./ConfirmModal.jsx";
import ExtractedNumbers from "./ExtractedNumbers.jsx";
import ColorGamePanel from "./ColorGamePanel.jsx";
import MemoryGamePanel from "./MemoryGamePanel.jsx";
import NumberHidePanel from "./NumberHidePanel.jsx";
import CountShoutPanel from "./CountShoutPanel.jsx";
import MissingNumberPanel from "./MissingNumberPanel.jsx";
import AnagramPanel from "./AnagramPanel.jsx";
import IntruderPanel from "./IntruderPanel.jsx";
import CategoriesPanel from "./CategoriesPanel.jsx";
import Collapsible from "./Collapsible.jsx";
import TombolaAlert from "./TombolaAlert.jsx";
import VoiceTestPanel from "./VoiceTestPanel.jsx";
import { playWrong, playExtract, playWin, playTombola } from "../utils/audio.js";
import { useAuth } from "../context/AuthContext.jsx";

// Fasi sequenziali (riflettono l'andamento delle vincite).
const SEQUENTIAL_PHASES = [
  { value: "prologue", label: "Prologo" },
  { value: "post-ambo", label: "Post-Ambo" },
  { value: "post-terno", label: "Post-Terno" },
  { value: "post-quaterna", label: "Post-Quaterna" },
  { value: "post-cinquina", label: "Post-Cinquina" },
  { value: "finale", label: "Finale" }
];

// Fasi a toggle: quando sono attive, un nuovo click le disattiva tornando
// alla fase sequenziale precedentemente attiva.
const TOGGLE_PHASES = [
  { value: "spareggio", label: "Spareggio" },
  { value: "live", label: "Live" }
];

const WIN_ORDER = ["ambo", "terno", "quaterna", "cinquina", "tombola"];

export default function DirectorPanel({ ws, gameId }) {
  const { game, narration, firedTriggers } = ws;
  const { hasRole } = useAuth();
  const [triggers, setTriggers] = useState([]);
  const [videos, setVideos] = useState([]);
  const [error, setError] = useState(null);
  const [prevStack, setPrevStack] = useState([]);
  const [confirmClaim, setConfirmClaim] = useState(false);
  const [extracting, setExtracting] = useState(false);
  const [manualNumber, setManualNumber] = useState("");

  const ref = gameId || game?._id || null;
  const bodyRef = (extra = {}) => JSON.stringify({ ...extra, ...(ref ? { gameId: ref } : {}) });

  // Un utente con solo il ruolo "drawer" (non director) vede in Regia solo la
  // sezione Estrazione.
  const drawerOnly = hasRole("drawer") && !hasRole("director") && !hasRole("admin");
  // L'estrazione di un numero scelto è riservata alla regia.
  const canExtractManual = hasRole("director") || hasRole("admin");
  const allExtracted = (game?.extractedNumbers?.length || 0) >= 90;

  // Un trigger è manuale solo se ha fase "always" E nessuna condizione; in ogni
  // altro caso (fase ≠ always o condizione presente) è automatico.
  const isManualTrigger = (t) =>
    t.phase === "always" && !(t.conditions || []).some((g) => (g.conditions || []).length > 0);
  const manualTriggers = triggers.filter(isManualTrigger);
  const autoTriggers = triggers.filter((t) => !isManualTrigger(t));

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

  async function extractManual(event) {
    event.preventDefault();
    if (!game) return;
    const number = Number(manualNumber);
    if (!Number.isInteger(number) || number < 1 || number > 90) {
      setError("Scegli un numero intero da 1 a 90.");
      playWrong();
      return;
    }
    setExtracting(true);
    setError(null);
    try {
      await apiRequest("/api/game/extract", {
        method: "POST",
        body: JSON.stringify({ ...(ref ? { gameId: ref } : {}), number })
      });
      playExtract();
      setManualNumber("");
    } catch (e) {
      setError(e.message);
      playWrong();
    } finally {
      setExtracting(false);
    }
  }

  async function load() {
    try {
      const q = ref ? `?gameId=${ref}` : "";
      const [t, v] = await Promise.all([
        apiRequest(`/api/triggers${q}`),
        apiRequest(`/api/videos${q}`)
      ]);
      if (t.ok) setTriggers(t.data);
      if (v.ok) setVideos(v.data);
    } catch (e) {
      setError(e.message);
    }
  }

  useEffect(() => {
    load();
  }, [narration?.phase, ref]);

  async function fire(id) {
    setError(null);
    try {
      await apiRequest(`/api/triggers/${id}/fire`, { method: "POST", body: bodyRef() });
    } catch (e) {
      setError(e.message);
    }
  }

  // Imposta una fase. Prologue…finale sono sequenziali; spareggio e live sono
  // toggle: quando già attivi, un nuovo click li disattiva tornando alla fase
  // che era attiva prima dell'attivazione (pila LIFO di rientro).
  async function setPhase(phase) {
    setError(null);
    const current = narration?.phase;
    const isToggle = TOGGLE_PHASES.some((t) => t.value === phase);
    // Toccolo il toggle già attivo → lo disattivo e torno alla fase di rientro.
    if (isToggle && current === phase) {
      const stack = [...prevStack];
      const back = stack.pop() || "finale";
      setPrevStack(stack);
      try {
        await apiRequest("/api/triggers/phase", {
          method: "POST",
          body: bodyRef({ phase: back })
        });
      } catch (e) {
        setError(e.message);
      }
      return;
    }
    try {
      // Toggle attivato: memorizza la fase da cui si è partiti (LIFO).
      if (isToggle) {
        setPrevStack((s) => [...s, current].filter(Boolean));
      } else {
        // Fase sequenziale: azzera ogni rientro precedente.
        setPrevStack([]);
      }
      await apiRequest("/api/triggers/phase", {
        method: "POST",
        body: bodyRef({ phase })
      });
    } catch (e) {
      setError(e.message);
    }
  }

  // Prossima vincita da reclamare (prima in ambo → … → tombola non ancora registrata).
  const won = new Set(game?.wonTypes || []);
  const nextWin = WIN_ORDER.find((w) => !won.has(w));

  // Reclama la vincita via endpoint dedicato: registra wonTypes/lastWin e
  // porta automaticamente la narrazione alla fase corrispondente.
  async function claimWin() {
    setError(null);
    if (!nextWin) {
      setError("Tutte le vincite sono già state reclamate");
      playWrong();
      return;
    }
    try {
      await apiRequest(`/api/game/${ref}/claim-win`, {
        method: "POST",
        body: JSON.stringify({ winType: nextWin })
      });
      if (nextWin === "tombola") playTombola();
      else playWin();
    } catch (e) {
      setError(e.message);
      playWrong();
    } finally {
      setConfirmClaim(false);
    }
  }

  async function playVideo(id) {
    setError(null);
    try {
      await apiRequest(`/api/videos/${id}/play`, { method: "POST", body: ref ? JSON.stringify({ gameId: ref }) : undefined });
    } catch (e) {
      setError(e.message);
    }
  }

  return (
    <div className={`director-panel ${drawerOnly ? "drawer-only" : ""}`}>
      {error && <div className="error-banner">{error}</div>}

      <aside className="director-extract-col">
        <TombolaAlert game={game} />
        <div className="panel-block">
          <div className="panel-title">
            <h2>Estrazione</h2>
          </div>
          <label className="console-stats">
            Estratti: {game?.extractedNumbers?.length || 0}/90 · Cartelle: {game?.boards?.length || 0}
          </label>
          <div className="draw-simple-controls">
            <button
              className="btn-extract"
              onClick={extract}
              disabled={!game || extracting || allExtracted}
            >
              {extracting ? "Estrazione..." : "Estrai numero"}
            </button>
            {canExtractManual && (
              <form className="manual-extract" onSubmit={extractManual}>
                <label htmlFor="manual-number">Estrazione manuale</label>
                <div className="manual-extract-row">
                  <input
                    id="manual-number"
                    type="number"
                    min="1"
                    max="90"
                    inputMode="numeric"
                    placeholder="n. 1–90"
                    value={manualNumber}
                    onChange={(e) => setManualNumber(e.target.value)}
                    disabled={!game || extracting || allExtracted}
                  />
                  <button
                    type="submit"
                    className="btn-sm btn-accent"
                    disabled={!game || extracting || !manualNumber || allExtracted}
                  >
                    Estrai scelto
                  </button>
                </div>
                <span className="manual-extract-hint">Scegli il numero da estrarre</span>
              </form>
            )}
            <div className="draw-list-scroll">
              <ExtractedNumbers numbers={game?.extractedNumbers || []} last={game?.currentNumber} />
            </div>
          </div>
        </div>
      </aside>

      {!drawerOnly && (
      <>
      <div className="director-main-col">
      <div className="panel-grid">
        <div className="panel-block">
          <h2>Fase narrativa</h2>
          <div className="phase-advance">
            <span className="phase-current">Corrente: {narration?.phase || "-"}</span>
          </div>
          <div className="phase-claimed">
            Vincite reclamate: {(game?.wonTypes || []).join(", ") || <em>nessuna</em>}
            {nextWin && <> · prossima: <strong>{nextWin}</strong></>}
          </div>
          <div className="phase-advance">
            <button
              className="btn-sm btn-accent"
              onClick={() => setConfirmClaim(true)}
              disabled={!nextWin || !ref}
              title="Registra la vincita (wonTypes/lastWin) e porta la narrazione alla fase corrispondente"
            >
              Reclama Vincita {nextWin ? `(${nextWin})` : ""}
            </button>
          </div>
          <div className="phase-buttons">
            {SEQUENTIAL_PHASES.map((p) => (
              <button
                key={p.value}
                className={`phase-btn ${narration?.phase === p.value ? "active" : ""}`}
                onClick={() => setPhase(p.value)}
              >
                {p.label}
              </button>
            ))}
          </div>
          <div className="phase-buttons phase-toggles">
            {TOGGLE_PHASES.map((p) => {
              const active = narration?.phase === p.value;
              return (
                <button
                  key={p.value}
                  className={`phase-btn ${active ? "phase-toggle-active" : ""}`}
                  onClick={() => setPhase(p.value)}
                  title={active ? `Disattiva ${p.label} e torna a ${prevStack[prevStack.length - 1] || "finale"}` : `Attiva ${p.label}`}
                >
                  {active ? "⬤" : "○"} {p.label}
                </button>
              );
            })}
          </div>
        </div>

        <div className="panel-block">
          <h2>Video disponibili</h2>
          <div className="video-list">
            {videos.length === 0 && <p className="empty">Nessun video configurato</p>}
            {videos.map((v) => {
              const playerBusy = narration?.overlayActive || ["playing", "paused", "loading"].includes(narration?.player?.status);
              return (
                <div className="video-item" key={v._id}>
                  <span className="video-name">{v.name}</span>
                  <button
                    className="btn-sm btn-accent"
                    onClick={() => playVideo(v._id)}
                    disabled={playerBusy}
                    title={playerBusy ? "Ferma il video in riproduzione prima di avviarne un altro" : "Riproduci"}
                  >
                    Riproduci
                  </button>
                </div>
              );
            })}
          </div>
        </div>
        </div>

        <VoiceTestPanel
          lastNumber={
            game?.currentNumber ||
            (game?.extractedNumbers?.length
              ? game.extractedNumbers[game.extractedNumbers.length - 1]
              : null)
          }
        />

        <div className="games-section">
          <Collapsible title="Giochi" defaultOpen={false}>
            <Collapsible title="Colore più presente" defaultOpen={false}>
              <ColorGamePanel ws={ws} gameId={ref} />
            </Collapsible>
            <Collapsible title="Memory a coppie" defaultOpen={false}>
              <MemoryGamePanel ws={ws} gameId={ref} />
            </Collapsible>
            <Collapsible title="Il numero nascosto" defaultOpen={false}>
              <NumberHidePanel ws={ws} gameId={ref} />
            </Collapsible>
            <Collapsible title="Conta e grida" defaultOpen={false}>
              <CountShoutPanel ws={ws} gameId={ref} />
            </Collapsible>
            <Collapsible title="Che numero manca?" defaultOpen={false}>
              <MissingNumberPanel ws={ws} gameId={ref} />
            </Collapsible>
            <Collapsible title="Anagramma" defaultOpen={false}>
              <AnagramPanel ws={ws} gameId={ref} />
            </Collapsible>
            <Collapsible title="Trova l'intruso" defaultOpen={false}>
              <IntruderPanel ws={ws} gameId={ref} />
            </Collapsible>
            <Collapsible title="Parola a categorie" defaultOpen={false}>
              <CategoriesPanel ws={ws} gameId={ref} />
            </Collapsible>
          </Collapsible>
        </div>

        <div className="panel-block">
          <h2>Trigger manuali</h2>
        <div className="trigger-list">
          {manualTriggers.length === 0 && <p className="empty">Nessun trigger manuale</p>}
          {manualTriggers.map((t) => (
            <div className="trigger-item" key={t._id}>
              <div className="trigger-info">
                <span className="trigger-name">{t.name}</span>
                <span className="trigger-phase">({t.phase})</span>
                <span className="trigger-action">{t.actionType}</span>
                {t.fired > 0 && <span className="trigger-fired">x{t.fired}</span>}
              </div>
              <button className="btn-sm btn-accent" onClick={() => fire(t._id)}>
                Attiva
              </button>
            </div>
          ))}
        </div>
      </div>

      <div className="panel-block">
        <h2>Trigger automatici</h2>
        <div className="trigger-list">
          {autoTriggers.length === 0 && <p className="empty">Nessun trigger automatico</p>}
          {autoTriggers.map((t) => (
            <div className="trigger-item" key={t._id}>
              <div className="trigger-info">
                <span className="trigger-name">{t.name}</span>
                <span className="trigger-phase">({t.phase})</span>
                <span className="trigger-action">{t.actionType}</span>
                <span className="trigger-fired">auto</span>
                {t.fired > 0 && <span className="trigger-fired">x{t.fired}</span>}
              </div>
            </div>
          ))}
        </div>
      </div>

      <div className="panel-block">
        <h2>Eventi attivati</h2>
        <div className="fired-log">
          {firedTriggers.length === 0 && <p className="empty">Nessun evento ancora</p>}
          {firedTriggers.map((e, i) => (
            <div className="fired-item" key={i}>
              <span className="fired-name">{e.name || e.actionType}</span>
              <span className="fired-src">[{e.source || "-"}]</span>
            </div>
          ))}
        </div>
      </div>

      <ConfirmModal
        open={confirmClaim}
        title="Reclama vincita"
        message={`Confermi la vincita "${nextWin}"? Registra la vincita e porta la fase a ${
          { ambo: "post-ambo", terno: "post-terno", quaterna: "post-quaterna", cinquina: "post-cinquina", tombola: "finale" }[nextWin] || nextWin
        }.`}
        confirmLabel="Reclama"
        onConfirm={claimWin}
        onCancel={() => setConfirmClaim(false)}
      />
      </div>
      </>
      )}
    </div>
  );
}
