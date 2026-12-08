import { smorfiaFor } from "./smorfia.js";

// Annunci vocali degli estratti tramite Web Speech API (nessuna dipendenza
// esterna). La voce è quella italiana installata nel browser/sistema.
// Gli annunci automatici partono SOLO dalla console regia: il tabellone e il
// monitor pubblico non parlano.
export const TTS_STORAGE_KEY = "tombolata_tts_settings";
// Evento interno (stessa scheda) per sincronizzare i componenti quando le
// impostazioni cambiano: l'evento "storage" del browser copre solo le altre schede.
export const TTS_SETTINGS_EVENT = "tombolata:tts-settings";

// Lingue disponibili per la lettura della smorfia.
export const TTS_LANGS = ["it", "nap", "random"];

const DEFAULT_SETTINGS = {
  enabled: false,
  smorfia: true,
  lang: "nap"
};

let speakTimer = null;

function normalizeSettings(parsed) {
  return {
    enabled: Boolean(parsed?.enabled),
    smorfia: parsed?.smorfia !== false,
    lang: TTS_LANGS.includes(parsed?.lang) ? parsed.lang : DEFAULT_SETTINGS.lang
  };
}

export function isSpeechSupported() {
  return (
    typeof window !== "undefined" &&
    "speechSynthesis" in window &&
    typeof window.SpeechSynthesisUtterance === "function"
  );
}

export function loadTtsSettings() {
  try {
    const raw = localStorage.getItem(TTS_STORAGE_KEY);
    if (!raw) return { ...DEFAULT_SETTINGS };
    return normalizeSettings(JSON.parse(raw));
  } catch {
    return { ...DEFAULT_SETTINGS };
  }
}

export function saveTtsSettings(settings) {
  const normalized = normalizeSettings(settings);
  try {
    localStorage.setItem(TTS_STORAGE_KEY, JSON.stringify(normalized));
  } catch {
    // localStorage non disponibile: le impostazioni valgono solo per la sessione
  }
  if (typeof window !== "undefined") {
    window.dispatchEvent(new CustomEvent(TTS_SETTINGS_EVENT, { detail: normalized }));
  }
  return normalized;
}

function pickItalianVoice() {
  if (!isSpeechSupported()) return null;
  try {
    const voices = window.speechSynthesis.getVoices() || [];
    const italian = voices.filter((v) => /^it([-_]|$)/i.test(v.lang || ""));
    // Preferisce una voce locale (funziona anche senza rete).
    return italian.find((v) => v.localService) || italian[0] || null;
  } catch {
    return null;
  }
}

// Risolve "random" in una lingua concreta per il singolo annuncio.
function resolveLang(lang) {
  if (lang === "random") return Math.random() < 0.5 ? "nap" : "it";
  return lang === "it" ? "it" : "nap";
}

export function buildAnnouncement(number, { smorfia = true, lang = "nap" } = {}) {
  const n = Number(number);
  if (!Number.isInteger(n) || n < 1 || n > 90) return "";
  if (!smorfia) return `Numero ${n}.`;
  const value = smorfiaFor(n);
  if (!value) return `Numero ${n}.`;
  // In napoletano usa la trascrizione fonetica "say" (più digeribile dal TTS),
  // con fallback al modo di dire originale.
  const text = resolveLang(lang) === "it" ? value.it : value.say || value.nap;
  return text ? `Numero ${n}. ${text}.` : `Numero ${n}.`;
}

function speakNow(text) {
  if (!isSpeechSupported() || !text) return false;
  try {
    const synth = window.speechSynthesis;
    synth.cancel();
    const utterance = new window.SpeechSynthesisUtterance(text);
    utterance.lang = "it-IT";
    utterance.rate = 0.95;
    utterance.pitch = 1;
    const voice = pickItalianVoice();
    if (voice) utterance.voice = voice;
    if (synth.paused) synth.resume();
    synth.speak(utterance);
    return true;
  } catch {
    return false;
  }
}

// Pronuncia un testo libero (usato dai pulsanti di prova in regia).
export function speakText(text) {
  if (speakTimer) {
    clearTimeout(speakTimer);
    speakTimer = null;
  }
  return speakNow(text);
}

// Annuncia un numero. `delayMs` lascia finire il breve suono di estrazione
// prima della voce, evitando che i due audio si sovrappongano.
export function announceNumber(number, { smorfia = true, lang = "nap", delayMs = 0 } = {}) {
  const text = buildAnnouncement(number, { smorfia, lang });
  if (!text) return false;

  if (speakTimer) {
    clearTimeout(speakTimer);
    speakTimer = null;
  }

  if (delayMs > 0) {
    speakTimer = setTimeout(() => {
      speakTimer = null;
      speakNow(text);
    }, delayMs);
    return true;
  }

  return speakNow(text);
}

export function stopSpeech() {
  if (speakTimer) {
    clearTimeout(speakTimer);
    speakTimer = null;
  }
  if (!isSpeechSupported()) return;
  try {
    window.speechSynthesis.cancel();
  } catch {
    // ignora
  }
}
