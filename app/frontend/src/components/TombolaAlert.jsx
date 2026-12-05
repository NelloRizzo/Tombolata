import { useMemo } from "react";
import { boardLabel, boardMissingNumbers } from "../utils/gameLogic.js";

// Soglia: "mancano meno di 3 numeri" → 0, 1 o 2 numeri mancanti.
const MISSING_THRESHOLD = 3;

// Alert della console regia: mostra le cartelle a cui mancano meno di 3 numeri
// per fare tombola. La procedura si attiva automaticamente subito dopo la
// riscossione della cinquina (wonTypes include "cinquina"), cosi' il controllo
// resta leggero durante l'estrazione pre-tombola.
export default function TombolaAlert({ game }) {
  const cinquinaClaimed = (game?.wonTypes || []).includes("cinquina");
  const boards = game?.boards || [];
  const extracted = game?.extractedNumbers || [];

  const near = useMemo(() => {
    if (!cinquinaClaimed) return [];
    return boards
      .map((board, index) => ({ board, index, missing: boardMissingNumbers(board, extracted) }))
      .filter((b) => b.missing.length < MISSING_THRESHOLD)
      .sort(
        (a, b) =>
          a.missing.length - b.missing.length ||
          (a.board.boardNumber || 0) - (b.board.boardNumber || 0)
      );
  }, [boards, extracted, cinquinaClaimed]);

  // Prima della cinquina non facciamo nulla (procedura non ancora attiva).
  if (!cinquinaClaimed) return null;

  if (near.length === 0) {
    return (
      <div className="tombola-alert ok">
        <span className="ta-title">Tombola</span>
        <span className="ta-sub">Nessuna cartella sotto i 3 numeri mancanti.</span>
      </div>
    );
  }

  const tombolas = near.filter((n) => n.missing.length === 0);
  const warnings = near.filter((n) => n.missing.length > 0);

  return (
    <div className="tombola-alert warn" role="alert">
      <div className="ta-head">
        <span className="ta-title">⚠ Tombola vicina</span>
        <span className="ta-count">
          {near.length} {near.length === 1 ? "cartella" : "cartelle"} sotto i 3 numeri mancanti
        </span>
      </div>
      <ul className="ta-list">
        {tombolas.map(({ board, index }) => (
          <li key={`tombola-${index}`} className="ta-item ta-tombola">
            <span className="ta-name">{boardLabel(board, `Cartella ${index + 1}`)}</span>
            <span className="ta-miss">TOMBOLA!</span>
          </li>
        ))}
        {warnings.map(({ board, index, missing }) => (
          <li key={`near-${index}`} className="ta-item">
            <span className="ta-name">{boardLabel(board, `Cartella ${index + 1}`)}</span>
            <span className="ta-miss">
              {missing.length === 1 ? "manca 1" : `mancano ${missing.length}`}:{" "}
              <strong>{missing.join(", ")}</strong>
            </span>
          </li>
        ))}
      </ul>
    </div>
  );
}
