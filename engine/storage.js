// Local high scores (top 5 per game, per device). Shaped so player profiles can be added later:
// each entry already carries an `icon`, which will become a profile id.

const KEY = 'moveArcade.scores';
const KEEP = 5;

function loadAll() {
  try { return JSON.parse(localStorage.getItem(KEY) || '{}'); } catch { return {}; }
}
function saveAll(all) {
  try { localStorage.setItem(KEY, JSON.stringify(all)); } catch {}
}

// Separate tables for kid mode and normal mode, so scores stay comparable.
const tableId = (gameId, kidMode) => `${gameId}${kidMode ? ':kid' : ''}`;

export function topScores(gameId, kidMode = false) {
  return loadAll()[tableId(gameId, kidMode)] || [];
}

// Would this score make the top list?
export function qualifies(gameId, score, kidMode = false) {
  if (score <= 0) return false;
  const list = topScores(gameId, kidMode);
  return list.length < KEEP || score > list[list.length - 1].score;
}

// Saves { score, stars, duration, icon }; returns the new rank (0-based) or -1.
export function saveResult(gameId, result, kidMode = false) {
  const all = loadAll();
  const id = tableId(gameId, kidMode);
  const entry = { ...result, date: Date.now() };
  const list = [...(all[id] || []), entry].sort((a, b) => b.score - a.score).slice(0, KEEP);
  all[id] = list;
  saveAll(all);
  return list.indexOf(entry);
}
