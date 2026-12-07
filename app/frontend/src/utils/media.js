import { apiUrl } from "../hooks/useWebSocket.js";

// Risolve una sorgente media in un URL assoluto.
//
// - URL assoluti (http/https/blob/data) restano invariati.
// - I file caricati dal pannello finiscono in "/uploads/..." e vengono serviti
//   dal BACKEND, non dal frontend: se li si mette "grezzi" in un <video src>,
//   il browser li cerca sull'host del frontend (in dev porta 5173) e fallisce.
// - Gli altri path relativi (es. "/sounds/win/..." dalla cartella public del
//   frontend) restano così come sono.
export function mediaUrl(source) {
  if (!source) return "";
  const s = String(source).trim();
  if (/^(https?:|blob:|data:)/i.test(s)) return s;
  const cleaned = s.replace(/^\.?\//, "");
  if (cleaned.startsWith("uploads/")) return apiUrl(`/${cleaned}`);
  return s;
}
