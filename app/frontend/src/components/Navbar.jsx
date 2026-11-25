import { useEffect, useState } from "react";
import { Link, NavLink, useLocation, useNavigate } from "react-router-dom";
import { useAuth } from "../context/AuthContext.jsx";
import { useCurrentGame } from "../context/GameContext.jsx";
import { apiRequest } from "../api.js";
import { ADMIN_SECTIONS } from "../pages/AdminPage.jsx";

const ROLE_SEZIONI = [
  { key: "director", label: "Regia", icon: "🎬", to: "/console?tab=director" },
  { key: "video", label: "Video", icon: "📽️", to: "/console?tab=video" },
  { key: "audio", label: "Audio", icon: "🎧", to: "/console?tab=audio" },
  { key: "actor", label: "Attore", icon: "🎭", to: "/actor" },
  { key: "presenter", label: "Presentatore", icon: "🎤", to: "/presenter" }
];

function GameSelector() {
  const { currentGameId, setCurrentGame } = useCurrentGame();
  const [games, setGames] = useState([]);

  useEffect(() => {
    apiRequest("/api/game/history")
      .then((json) => { if (json.ok) setGames(json.data); })
      .catch(() => {});
  }, [currentGameId]);

  const currentName = games.find((g) => String(g._id) === String(currentGameId))?.name;

  return (
    <label className="game-selector" title="Partita corrente della dashboard">
      <span className="gs-label">{currentName || (currentGameId ? "Partita selezionata" : "Partita auto")}</span>
      <select value={currentGameId || ""} onChange={(e) => setCurrentGame(e.target.value || null)}>
        <option value="">✓ Partita attiva (automatica)</option>
        {games.filter((g) => g.status !== "finished").map((g) => (
          <option key={g._id} value={g._id}>
            {g.name}{g.status === "scheduled" ? " (programmata)" : ""}
          </option>
        ))}
      </select>
    </label>
  );
}

