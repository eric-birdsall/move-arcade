// Tiny Knight's sticker book: one sticker for every castle room the child has visited, kept on
// this device (all players share it). No drawing here: draw.js draws the book (stickerBook).

import { CASTLE } from './scenes.js';

const KEY = 'moveArcade.tinyKnight.stickers';
let mem = []; // also the book itself when the browser blocks storage

export function stickers() {
  try {
    const saved = JSON.parse(localStorage.getItem(KEY));
    if (Array.isArray(saved)) mem = saved;
  } catch {}
  return CASTLE.filter((id) => mem.includes(id)); // unknown ids (a renamed room) are left out
}

// Adds a room's sticker. True when it's a new one.
export function addSticker(id) {
  const have = stickers();
  if (!CASTLE.includes(id) || have.includes(id)) return false;
  mem = [...have, id];
  try { localStorage.setItem(KEY, JSON.stringify(mem)); } catch {}
  return true;
}
