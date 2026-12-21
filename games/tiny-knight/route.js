// Tiny Knight route controller: owns the shuffled adventure and nothing else.
//
// One adventure = seven castle scenes picked from the library (CASTLE) in a shuffled order,
// then the three shield rings in their own shuffled order, then the sunbeam. With nine castle
// scenes that is 9!/2! × 3! = 1,088,640 possible adventures. Little kids climb a shorter castle:
// KID_CLIMB rooms (9!/5! × 3! = 18,144 adventures).
// Variety rule for the climb: never the same move twice in a row, and no move more than twice.
// The route survives pauses and tracking drops (it only changes when a stop reports done);
// a fresh shuffle happens only in newAdventure().
//
// Scenes report completion once with complete(id). A report for anything but the current stop
// (a late or repeated one) is ignored, so no stop can be skipped or counted twice.

import { CASTLE, CLIMB, KID_CLIMB, SHIELDS, FINAL, SCENES } from './scenes.js';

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

export class Route {
  constructor(rnd = Math.random) {
    this.rnd = rnd;
    this.lastOpener = null;
    this.newAdventure();
  }

  // A fresh adventure. The opening scene is never the previous adventure's opener.
  // `force` ({castle, shields}) fixes the order, for tests. kid: the shorter climb.
  newAdventure(force = null, { kid = false } = {}) {
    const climb = kid ? KID_CLIMB : CLIMB;
    const prev = this.castle?.[0] ?? this.lastOpener;
    let castle = force?.castle?.slice();
    // Draw until the climb keeps the variety rule and opens somewhere new: every such climb is
    // equally likely.
    for (let tries = 0; !castle && tries < 1000; tries++) {
      const c = shuffle(CASTLE, this.rnd).slice(0, climb);
      if ((!prev || c[0] !== prev) && varietyOk(c)) castle = c;
    }
    if (!castle) throw new Error('no castle route keeps the variety rule');
    this.lastOpener = prev;
    this.castle = castle;
    this.shields = force?.shields ? force.shields.slice() : shuffle(SHIELDS, this.rnd);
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
  get ringsLeft() { return SHIELDS.length - this.ringsBroken; }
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
