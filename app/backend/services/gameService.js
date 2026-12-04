import Game from "../models/Game.js";
import Card from "../models/Card.js";
import { cardLabel } from "./tombolataCardsXml.js";

const WIN_DEFS = [
  { type: "ambo", count: 2 },
  { type: "terno", count: 3 },
  { type: "quaterna", count: 4 },
  { type: "cinquina", count: 5 },
  { type: "tombola", count: 15 }
];

export async function startNewGame({ name, description, scheduledAt } = {}) {
  const scheduled = Boolean(scheduledAt);
  const game = new Game({
    status: scheduled ? "scheduled" : "active",
    name: name || "Tombolata",
    description: description || "",
    scheduledAt: scheduled ? new Date(scheduledAt) : null,
    actors: [],
    assignments: [],
    extractedNumbers: [],
    currentNumber: null,
    extractionCount: 0,
    boards: [],
    wins: [],
    lastWin: null,
    wonTypes: []
  });
  await game.save();
  return game;
}

export async function setActiveGame(id) {
  await Game.updateMany({ status: "active" }, { $set: { status: "finished", finishedAt: new Date() } });
  const game = await Game.findByIdAndUpdate(
    id,
    { status: "active", finishedAt: null },
    { new: true }
  );
  if (!game) throw new Error("Partita non trovata");
  return game;
}

export async function updateGame(id, patch = {}) {
  const game = await Game.findById(id);
  if (!game) throw new Error("Partita non trovata");
  if (patch.name !== undefined) game.name = (patch.name || "").trim() || game.name;
  if (patch.description !== undefined) game.description = patch.description || "";
  if (patch.scheduledAt !== undefined) {
    game.scheduledAt = patch.scheduledAt ? new Date(patch.scheduledAt) : null;
    if (!patch.scheduledAt && game.status === "scheduled") game.status = "active";
  }
  await game.save();
  return game;
}

export async function getActiveGame() {
  return Game.findOne({ status: "active" }).sort({ startedAt: -1 });
}

export async function getAllGames(limit = 100) {
  return Game.find({}).sort({ startedAt: -1 }).limit(limit);
}

// Programma pubblico per la home:
// - active: la partita aperta in questo momento
// - upcoming: le partite programmate per oggi (o senza data)
// - future: le partite programmate per date successive
export async function getGameProgram() {
  const games = await Game.find({ status: { $in: ["active", "scheduled"] } })
    .sort({ scheduledAt: 1, startedAt: -1 });

  const now = new Date();
  const endOfToday = new Date(now.getFullYear(), now.getMonth(), now.getDate(), 23, 59, 59, 999);

  const active = games.filter((g) => g.status === "active");
  const upcoming = games.filter(
    (g) => g.status === "scheduled" && (!g.scheduledAt || g.scheduledAt <= endOfToday)
  );
  const future = games.filter(
    (g) => g.status === "scheduled" && g.scheduledAt && g.scheduledAt > endOfToday
  );

  return { active, upcoming, future };
}

function allBoardNumbers(board) {
  return board.rows.flat().filter((n) => n != null);
}

// Verifica se una cartella fa una determinata vincita
export function checkBoardWin(board, extracted, type) {
  const def = WIN_DEFS.find((d) => d.type === type);
  if (!def) return null;

  const boardNumbers = allBoardNumbers(board);
  const extractedSet = new Set(extracted);

  if (type === "tombola") {
    return boardNumbers.every((n) => extractedSet.has(n));
  }

  // ambo, terno, quaterna, cinquina: devono comparire in una stessa RIGA
  for (const row of board.rows) {
    const matched = row.filter((n) => extractedSet.has(n));
    if (matched.length === def.count) return matched;
  }
  return null;
}

