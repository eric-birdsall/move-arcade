// Games that changed their id. Old ids still work in ?game=, a grown-up's released list keeps a
// renamed game ticked, and its saved scores move to the new id (engine/storage.js).
export const RENAMED = { 'monster-goalkeeper': 'monster-soccer' };

export const currentId = (id) => RENAMED[id] || id;
