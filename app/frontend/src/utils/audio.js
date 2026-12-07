import { WIN_FILES, LOST_FILES } from "../soundFiles.js";
import { mediaUrl } from "./media.js";

let ctx = null;
let enabled = true;
let unlocked = false;

// Il browser blocca AudioContext finché non c'è un gesto utente.
// Sblocchiamo al primo pointer/keydown/touchstart per evitare warning e
// per poter riprodurre i suoni dopo l'interazione.
export function unlockAudio() {
  if (unlocked || typeof window === "undefined") return;
  unlocked = true;
  try {
    const Ctx = window.AudioContext || window.webkitAudioContext;
    if (Ctx) {
      if (!ctx) ctx = new Ctx();
      if (ctx.state === "suspended") ctx.resume().catch(() => {});
    }
  } catch {}
  window.removeEventListener("pointerdown", unlockAudio);
  window.removeEventListener("keydown", unlockAudio);
  window.removeEventListener("touchstart", unlockAudio);
}

if (typeof window !== "undefined") {
  window.addEventListener("pointerdown", unlockAudio);
  window.addEventListener("keydown", unlockAudio);
  window.addEventListener("touchstart", unlockAudio);
}

// Effetti sonori: file audio in public/sounds (win/, lost/). playWin/playWrong
// prelevano a caso uno dei file della rispettiva cartella, con fallback al
// sintetizzatore se la riproduzione del file fallisce.
const audioCache = {};

// Riproduce un file audio via elemento <audio>. Ritorna una promise che
// risolve true se la riproduzione è effettivamente partita, false se fallisce
// (autoplay bloccato, file non caricabile, codec non supportato, ecc.).
function playAudio(url) {
  return new Promise((resolve) => {
    if (!url) return resolve(false);
    let el = audioCache[url];
    if (!el) {
      // Codifica ogni segmento così i nomi con spazi/parentesi funzionano.
      const encoded = /^https?:/i.test(url) ? url : url.split("/").map(encodeURIComponent).join("/");
      el = new Audio(encoded);
      audioCache[url] = el;
    }
    let settled = false;
    const done = (ok) => {
      if (settled) return;
      settled = true;
      resolve(ok);
    };
    el.onerror = () => done(false);
    el.onpause = null;
    el.onended = () => done(true);
    el.currentTime = 0;
    const p = el.play();
    if (p && typeof p.then === "function") {
      p.then(() => done(true)).catch(() => done(false));
    } else {
      done(true);
    }
  });
}

// Sceglie a caso un file dalla lista e prova a riprodurlo.
// Ritorna true se ne ha riprodotto uno, false se nessuno è partito.
async function playRandomFile(files) {
  if (!files || files.length === 0) return false;
  const order = [...files];
  for (let i = order.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1));
    [order[i], order[j]] = [order[j], order[i]];
  }
  for (const url of order) {
    if (await playAudio(url)) return true;
  }
  return false;
}

function getCtx() {
  if (!unlocked) return null;
  if (!ctx) {
    const Ctx = window.AudioContext || window.webkitAudioContext;
    if (!Ctx) return null;
    try { ctx = new Ctx(); } catch { return null; }
  }
  if (ctx.state === "suspended") ctx.resume().catch(() => {});
  return ctx;
}

export function setSoundEnabled(value) {
  enabled = value;
}

export function isSoundEnabled() {
  return enabled;
}

function tone(freq, start, duration, type = "sine", gainVal = 0.2) {
  const c = getCtx();
  if (!c) return;
  const osc = c.createOscillator();
  const gain = c.createGain();
  osc.type = type;
  osc.frequency.setValueAtTime(freq, c.currentTime + start);
  gain.gain.setValueAtTime(0.0001, c.currentTime + start);
  gain.gain.exponentialRampToValueAtTime(
    gainVal,
    c.currentTime + start + 0.02
  );
  gain.gain.exponentialRampToValueAtTime(
    0.0001,
    c.currentTime + start + duration
  );
  osc.connect(gain);
  gain.connect(c.destination);
  osc.start(c.currentTime + start);
  osc.stop(c.currentTime + start + duration + 0.05);
}

export function playExtract() {
  if (!enabled) return;
  const base = 440 + Math.random() * 300;
  tone(base, 0, 0.15, "triangle", 0.3);
  tone(base * 1.5, 0.1, 0.2, "triangle", 0.25);
}

export async function playWin() {
  if (!enabled) return;
  if (await playRandomFile(WIN_FILES)) return;
  const notes = [523.25, 659.25, 783.99, 1046.5];
  notes.forEach((f, i) => {
    tone(f, i * 0.12, 0.25, "sine", 0.3);
  });
}

export async function playTombola() {
  if (!enabled) return;
  if (await playRandomFile(WIN_FILES)) return;
  const notes = [523.25, 587.33, 659.25, 783.99, 880, 1046.5];
  notes.forEach((f, i) => {
    tone(f, i * 0.15, 0.3, "square", 0.2);
  });
  tone(784, 0.15 * notes.length, 0.6, "sine", 0.35);
}

// Suono "vincita sbagliata" / errore: preleva a caso un file dalla cartella
// lost/ (fallback: buzzer sintetizzato).
export async function playWrong() {
  if (!enabled) return;
  if (await playRandomFile(LOST_FILES)) return;
  tone(180, 0, 0.4, "sawtooth", 0.25);
  tone(140, 0.35, 0.5, "sawtooth", 0.25);
}

// Riproduce una definizione di suono generica (synth, sequenza di note o file)
export function playSound(sound) {
  if (!enabled || !sound) return;
  if (sound.kind === "file" && sound.fileUrl) {
    playAudio(mediaUrl(sound.fileUrl));
    return;
  }
  const notes = sound.notes || [];
  if (notes.length > 0) {
    notes.forEach((n, i) => {
      const freq = n.frequency || 440;
      const dur = n.duration || 0.3;
      const type = n.type || "sine";
      const gain = n.gain || 0.25;
      tone(freq, n.delay ?? i * 0.12, dur, type, gain);
    });
    return;
  }
  const synth = sound.synth || {};
  const type = synth.type || "sine";
  const freq = synth.frequency || 440;
  const duration = synth.duration || 1;
  const gain = synth.gain || 0.3;
  tone(freq, 0, duration, type, gain);
}


export function isAudioUnlocked() {
  return unlocked;
}