// Trova la vincita progressiva per una cartella dato il numero di estratti
// (la vincita più alta non ancora assegnata che la cartella ha raggiunto)
export function findHighestWin(board, extracted, alreadyWon) {
  const extractedSet = new Set(extracted);

  // Tombola: tutti i 15 numeri della cartella estratti
  if (!alreadyWon.includes("tombola")) {
    const all = allBoardNumbers(board);
    if (all.every((n) => extractedSet.has(n))) return "tombola";
  }

  // vincite di riga in ordine decrescente
  for (let i = WIN_DEFS.length - 2; i >= 0; i--) {
    const def = WIN_DEFS[i];
    if (alreadyWon.includes(def.type)) continue;
    if (checkBoardWin(board, extracted, def.type)) return def.type;
  }
  return null;
}

export async function addBoard(gameId, playerName, rows, boardNumber) {
  if (!rows || rows.length !== 3 || rows.some((r) => r.length !== 5)) {
    throw new Error("La cartella deve avere 3 righe da 5 numeri");
  }
  const flat = rows.flat();
  const unique = new Set(flat);
  if (unique.size !== flat.length) {
    throw new Error("I numeri della cartella non devono ripetersi");
  }
  if (flat.some((n) => n < 1 || n > 90)) {
    throw new Error("I numeri devono essere tra 1 e 90");
  }

  const game = await Game.findById(gameId);
  if (!game) throw new Error("Partita non trovata");

  game.boards.push({ playerName, rows, boardNumber: boardNumber ?? null });
  await game.save();
  return game;
}

export async function removeBoard(gameId, boardIndex) {
  const game = await Game.findById(gameId);
  if (!game) throw new Error("Partita non trovata");
  game.boards.splice(boardIndex, 1);
  await game.save();
  return game;
}

// Mette in gioco cartelle dell'archivio globale (slegate dalle partite):
// le copia nelle boards della partita con riferimento cardId, evitando
// di aggiungere due volte la stessa cartella.
// - cardIds: lista di id da giocare
// - all: true → tutte le cartelle dell'archivio
export async function addBoardsFromCards(gameId, { cardIds, all } = {}) {
  const game = await Game.findById(gameId);
  if (!game) throw new Error("Partita non trovata");

  let cards = [];
  if (all) {
    cards = await Card.find({}).sort({ boardNumber: 1 });
  } else if (Array.isArray(cardIds) && cardIds.length > 0) {
    cards = await Card.find({ _id: { $in: cardIds } }).sort({ boardNumber: 1 });
  } else {
    throw new Error("Seleziona almeno una cartella dall'archivio");
  }

  const inGame = new Set(
    game.boards.map((b) => (b.cardId ? String(b.cardId) : null)).filter(Boolean)
  );
  const toAdd = [];
  let alreadyInGame = 0;
  for (const c of cards) {
    if (inGame.has(String(c._id))) {
      alreadyInGame++;
      continue;
    }
    toAdd.push({
      cardId: c._id,
      playerName: "",
      title: c.title,
      setNumber: c.setNumber,
      cardNumber: c.cardNumber,
      boardNumber: c.boardNumber,
      rows: c.rows
    });
  }

  if (toAdd.length > 0) {
    game.boards.push(...toAdd);
    await game.save();
  }

  return {
    game,
    summary: { requested: cards.length, added: toAdd.length, skipped: alreadyInGame }
  };
}

// Esclude dal gioco le cartelle selezionate: rimuove dalle boards della partita
// le cartelle dell'archivio (per cardId) indicate in cardIds.
export async function removeBoardsByCards(gameId, cardIds = []) {
  const game = await Game.findById(gameId);
  if (!game) throw new Error("Partita non trovata");

  const want = new Set(cardIds.map((c) => String(c)));
  let removed = 0;
  if (Array.isArray(cardIds) && cardIds.length > 0) {
    game.boards = game.boards.filter((b) => {
      if (b.cardId && want.has(String(b.cardId))) {
        removed++;
        return false;
      }
      return true;
    });
    await game.save();
  }
  return { game, summary: { removed } };
}

