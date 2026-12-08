import { useCallback, useEffect, useState } from "react";
import {
  loadTtsSettings,
  saveTtsSettings,
  TTS_SETTINGS_EVENT,
  TTS_STORAGE_KEY
} from "../utils/speech.js";

// Impostazioni della sintesi vocale condivise in tutta la console regia.
// Si aggiorna sia quando cambia qualcosa nella stessa scheda (evento interno)
// sia quando cambia da un'altra scheda dello stesso browser (storage event).
export function useTtsSettings() {
  const [settings, setSettings] = useState(() => loadTtsSettings());

  useEffect(() => {
    const sync = () => setSettings(loadTtsSettings());
    const onStorage = (event) => {
      if (!event.key || event.key === TTS_STORAGE_KEY) sync();
    };
    window.addEventListener("storage", onStorage);
    window.addEventListener(TTS_SETTINGS_EVENT, sync);
    return () => {
      window.removeEventListener("storage", onStorage);
      window.removeEventListener(TTS_SETTINGS_EVENT, sync);
    };
  }, []);

  const update = useCallback((patch) => {
    // Legge/scrive localStorage fuori dall'updater di React (l'updater deve
    // restare puro): evita doppie scritture in StrictMode.
    const next = saveTtsSettings({ ...loadTtsSettings(), ...patch });
    setSettings(next);
  }, []);

  return [settings, update];
}
