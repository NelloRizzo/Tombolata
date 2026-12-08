import { useState } from "react";
import { smorfiaFor } from "../utils/smorfia.js";
import {
  isSpeechSupported,
  speakText,
  stopSpeech,
  announceNumber
} from "../utils/speech.js";
import { useTtsSettings } from "../hooks/useTtsSettings.js";

const LANG_OPTIONS = [
  { value: "it", label: "Italiano" },
  { value: "nap", label: "Napoletano" },
  { value: "random", label: "Casuale" }
];

// Pannello di regia: il regista scrive un numero (1-90) e vede subito la
// smorfia napoletana e la traduzione italiana. Da qui si abilitano gli annunci
// vocali automatici (solo console regia, mai tabellone/monitor) e si sceglie
// se leggere la smorfia e in quale lingua.
export default function VoiceTestPanel({ lastNumber = null }) {
  const [value, setValue] = useState(lastNumber ? String(lastNumber) : "");
  const [settings, updateSettings] = useTtsSettings();
  const supported = isSpeechSupported();

  const number = Number(value);
  const valid = value !== "" && Number.isInteger(number) && number >= 1 && number <= 90;
  const smorfia = valid ? smorfiaFor(number) : null;
  const outOfRange = value !== "" && !valid;

  function testAnnouncement(event) {
    event?.preventDefault();
    if (!smorfia) return;
    announceNumber(number, { smorfia: settings.smorfia, lang: settings.lang });
  }

  return (
    <div className="panel-block smorfia-test">
      <h2>Smorfia e sintesi vocale</h2>
      <p className="panel-note">
        Gli annunci automatici partono da questa console, non dal
        tabellone/monitor. Scrivi un numero da 1 a 90 per vedere la smorfia in
        napoletano e in italiano; i pulsanti provano la voce del browser.
      </p>

      <div className="tts-toggles">
        <button
          type="button"
          className={`tts-switch ${settings.enabled ? "on" : ""}`}
          onClick={() => updateSettings({ enabled: !settings.enabled })}
          aria-pressed={settings.enabled}
          title="Attiva/disattiva l'annuncio vocale automatico degli estratti da questa console"
        >
          <span className="tts-switch-dot" />
          Annuncio vocale {settings.enabled ? "attivo" : "spento"}
        </button>
        <button
          type="button"
          className={`tts-switch ${settings.smorfia ? "on" : ""}`}
          onClick={() => updateSettings({ smorfia: !settings.smorfia })}
          aria-pressed={settings.smorfia}
          title="Se attivo, dopo il numero viene letta anche la smorfia"
        >
          <span className="tts-switch-dot" />
          Leggi smorfia {settings.smorfia ? "sì" : "no"}
        </button>
      </div>

      <div className="tts-lang" role="group" aria-label="Lingua della smorfia">
        <span className="tts-lang-label">Lingua smorfia</span>
        <div className="tts-lang-options">
          {LANG_OPTIONS.map((opt) => (
            <button
              key={opt.value}
              type="button"
              className={`tts-lang-btn ${settings.lang === opt.value ? "active" : ""}`}
              onClick={() => updateSettings({ lang: opt.value })}
              aria-pressed={settings.lang === opt.value}
              disabled={!settings.smorfia}
              title={
                settings.smorfia
                  ? `Leggi la smorfia in ${opt.label.toLowerCase()}`
                  : "Attiva prima «Leggi smorfia»"
              }
            >
              {opt.label}
            </button>
          ))}
        </div>
      </div>

      <form className="smorfia-form" onSubmit={testAnnouncement}>
        <label htmlFor="smorfia-number">Numero</label>
        <div className="smorfia-form-controls">
          <input
            id="smorfia-number"
            type="number"
            min="1"
            max="90"
            inputMode="numeric"
            placeholder="1–90"
            value={value}
            onChange={(e) => setValue(e.target.value)}
          />
          {lastNumber && String(lastNumber) !== value && (
            <button
              type="button"
              className="btn-sm"
              onClick={() => setValue(String(lastNumber))}
              title="Usa l'ultimo numero estratto"
            >
              Ultimo estratto · {lastNumber}
            </button>
          )}
          <button
            type="submit"
            className="btn-sm btn-accent"
            disabled={!supported || !smorfia}
            title={
              supported
                ? "Pronuncia numero e smorfia con le impostazioni scelte"
                : "Sintesi vocale non supportata"
            }
          >
            🔊 Prova voce
          </button>
          <button
            type="button"
            className="btn-sm"
            onClick={stopSpeech}
            title="Interrompe la voce"
          >
            ⏹ Ferma
          </button>
        </div>
      </form>

      {outOfRange && (
        <p className="smorfia-error">Inserisci un numero intero tra 1 e 90.</p>
      )}
      {!supported && (
        <p className="smorfia-warn">
          La sintesi vocale non è disponibile in questo browser.
        </p>
      )}

      {smorfia && (
        <div className="smorfia-result">
          <div className="smorfia-line">
            <span className="smorfia-tag">Napoletano</span>
            <span className="smorfia-nap">{smorfia.nap}</span>
          </div>
          {smorfia.say && smorfia.say !== smorfia.nap && (
            <div className="smorfia-line">
              <span className="smorfia-tag">Pronuncia</span>
              <span className="smorfia-say">{smorfia.say}</span>
            </div>
          )}
          <div className="smorfia-line">
            <span className="smorfia-tag">Italiano</span>
            <span className="smorfia-it">{smorfia.it}</span>
          </div>
          <div className="smorfia-actions">
            <button
              type="button"
              className="btn-sm"
              disabled={!supported}
              onClick={() =>
                speakText(`Numero ${number}. ${smorfia.say || smorfia.nap}.`)
              }
            >
              🔊 Napoletano
            </button>
            <button
              type="button"
              className="btn-sm"
              disabled={!supported}
              onClick={() => speakText(`Numero ${number}. ${smorfia.it}.`)}
            >
              🔊 Italiano
            </button>
          </div>
        </div>
      )}
    </div>
  );
}
