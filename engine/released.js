// Games released to the kids, a few at a time (like mini-games' src/released.js).
// The main menu shows only these. A grown-up picks them in the gear panel's Games section,
// behind GROWN_UP_CODE; the list is kept in this device's localStorage as an exact list,
// so a game added later stays hidden until it's ticked. Until one is picked, DEFAULT_RELEASED.

export const DEFAULT_RELEASED = ['backyard-apple-catch', 'number-hop'];
export const RELEASED_KEY = 'moveArcade.released';
// Not real security: just enough to keep a young child out. Same code as mini-games.
export const GROWN_UP_CODE = '2580';
// "Show all games for now": every game until the tab closes, without changing the saved list.
export const SHOW_ALL_KEY = 'moveArcade.showAll';

// The saved list, limited to games that still exist; the defaults if none of them do.
export function releasedGames(allIds) {
  let saved = null;
  try { saved = JSON.parse(localStorage.getItem(RELEASED_KEY)); } catch {}
  const ids = Array.isArray(saved) ? saved.filter((id) => allIds.includes(id)) : [];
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

// Which games the main menu shows right now, in menu order.
export function menuGames(games) {
  if (devShowAll() || sessionShowAll()) return games;
  const released = releasedGames(games.map((g) => g.id));
  return games.filter((g) => released.includes(g.id));
}
