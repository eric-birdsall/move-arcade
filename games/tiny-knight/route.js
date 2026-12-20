// Tiny Knight route controller: owns the shuffled adventure and nothing else.
//
// One adventure = the seven castle scenes in a shuffled order, then the three shield rings in
// their own shuffled order, then the sunbeam. That is 7! × 3! = 30,240 possible adventures.
// The route survives pauses and tracking drops (it only changes when a stop reports done);
// a fresh shuffle happens only in newAdventure().
//
// Scenes report completion once with complete(id). A report for anything but the current stop
// (a late or repeated one) is ignored, so no stop can be skipped or counted twice.

import { CASTLE, SHIELDS, FINAL, SCENES } from './scenes.js';

export function shuffle(list, rnd = Math.random) {
  const a = list.slice();
  for (let i = a.length - 1; i > 0; i--) {
    const j = Math.floor(rnd() * (i + 1));
    [a[i], a[j]] = [a[j], a[i]];
  }
  return a;
}

export class Route {
  constructor(rnd = Math.random) {
    this.rnd = rnd;
    this.lastOpener = null;
    this.newAdventure();
  }

  // A fresh adventure. The opening scene is never the previous adventure's opener.
  // `force` ({castle, shields}) fixes the order, for tests.
  newAdventure(force = null) {
    const prev = this.castle?.[0] ?? this.lastOpener;
    let castle = force?.castle ? force.castle.slice() : shuffle(CASTLE, this.rnd);
    if (!force?.castle && prev && castle[0] === prev) {
      // Swap the repeated opener with any other scene, so every other scene stays equally likely.
      const j = 1 + Math.floor(this.rnd() * (castle.length - 1));
      [castle[0], castle[j]] = [castle[j], castle[0]];
    }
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
  get onRoof() { return this.pos >= CASTLE.length; }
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
