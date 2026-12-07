import { useState } from "react";
import { apiRequest, getToken } from "../api.js";
import { apiUrl } from "../hooks/useWebSocket.js";

// Input file che carica il media su disco via /api/upload.
// Per file grandi usa lo stream binario (salvataggio diretto su filesystem,
// volume /app/uploads in Docker) evitando il base64/JSON che gonfia la RAM.
// onUploaded(url) viene chiamato quando l'upload riesce.
// resourceType: "video" | "image" | "auto" | "raw".
// mediaType: "videos" | "sounds" (sottocartella upload).
// gameId: partita a cui appartiene il file (sottocartella upload/<gameId>/<mediaType>).
export default function MediaUpload({ label, resourceType = "auto", mediaType = "", gameId = null, onUploaded }) {
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState(null);

  async function handleFile(file) {
    if (!file) return;
    setBusy(true);
    setError(null);
    try {
      // Sopra ~8 MB invia in stream binario (niente base64, niente limite JSON).
      if (file.size > 8 * 1024 * 1024) {
        const token = getToken();
        const headers = {
          "Content-Type": "application/octet-stream",
          "X-Filename": encodeURIComponent(file.name || "upload"),
          "X-Media-Type": mediaType || "",
          "X-Resource-Type": resourceType || "auto"
        };
        if (gameId) headers["X-Game-Id"] = String(gameId);
        if (token) headers.Authorization = `Bearer ${token}`;
        const res = await fetch(apiUrl("/api/upload"), {
          method: "POST",
          headers,
          body: file
        });
        const json = await res.json().catch(() => ({}));
        if (!res.ok || !json.ok) {
          throw new Error(json.message || `Errore ${res.status}`);
        }
        onUploaded(json.data.url);
      } else {
        const reader = new FileReader();
        const base64 = await new Promise((resolve, reject) => {
          reader.onload = () => resolve(reader.result);
          reader.onerror = reject;
          reader.readAsDataURL(file);
        });
        const pure = base64.split(",").pop();
        const json = await apiRequest("/api/upload", {
          method: "POST",
          body: JSON.stringify({ file: pure, resourceType, mediaType, gameId })
        });
        onUploaded(json.data.url);
      }
    } catch (e) {
      setError(e.message);
    } finally {
      setBusy(false);
    }
  }

  return (
    <label className="media-upload">
      <input
        type="file"
        accept={resourceType === "video" ? "video/*" : resourceType === "image" ? "image/*" : "*/*"}
        disabled={busy}
        onChange={(e) => handleFile(e.target.files && e.target.files[0])}
      />
      {busy ? "Caricamento…" : label}
      {error && <span className="media-upload-error">{error}</span>}
    </label>
  );
}
