// Tiny Knight route controller: owns the shuffled adventure and nothing else.
//
// One adventure = seven castle scenes picked from the library (CASTLE) in a shuffled order,
// then three of the shield-ring scenes (SHIELDS) in a shuffled order, then the sunbeam. Little
// kids climb a shorter castle: KID_CLIMB rooms.
// Variety rules: in the climb no move more than twice; across the whole adventure (castle,
// rings, sunbeam) never the same move twice in a row, and never two energetic moves in a row
// (ENERGETIC in scenes.js), so there's a breather after every tiring one. Every climb still has
// some energetic rooms: at least two, or one for little kids.
// Sticker book: rooms the child has no sticker for yet are favoured (newAdventure's `seen`).
// The route survives pauses and tracking drops (it only changes when a stop reports done);
// a fresh shuffle happens only in newAdventure().
//
// Scenes report completion once with complete(id). A report for anything but the current stop
// (a late or repeated one) is ignored, so no stop can be skipped or counted twice.

import { CASTLE, CLIMB, KID_CLIMB, SHIELDS, RINGS, FINAL, SCENES, ENERGETIC } from './scenes.js';

export function shuffle(list, rnd = Math.random) {
  const a = list.slice();
  for (let i = a.length - 1; i > 0; i--) {
    const j = Math.floor(rnd() * (i + 1));
    [a[i], a[j]] = [a[j], a[i]];
  }
  return a;
}

// Does this climb keep the variety rule?
export function varietyOk(castle) {
  const moves = castle.map((id) => SCENES[id].move), count = {};
  for (let i = 0; i < moves.length; i++) {
    if (i && moves[i] === moves[i - 1]) return false;
    if ((count[moves[i]] = (count[moves[i]] || 0) + 1) > 2) return false;
  }
  return true;
}

// Never the same move twice in a row, anywhere in the list of stops.
export function noRepeats(stops) {
  return stops.every((id, i) => !i || SCENES[id].move !== SCENES[stops[i - 1]].move);
}

export const energetic = (id) => ENERGETIC.has(SCENES[id].move);

// Never two energetic stops in a row.
export function paced(stops) {
  return stops.every((id, i) => !i || !(energetic(id) && energetic(stops[i - 1])));
}

// How many rooms without a sticker to put in a climb: most of it, with a favourite or two back.
export const newRooms = (climb) => climb - Math.floor(climb / 3);

export class Route {
  constructor(rnd = Math.random) {
    this.rnd = rnd;
    this.lastOpener = null;
    this.newAdventure();
  }

  // A fresh adventure. The opening scene is never the previous adventure's opener.
  // `force` ({castle, shields}) fixes the order, for tests. kid: the shorter climb.
  // seen: rooms that already have a sticker. The climb then takes newRooms() of the others, or
  // as many as are left and fit the rules. Leave it out for an even pick.
  newAdventure(force = null, { kid = false, seen = null } = {}) {
    const climb = kid ? KID_CLIMB : CLIMB;
    const prev = this.castle?.[0] ?? this.lastOpener;
    let castle = force?.castle?.slice();
    // Draw until the climb keeps the rules and opens somewhere new. When the unseen rooms left
    // can't fit the rules together (say, they're all energetic), ask for one fewer.
    const fresh = seen ? CASTLE.filter((id) => !seen.includes(id)) : [];
    for (let need = Math.min(newRooms(climb), fresh.length); !castle && need >= 0; need--) {
      for (let tries = 0; !castle && tries < 2000; tries++) {
        const picked = shuffle(fresh, this.rnd).slice(0, need);
        const rest = shuffle(CASTLE.filter((id) => !picked.includes(id)), this.rnd).slice(0, climb - need);
        const c = shuffle([...picked, ...rest], this.rnd);
        if ((!prev || c[0] !== prev) && varietyOk(c) && paced(c) && c.filter(energetic).length >= (kid ? 1 : 2)) castle = c;
      }
    }
    if (!castle) throw new Error('no castle route keeps the variety rule');
    this.lastOpener = prev;
    this.castle = castle;
    let shields = force?.shields?.slice();
    for (let tries = 0; !shields && tries < 1000; tries++) {
      const r = shuffle(SHIELDS, this.rnd).slice(0, RINGS);
      if (noRepeats([castle.at(-1), ...r, FINAL]) && paced([castle.at(-1), ...r, FINAL])) shields = r;
    }
    if (!shields) throw new Error('no shield rings keep the variety rule');
    this.shields = shields;
    this.stops = [...this.castle, ...this.shields, FINAL];
    this.pos = 0;
    this.pennants = 0; // castle scenes finished (one pennant each)
    this.ringsBroken = 0; // shield rings broken, from the outside in
    this.sunbeams = 0;
    this.done = false;
    return this;
  }

  get current() { return this.done ? null : this.stops[this.pos]; }
  get scene() { return this.current && SCENES[this.current]; }
  get ringsLeft() { return this.shields.length - this.ringsBroken; }
  get onRoof() { return this.pos >= this.castle.length; }
  // The ring that shows the current shield's picture (0 = outermost), or -1.
  get activeRing() { return SCENES[this.current]?.kind === 'shield' ? this.ringsBroken : -1; }

  // The current stop reports it is finished. Returns the next stop id, 'end', or null when the
  // report was not for the current stop (ignored).
  complete(id) {
    if (this.done || id !== this.current) return null;
    const kind = SCENES[id].kind;
    if (kind === 'castle') this.pennants++;
    else if (kind === 'shield') this.ringsBroken++;
    else this.sunbeams++;
    this.pos++;
    if (this.pos >= this.stops.length) { this.done = true; return 'end'; }
    return this.current;
  }
}
