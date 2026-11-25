import { useRef, useState } from "react";
import { apiRequest, authHeaders } from "../api.js";
import { apiUrl } from "../hooks/useWebSocket.js";

function downloadJson(filename, obj) {
  const blob = new Blob([JSON.stringify(obj, null, 2)], { type: "application/json" });
  const url = URL.createObjectURL(blob);
  const a = document.createElement("a");
  a.href = url;
  a.download = filename;
  a.click();
  URL.revokeObjectURL(url);
}

export default function BackupPanel() {
  const [msg, setMsg] = useState(null);
  const [err, setErr] = useState(null);
  const [busy, setBusy] = useState(false);
  const cardsFileRef = useRef(null);
  const lotteryFileRef = useRef(null);

  async function exportCards() {
    setBusy(true); setMsg(null); setErr(null);
    try {
      const res = await fetch(apiUrl("/api/cards/export"), { headers: authHeaders() });
      const json = await res.json();
      if (!json.ok) throw new Error(json.message || "Errore export");
      downloadJson("cartelle-backup.json", json.data);
      setMsg("Cartelle esportate");
    } catch (e) { setErr(e?.message || String(e)); }
    finally { setBusy(false); }
  }

  async function importCards(file) {
    if (!file) return;
    setBusy(true); setMsg(null); setErr(null);
    try {
      const text = await file.text();
      const parsed = JSON.parse(text);
      const cards = Array.isArray(parsed) ? parsed : (parsed?.data || parsed?.cards || []);
      const json = await apiRequest("/api/cards/import-json", {
        method: "POST",
        body: JSON.stringify({ cards })
      });
      if (!json.ok) throw new Error(json.message || "Errore import");
      setMsg(`Cartelle importate: ${JSON.stringify(json.summary)}`);
    } catch (e) { setErr(e?.message || String(e)); }
    finally { setBusy(false); if (cardsFileRef.current) cardsFileRef.current.value = ""; }
  }

  async function exportLottery() {
    setBusy(true); setMsg(null); setErr(null);
    try {
      const res = await fetch(apiUrl("/api/lottery/export"), { headers: authHeaders() });
      const json = await res.json();
      if (!json.ok) throw new Error(json.message || "Errore export");
      downloadJson("lotteria-backup.json", json.data);
      setMsg("Lotteria esportata");
    } catch (e) { setErr(e?.message || String(e)); }
    finally { setBusy(false); }
  }

  async function importLottery(file) {
    if (!file) return;
    setBusy(true); setMsg(null); setErr(null);
    try {
      const text = await file.text();
      const parsed = JSON.parse(text);
      const data = parsed?.data || parsed;
      const json = await apiRequest("/api/lottery/import", {
        method: "POST",
        body: JSON.stringify({ data })
      });
      if (!json.ok) throw new Error(json.message || "Errore import");
      setMsg(`Lotteria importata: ${JSON.stringify(json.summary)}`);
    } catch (e) { setErr(e?.message || String(e)); }
    finally { setBusy(false); if (lotteryFileRef.current) lotteryFileRef.current.value = ""; }
  }

  return (
    <div className="admin-section">
      <div className="admin-form">
        <h3>Backup — Cartelle</h3>
        <div style={{ display: "flex", gap: 8, flexWrap: "wrap" }}>
          <button className="btn-sm btn-accent" onClick={exportCards} disabled={busy}>Esporta cartelle (JSON)</button>
          <label className="btn-sm btn-ghost" style={{ cursor: "pointer" }}>
            Importa cartelle (JSON)
            <input ref={cardsFileRef} type="file" accept="application/json" style={{ display: "none" }} onChange={(e) => importCards(e.target.files?.[0])} />
          </label>
        </div>
      </div>
      <div className="admin-form">
        <h3>Backup — Lotteria</h3>
        <div style={{ display: "flex", gap: 8, flexWrap: "wrap" }}>
          <button className="btn-sm btn-accent" onClick={exportLottery} disabled={busy}>Esporta lotteria (JSON)</button>
          <label className="btn-sm btn-ghost" style={{ cursor: "pointer" }}>
            Importa lotteria (JSON)
            <input ref={lotteryFileRef} type="file" accept="application/json" style={{ display: "none" }} onChange={(e) => importLottery(e.target.files?.[0])} />
          </label>
        </div>
      </div>
      {err && <div className="error-text">{err}</div>}
      {msg && <div className="success-text">{msg}</div>}
    </div>
  );
}