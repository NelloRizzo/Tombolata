import { useEffect, useRef } from "react";
import { announceNumber, isSpeechSupported, stopSpeech } from "../utils/speech.js";
import { useTtsSettings } from "./useTtsSettings.js";

// Annuncia dalla console regia i nuovi numeri estratti (il tabellone/monitor
// non parla). Si attiva con il toggle "Annuncio vocale" in Regia; il toggle
// "Leggi smorfia" e il tristate della lingua decidono cosa viene letto.
export function useNumberAnnouncements(game) {
  const [settings] = useTtsSettings();
  const prevNumberRef = useRef(null);
  const gameKeyRef = useRef(null);

  useEffect(() => {
    if (!game) return;

    const current = Number(game.currentNumber) || 0;
    const gameKey = game._id ? String(game._id) : null;

    // Primo stato / cambio partita: memorizza il numero corrente senza
    // annunciarlo (evita di "riparlare" dopo un refresh o un cambio partita).
    if (gameKey !== gameKeyRef.current) {
      gameKeyRef.current = gameKey;
      prevNumberRef.current = current || null;
      return;
    }

    if (!current) {
      prevNumberRef.current = null;
      return;
    }

    if (current === prevNumberRef.current) return;
    prevNumberRef.current = current;

    if (!settings.enabled || !isSpeechSupported()) return;

    // 400 ms: lascia finire il breve beep di estrazione della regia.
    announceNumber(current, {
      smorfia: settings.smorfia,
      lang: settings.lang,
      delayMs: 400
    });
  }, [game, settings.enabled, settings.smorfia, settings.lang]);

  // Interrompe la voce quando la console viene chiusa.
  useEffect(() => stopSpeech, []);
}
