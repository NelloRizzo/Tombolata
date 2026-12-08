import { useState } from "react";
import { useSearchParams, Navigate } from "react-router-dom";
import { useAuth } from "../context/AuthContext.jsx";
import { useCurrentGame } from "../context/GameContext.jsx";
import { useGameState } from "../hooks/useGameState.js";
import { useNumberAnnouncements } from "../hooks/useNumberAnnouncements.js";
import DirectorPanel from "../components/DirectorPanel.jsx";
import VideoPanel from "../components/VideoPanel.jsx";
import AudioPanel from "../components/AudioPanel.jsx";
import ActorPanel from "../components/ActorPanel.jsx";
import PresenterPanel from "../components/PresenterPanel.jsx";
import SpectatorPanel from "../components/SpectatorPanel.jsx";

const ROLE_LABELS = {
  admin: "Gestione",
  director: "Regia",
  video: "Video",
  audio: "Audio",
  actor: "Attore",
  presenter: "Presentatore"
};

// Ordine dei tab della console. Il ruolo "drawer" (Estrazione) non è più un
// tab separato: l'estrazione è entrata nella Regia, quindi chi ha il ruolo
// drawer accede al tab "director" (dove vede solo la sezione Estrazione).
const ROLE_ORDER = ["director", "video", "audio", "actor", "presenter"];

export default function ConsoleHome() {
  const { user, hasRole } = useAuth();
  const { currentGameId } = useCurrentGame();
  const ws = useGameState(currentGameId);
  // La voce degli estratti appartiene alla console regia: qui parte l'annuncio,
  // mai sul tabellone/monitor pubblico.
  useNumberAnnouncements(ws.game);
  const [searchParams, setSearchParams] = useSearchParams();
  // Manteniamo un fallback interno per il caso di nessuna query string.
  const [fallbackTab, setFallbackTab] = useState(null);

  const myRoles = ROLE_ORDER.filter(
    (r) => hasRole(r) || (r === "director" && hasRole("drawer"))
  );

  if (myRoles.length === 0) {
    return (
      <div className="console-page">
        <header className="console-header">
          <div className="console-title">
            <h1>Console Tabellone</h1>
            <span className="user-welcome">
              Benvenuto, {user.displayName || user.username}
            </span>
          </div>
        </header>
        <main className="console-main">
          <SpectatorPanel ws={ws} />
        </main>
      </div>
    );
  }

  const queryTab = searchParams.get("tab");
  const requested = queryTab && myRoles.includes(queryTab) ? queryTab : null;
  const activeTab = requested || fallbackTab || myRoles[0];

  // La gestione (admin) ora ha una dashboard dedicata (/admin).
  if (activeTab === "admin") {
    return <Navigate to="/admin" replace />;
  }

  function selectTab(role) {
    if (!myRoles.includes(role)) return;
    setFallbackTab(role);
    setSearchParams({ tab: role });
  }

  return (
    <div className="console-page">
      <header className="console-header">
        <div className="console-title">
          <h1>Console {ROLE_LABELS[activeTab]}</h1>
          <span className="user-welcome">
            Benvenuto, {user.displayName || user.username}
          </span>
        </div>
      </header>

      <main className="console-main">
        {activeTab === "director" && <DirectorPanel ws={ws} gameId={currentGameId} />}
        {activeTab === "video" && <VideoPanel ws={ws} gameId={currentGameId} />}
        {activeTab === "audio" && <AudioPanel ws={ws} gameId={currentGameId} />}
        {activeTab === "actor" && <ActorPanel ws={ws} gameId={currentGameId} />}
        {activeTab === "presenter" && (
          <div className="presenter-inline">
            <PresenterPanel ws={ws} gameId={currentGameId} />
          </div>
        )}
      </main>
    </div>
  );
}
