// Games that changed their id. Old ids still work in ?game=, a grown-up's released list keeps a
// renamed game ticked, and its saved scores move to the new id (engine/storage.js).
export const RENAMED = {
  'monster-goalkeeper': 'monster-soccer',
  'backyard-derby': 'backyard-derby-3d', // the flat version, replaced by the 3D one
};

export const currentId = (id) => RENAMED[id] || id;
