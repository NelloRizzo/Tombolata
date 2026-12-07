import { mediaUrl } from "./media.js";

// Precaricamento video per la proiezione.
//
// Il player pubblico crea il <video> solo quando il trigger manda in onda il
// filmato: in quel momento il browser comincia a scaricare e, se la rete non
// tiene il passo, il video si ferma a bufferizzare. Qui invece i filmati
// vengono scaricati in anticipo e tenuti in memoria come Blob URL: quando il
// trigger parte, il player legge dal Blob e non c'è nulla da scaricare.
//
// Note pratiche:
// - il download è una sola volta per pagina (cache di modulo);
// - i Blob restano in RAM finché la pagina è aperta: con 6 clip da poche
//   decine di MB l'occupazione è tranquilla;
// - se il fetch non è possibile (CORS, URL strano, HLS...) il player ricade
//   automaticamente sulla sorgente originale.

const entries = new Map(); // url assoluto -> entry
const listeners = new Set();

const NOTIFY_MIN_MS = 250;
const NOTIFY_MIN_BYTES = 1024 * 1024; // 1 MB

let lastNotifyAt = 0;
let notifyTimer = null;

function buildSnapshot() {
  const list = [...entries.values()].map((e) => ({
    url: e.url,
    status: e.status,
    loaded: e.loaded,
    total: e.total,
    error: e.error
  }));
  return {
    entries: list,
    total: list.length,
    ready: list.filter((e) => e.status === "ready").length,
    loading: list.filter((e) => e.status === "loading").length,
    errors: list.filter((e) => e.status === "error").length,
    loadedBytes: list.reduce((sum, e) => sum + (e.loaded || 0), 0),
    totalBytes: list.reduce((sum, e) => sum + (e.total || 0), 0)
  };
}

function notify(force = false) {
  const now = Date.now();
  if (!force && now - lastNotifyAt < NOTIFY_MIN_MS) {
    if (!notifyTimer) {
      notifyTimer = setTimeout(() => {
        notifyTimer = null;
        notify(true);
      }, NOTIFY_MIN_MS);
    }
    return;
  }
  lastNotifyAt = now;
  const snap = buildSnapshot();
  listeners.forEach((fn) => {
    try {
      fn(snap);
    } catch (e) {
      // un listener rotto non deve bloccare il precaricamento
    }
  });
}

export function getVideoPreloadSnapshot() {
  return buildSnapshot();
}

export function subscribeVideoPreload(fn) {
  listeners.add(fn);
  return () => listeners.delete(fn);
}

// Blob URL del video, se già pronto (altrimenti null).
export function preloadedVideoUrl(source) {
  if (!source) return null;
  const entry = entries.get(mediaUrl(source));
  return entry && entry.status === "ready" ? entry.blobUrl : null;
}

export function videoPreloadStatus(source) {
  if (!source) return { status: "idle", loaded: 0, total: 0, error: null };
  const entry = entries.get(mediaUrl(source));
  if (!entry) return { status: "idle", loaded: 0, total: 0, error: null };
  return {
    status: entry.status,
    loaded: entry.loaded,
    total: entry.total,
    error: entry.error
  };
}

// Scarica un video e lo tiene in memoria. Idempotente: chiamate ripetute
// condividono la stessa promise.
export async function preloadVideo(source, { signal } = {}) {
  const url = mediaUrl(source);
  if (!url) return null;

  const existing = entries.get(url);
  if (existing) {
    if (existing.status === "ready") return existing.blobUrl;
    if (existing.promise) return existing.promise;
  }

  const entry = {
    url,
    status: "loading",
    loaded: 0,
    total: 0,
    error: null,
    blobUrl: null,
    promise: null
  };
  entries.set(url, entry);
  notify(true);

  entry.promise = (async () => {
    const res = await fetch(url, { cache: "force-cache", signal });
    if (!res.ok) throw new Error(`HTTP ${res.status}`);

    entry.total = Number(res.headers.get("content-length")) || 0;
    const type = res.headers.get("content-type") || "";

    const chunks = [];
    let loaded = 0;
    let lastBytes = 0;

    if (res.body && typeof res.body.getReader === "function") {
      const reader = res.body.getReader();
      for (;;) {
        const { done, value } = await reader.read();
        if (done) break;
        if (!value) continue;
        chunks.push(value);
        loaded += value.byteLength;
        entry.loaded = loaded;
        if (loaded - lastBytes >= NOTIFY_MIN_BYTES) {
          lastBytes = loaded;
          notify();
        }
      }
    } else {
      const buf = new Uint8Array(await res.arrayBuffer());
      chunks.push(buf);
      loaded = buf.byteLength;
      entry.loaded = loaded;
    }

    entry.blobUrl = URL.createObjectURL(new Blob(chunks, { type }));
    entry.status = "ready";
    notify(true);
    return entry.blobUrl;
  })().catch((err) => {
    if (err && err.name === "AbortError") {
      entries.delete(url);
    } else {
      entry.status = "error";
      entry.error = err.message || "Errore di caricamento";
    }
    entry.promise = null;
    notify(true);
    throw err;
  });

  return entry.promise;
}

// Ripulisce la cache (es. cambio partita). Non necessario nel flusso normale,
// ma utile per liberare RAM a mano.
export function clearVideoPreloads() {
  entries.forEach((e) => {
    if (e.blobUrl) URL.revokeObjectURL(e.blobUrl);
  });
  entries.clear();
  notify(true);
}