// Estrae un numero. Se `forcedNumber` è valorizzato, estrae quel numero
// specifico (estrazione manuale dalla regia); altrimenti ne sceglie uno a caso
// tra quelli ancora in gioco.
export async function extractNumber(gameId, forcedNumber = null) {
  const target = gameId || (await getActiveGame())?._id;
  const game = target ? await Game.findById(target) : null;
  if (!game) throw new Error("Nessuna partita attiva. Creane una prima di estrarre.");

  if (game.extractedNumbers.length >= 90) {
    throw new Error("Tutti i 90 numeri sono già stati estratti.");
  }

  let number;
  const isManual = forcedNumber !== undefined && forcedNumber !== null && forcedNumber !== "";
  if (isManual) {
    number = Number(forcedNumber);
    if (!Number.isInteger(number) || number < 1 || number > 90) {
      throw new Error("Numero non valido: scegli un numero intero da 1 a 90.");
    }
    if (game.extractedNumbers.includes(number)) {
      throw new Error(`Il numero ${number} è già stato estratto.`);
    }
  } else {
    const remaining = [];
    for (let i = 1; i <= 90; i++) {
      if (!game.extractedNumbers.includes(i)) remaining.push(i);
    }
    const index = Math.floor(Math.random() * remaining.length);
    number = remaining[index];
  }

  game.extractedNumbers.push(number);
  game.currentNumber = number;
  game.extractionCount = game.extractedNumbers.length;

  // NOTA: la verifica/reclamo delle vincite NON avviene qui. Avviene
  // manualmente via claimWin (POST /api/game/:id/claim-win) dalla console
  // regia, che registra wonTypes/lastWin e porta avanti la fase narrativa.

  await game.save();
  return { game: game.toObject(), newWins: [] };
}

export const WIN_ORDER = ["ambo", "terno", "quaterna", "cinquina", "tombola"];

// Reclama una vincita per la partita (il direttore conferma la vincita raggiunta
// in sala). Registra il tipo in `wonTypes`, aggiorna `lastWin` e ritorna la fase
// narrativa corrispondente (post-ambo → … → finale) da impostare.
export async function claimWin(gameId, winType) {
  const game = gameId ? await Game.findById(gameId) : await getActiveGame();
  if (!game) throw new Error("Partita non trovata");

  const type = WIN_ORDER.includes(winType)
    ? winType
    : WIN_ORDER.find((w) => !game.wonTypes.includes(w));
  if (!type) throw new Error("Tutte le vincite sono già state reclamate");
  if (!game.wonTypes.includes(type)) game.wonTypes.push(type);

  game.lastWin = {
    type,
    playerName: null,
    numbers: [],
    timestamp: new Date()
  };

  const PHASE_BY_WIN = {
    ambo: "post-ambo",
    terno: "post-terno",
    quaterna: "post-quaterna",
    cinquina: "post-cinquina",
    tombola: "finale"
  };

  await game.save();
  return { game: game.toObject(), phase: PHASE_BY_WIN[type] ?? null };
}

export async function resetGame(id) {
  const game = await Game.findById(id);
  if (!game) throw new Error("Partita non trovata");

  game.status = "finished";
  game.finishedAt = new Date();
  await game.save();

  return game.toObject();
}

// Avvia/Ferma la partita (può essere giocata più volte):
// - se è attiva → la ferma (status "finished", conserva i dati del giro per
//   essere "chiusa" con l'esito);
// - se è chiusa/programmata → la avvia per un NUOVO giro: riparte a zero i
//   numeri estratti, le vincite e wonTypes, ma MANTIENE le cartelle in gioco.
export async function toggleGameRun(id) {
  const game = await Game.findById(id);
  if (!game) throw new Error("Partita non trovata");

  if (game.status === "active") {
    game.status = "finished";
    game.finishedAt = new Date();
  } else {
    // Nuovo giro: reset dati partita, conserva boards (le cartelle restano).
    game.status = "active";
    game.finishedAt = null;
    game.extractedNumbers = [];
    game.currentNumber = null;
    game.extractionCount = 0;
    game.wins = [];
    game.lastWin = null;
    game.wonTypes = [];
  }
  await game.save();
  return game.toObject();
}

