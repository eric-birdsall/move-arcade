// Games released to the kids, a few at a time (like mini-games' src/released.js).
// The main menu shows only these. A grown-up picks them in the gear panel's Games section,
// behind GROWN_UP_CODE; the list is kept in this device's localStorage as an exact list,
// so a game added later stays hidden until it's ticked. Until one is picked, DEFAULT_RELEASED.

// Temporary playtest override. Turn off to restore the saved grown-up release list.
export const PLAYTEST_ALL_GAMES = true;

export const DEFAULT_RELEASED = ['jungle-run', 'backyard-derby-3d'];
export const RELEASED_KEY = 'moveArcade.released';
// Not real security: just enough to keep a young child out. Same code as mini-games.
export const GROWN_UP_CODE = '2580';
// "Show all games for now": every game until the tab closes, without changing the saved list.
export const SHOW_ALL_KEY = 'moveArcade.showAll';

import { currentId } from './renamed.js';

// The saved list, limited to games that still exist; the defaults if none of them do.
export function releasedGames(allIds) {
  let saved = null;
  try { saved = JSON.parse(localStorage.getItem(RELEASED_KEY)); } catch {}
  const ids = Array.isArray(saved) ? saved.map(currentId).filter((id) => allIds.includes(id)) : [];
  return ids.length ? ids : DEFAULT_RELEASED.filter((id) => allIds.includes(id));
}

export function saveReleasedGames(ids) {
  try { localStorage.setItem(RELEASED_KEY, JSON.stringify([...new Set(ids)])); } catch {}
}

export function sessionShowAll() {
  try { return sessionStorage.getItem(SHOW_ALL_KEY) === '1'; } catch { return false; }
}
export function setSessionShowAll(on) {
  try {
    if (on) sessionStorage.setItem(SHOW_ALL_KEY, '1');
    else sessionStorage.removeItem(SHOW_ALL_KEY);
  } catch {}
}

// Developer bypass: every game on localhost and with ?all; ?kids forces the kids' view.
export function devShowAll(search = location.search) {
  const params = new URLSearchParams(search);
  if (params.has('kids')) return false;
  if (params.has('all')) return true;
  return ['localhost', '127.0.0.1', '[::1]'].includes(location.hostname);
}

// Games that can be released: all but those marked `inactive` (or `dev`) in games/index.js.
export const activeIds = (games) => games.filter((g) => !g.inactive && !g.dev).map((g) => g.id);

// Which games the main menu shows right now, in menu order. Inactive games show only with
// Show all or the developer bypass, never as released; `dev` tools only with the developer bypass.
export function menuGames(games) {
  if (PLAYTEST_ALL_GAMES) return games.filter((g) => !g.dev || g.id === 'fire-ice');
  if (devShowAll()) return games;
  if (sessionShowAll()) return games.filter((g) => !g.dev); // developer tools (Test Lab) stay off
  const released = releasedGames(activeIds(games));
  return games.filter((g) => released.includes(g.id));
}
