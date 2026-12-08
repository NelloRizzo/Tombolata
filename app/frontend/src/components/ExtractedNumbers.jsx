import { smorfiaFor } from "../utils/smorfia.js";

// Lista degli estratti. `showSmorfia` aggiunge, sotto ogni numero, il nome
// della smorfia in napoletano e in italiano (usata dal presentatore; il
// tabellone pubblico la lascia disattivata).
export default function ExtractedNumbers({ numbers = [], last, showSmorfia = false }) {
  const recent = [...numbers].reverse();

  return (
    <div className="extracted-numbers">
      <h2>Numeri estratti ({numbers.length})</h2>
      <div className="extracted-list">
        {recent.length === 0 ? (
          <p className="empty">Nessun numero ancora</p>
        ) : (
          recent.map((num, i) => {
            const smorfia = showSmorfia ? smorfiaFor(num) : null;
            return (
              <div
                key={num}
                className={`extracted-item ${num === last ? "last" : ""} ${
                  showSmorfia ? "with-smorfia" : ""
                }`}
              >
                <span className="extracted-order">{numbers.length - i}</span>
                <span className="extracted-num">{num}</span>
                {smorfia && (
                  <span className="extracted-smorfia">
                    <span className="extracted-smorfia-nap">{smorfia.nap}</span>
                    <span className="extracted-smorfia-it">{smorfia.it}</span>
                  </span>
                )}
              </div>
            );
          })
        )}
      </div>
    </div>
  );
}