export async function deleteGame(id) {
  const game = await Game.findById(id);
  if (!game) throw new Error("Partita non trovata");

  if (game.status === "active") {
    throw new Error("Partita in corso: ferma la partita prima di eliminarla");
  }

  await game.deleteOne();
  return { message: "Partita eliminata" };
}

export async function getGameById(id) {
  if (!id) return null;
  return Game.findById(id);
}

export async function getGameState(gameId) {
  const game = gameId ? await getGameById(gameId) : await getActiveGame();
  if (!game) return null;
  return game.toObject();
}

// ===== Cast della partita =====

export async function getCast(gameId) {
  const game = await Game.findById(gameId);
  if (!game) throw new Error("Partita non trovata");
  return { actors: game.actors, assignments: game.assignments };
}

export async function addActorToGame(gameId, data) {
  const game = await Game.findById(gameId);
  if (!game) throw new Error("Partita non trovata");
  const name = (data?.name || "").trim();
  if (!name) throw new Error("Nome personaggio obbligatorio");
  if (game.actors.some((a) => a.name.toLowerCase() === name.toLowerCase())) {
    throw new Error("Personaggio già presente nel cast");
  }
  game.actors.push({
    name,
    description: data?.description || "",
    object: data?.object || "",
    active: data?.active !== false
  });
  await game.save();
  return game;
}

export async function updateGameActor(gameId, index, patch = {}) {
  const game = await Game.findById(gameId);
  if (!game) throw new Error("Partita non trovata");
  const actor = game.actors[index];
  if (!actor) throw new Error("Personaggio non trovato");
  if (patch.name !== undefined) actor.name = patch.name.trim() || actor.name;
  if (patch.description !== undefined) actor.description = patch.description;
  if (patch.object !== undefined) actor.object = patch.object;
  if (patch.active !== undefined) actor.active = patch.active;
  await game.save();
  return game;
}

export async function removeGameActor(gameId, index) {
  const game = await Game.findById(gameId);
  if (!game) throw new Error("Partita non trovata");
  const actor = game.actors[index];
  if (!actor) throw new Error("Personaggio non trovato");
  const removedName = actor.name;
  game.actors.splice(index, 1);
  game.assignments = game.assignments.filter((a) => a.character !== removedName);
  await game.save();
  return game;
}

// ===== Associazione utente ↔ personaggio della partita =====

export async function assignCharacterToGame(gameId, userId, character) {
  const game = await Game.findById(gameId);
  if (!game) throw new Error("Partita non trovata");
  if (!userId) throw new Error("Utente obbligatorio");
  const name = (character || "").trim();
  if (!name) throw new Error("Personaggio obbligatorio");
  if (!game.actors.some((a) => a.name.toLowerCase() === name.toLowerCase())) {
    throw new Error("Personaggio non presente nel cast della partita");
  }
  const existing = game.assignments.find((a) => String(a.userId) === String(userId));
  if (existing) {
    existing.character = name;
  } else {
    game.assignments.push({ userId, character: name });
  }
  game.assignments = game.assignments.filter(
    (a) => String(a.userId) === String(userId) || a.character.toLowerCase() !== name.toLowerCase()
  );
  await game.save();
  return game;
}

export async function removeAssignmentFromGame(gameId, userId) {
  const game = await Game.findById(gameId);
  if (!game) throw new Error("Partita non trovata");
  game.assignments = game.assignments.filter((a) => String(a.userId) !== String(userId));
  await game.save();
  return game;
}

export async function getCharacterForUser(gameId, userId) {
  const game = await Game.findById(gameId).select("assignments");
  if (!game) return null;
  const assignment = game.assignments.find((a) => String(a.userId) === String(userId));
  return assignment ? assignment.character : null;
}