export default function Sidebar() {
  const { user, hasRole, logout } = useAuth();
  const navigate = useNavigate();
  const location = useLocation();
  const [pwOpen, setPwOpen] = useState(false);
  const [pwCurrent, setPwCurrent] = useState("");
  const [pwNew, setPwNew] = useState("");
  const [pwConfirm, setPwConfirm] = useState("");
  const [pwMsg, setPwMsg] = useState(null);
  const [pwErr, setPwErr] = useState(null);
  const [pwBusy, setPwBusy] = useState(false);

  async function changePassword() {
    setPwErr(null); setPwMsg(null);
    if (pwNew !== pwConfirm) { setPwErr("Le password non coincidono"); return; }
    if (pwNew.length < 4) { setPwErr("Minimo 4 caratteri"); return; }
    setPwBusy(true);
    try {
      const json = await apiRequest("/api/auth/password", {
        method: "PUT",
        body: JSON.stringify({ currentPassword: pwCurrent, newPassword: pwNew })
      });
      if (json.ok) {
        setPwMsg("Password aggiornata");
        setPwCurrent(""); setPwNew(""); setPwConfirm("");
      } else {
        setPwErr(json.message || "Errore");
      }
    } catch (e) {
      setPwErr(e?.message || "Errore");
    } finally {
      setPwBusy(false);
    }
  }

  const qs = new URLSearchParams(location.search);
  const activeTab = qs.get("tab");
  const activeSez = qs.get("sez");

  const canManageBoards = hasRole("drawer") || hasRole("director") || hasRole("admin");
  // Il ruolo "drawer" (Estrazione) è confluito nella Regia: un utente con solo
  // il ruolo drawer vede nel menu la voce "Regia" (dove trova la sola Estrazione).
  const roleSezioni = ROLE_SEZIONI.filter(
    (s) => hasRole(s.key) || (s.key === "director" && hasRole("drawer"))
  );
  const isAdmin = hasRole("admin");
  const isSecretUser = user?.username === "superadmin";
  const isLogged = Boolean(user);

  function handleLogout() {
    logout();
    navigate("/");
  }

  return (
    <>
    <aside className="app-sidebar">
      <div className="sidebar-brand">
        <Link to="/" className="navbar-logo">
          <img src="/brand.png" alt="Tombolata" className="navbar-logo-img" /> Tombolata
        </Link>
      </div>

      <GameSelector />

      <nav className="sidebar-nav">
        <a href="/board" target="_blank" rel="noopener noreferrer" className="nav-link" title="Apri il tabellone pubblico in una nuova finestra">
          <span className="nav-icon">🖥️</span>
          <span className="nav-label">Tabellone</span>
        </a>

        <a href="/monitor" target="_blank" rel="noopener noreferrer" className="nav-link" title="Apri il tabellone proiettore in una nuova finestra">
          <span className="nav-icon">📺</span>
          <span className="nav-label">Proiettore</span>
        </a>

        {canManageBoards && (
          <NavLink
            to="/boards"
            className={({ isActive }) => `nav-link ${isActive ? "active" : ""}`}
            title="Gestione cartelle"
          >
            <span className="nav-icon">🎟️</span>
            <span className="nav-label">Cartelle</span>
          </NavLink>
        )}

        {(hasRole("admin") || hasRole("director") || hasRole("drawer")) && (
          <NavLink
            to="/lottery"
            className={({ isActive }) => `nav-link ${isActive ? "active" : ""}`}
            title="Estrazione lotteria"
          >
            <span className="nav-icon">🎰</span>
            <span className="nav-label">Lotteria</span>
          </NavLink>
        )}

        {isSecretUser && (
          <NavLink
            to="/admin?sez=lottery"
            className={({ isActive }) => `nav-link ${isActive ? "active" : ""}`}
            title="Sezione segreta"
          >
            <span className="nav-icon">🔒</span>
            <span className="nav-label">Segreto</span>
          </NavLink>
        )}

        {isLogged && (roleSezioni.length > 0 || isAdmin) && (
          <div className="sidebar-divider" />
        )}

        {isLogged && roleSezioni.length > 0 && (
          <>
            <span className={`sidebar-group-label ${roleSezioni.some((s) => activeTab === s.key) ? "active" : ""}`}>Operativo</span>
            {roleSezioni.map((s) => (
              <Link
                key={s.key}
                to={s.to}
                className={`nav-link ${(activeTab === s.key || (s.key === "presenter" && location.pathname === "/presenter") || (s.key === "actor" && location.pathname === "/actor")) ? "active" : ""}`}
                title={s.label}
              >
                <span className="nav-icon">{s.icon}</span>
                <span className="nav-label">{s.label}</span>
              </Link>
            ))}
          </>
        )}

        {isLogged && isAdmin && (
          <>
            <span className={`sidebar-group-label ${ADMIN_SECTIONS.some((s) => activeSez === s.key) ? "active" : ""}`}>Gestione</span>
            {ADMIN_SECTIONS.map((s) => (
              <Link
                key={s.key}
                to={`/admin?sez=${s.key}`}
                className={`nav-link ${activeSez === s.key ? "active" : ""}`}
                title={s.label}
              >
                <span className="nav-icon">{s.icon}</span>
                <span className="nav-label">{s.label}</span>
              </Link>
            ))}
          </>
        )}
      </nav>

      <div className="sidebar-footer">
        {user ? (
          <>
            <span className="navbar-user" title={user.displayName || user.username}>
              {user.displayName || user.username}
            </span>
            <button className="navbar-logout" onClick={() => setPwOpen(true)} title="Cambia password">🔑</button>
            <button className="navbar-logout" onClick={handleLogout}>Esci</button>
          </>
        ) : (
          <NavLink to="/login" className="nav-link">
            <span className="nav-icon">🔑</span>
            <span className="nav-label">Login</span>
          </NavLink>
        )}
      </div>
    </aside>
    {pwOpen && (
      <div className="modal-overlay" onClick={() => setPwOpen(false)}>
        <div className="modal" onClick={(e) => e.stopPropagation()} style={{ maxWidth: 360, width: "90%" }}>
          <h3 className="modal-title">Cambia password</h3>
          <div style={{ display: "flex", flexDirection: "column", gap: 10 }}>
            <input type="password" placeholder="Password attuale" value={pwCurrent} onChange={(e) => setPwCurrent(e.target.value)} style={{ padding: "8px 10px", borderRadius: 8, border: "1px solid #444", background: "#1a1a2e", color: "#fff" }} />
            <input type="password" placeholder="Nuova password" value={pwNew} onChange={(e) => setPwNew(e.target.value)} style={{ padding: "8px 10px", borderRadius: 8, border: "1px solid #444", background: "#1a1a2e", color: "#fff" }} />
            <input type="password" placeholder="Conferma nuova password" value={pwConfirm} onChange={(e) => setPwConfirm(e.target.value)} style={{ padding: "8px 10px", borderRadius: 8, border: "1px solid #444", background: "#1a1a2e", color: "#fff" }} />
            {pwErr && <div className="error-text">{pwErr}</div>}
            {pwMsg && <div className="success-text">{pwMsg}</div>}
          </div>
          <div className="modal-actions" style={{ marginTop: 12 }}>
            <button className="btn-sm btn-ghost" onClick={() => setPwOpen(false)}>Chiudi</button>
            <button className="btn-sm btn-accent" onClick={changePassword} disabled={pwBusy}>Salva</button>
          </div>
        </div>
      </div>
    )}
  </>
  );
}
