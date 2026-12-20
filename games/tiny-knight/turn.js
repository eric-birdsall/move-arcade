// Tiny Knight turn controller: "First you move. Then the knight moves."
//
// One Turn runs one stop (a castle scene, a shield ring or the sunbeam):
//   intro   the scene fades in; nothing counts yet
//   input   the child's turn: each accepted move fills a star; there is no clock
//   lock    the set is full; a short beat before the knight moves
//   watch   "Watch me!", then the knight plays back each saved move, one landing per star
//   outro   the scene's own finish (passage opens, ring pops)
//   arrive  pennant + walk through the arch, or the ring breaking apart
//   done    reported once
//
// Pure logic, no DOM: update(dt, act) takes this frame's accepted move (if any) and returns
// events for the game to show and say. Moves only count in `input`, so anything done during
// playback or a transition is dropped, and a new Turn starts with empty stars.
// Time only moves when update() is called, so a pause can't skip or repeat a landing.
//
// A safety net, so tracking trouble never strands a child in a room: during input the game also
// passes how close the current attempt is (`near`, 0..1) and near misses (`miss`). After a few
// near misses, or a few seconds of clear trying, without a star, the turn accepts the move anyway
// (a star with `helped: true`). A grown-up can also call help() to count one move. Resting
// earns nothing: only trying counts toward the safety net.

import { SCENES, ARRIVE, INTRO_S, ALMOST } from './scenes.js';

const LOCK_S = 0.7;
const OTHER_GAP_S = 3; // "the other way" is said at most this often
// Safety net. [big kids, little kids]
const GIVE_MISSES = [4, 3]; // near misses without a star, then the move counts anyway
const GIVE_TRYING_S = [12, 9]; // or this long trying (near ≥ TRYING) without a star
const GIVE_HOLD_S = [6, 4]; // hold moves: this long almost holding the pose
const TRYING = 0.3; // near ≥ this = clearly trying
const HOLD_TRYING = 0.4;
const ALMOST_GAP_S = 6; // "So close!" is said at most this often
const ALMOST_HOLD_S = 2.5; // hold moves: almost holding this long, then "So close!"
export const HELP_AFTER_S = 15; // no star for this long: the grown-up help button shows

export class Turn {
  // opts: { kid, firstRemind (s), nextRemind (s) }
  constructor(id, { kid = false, firstRemind, nextRemind } = {}) {
    this.id = id;
    this.s = SCENES[id];
    if (!this.s) throw new Error(`no scene ${id}`);
    this.kid = kid;
    this.firstRemind = firstRemind ?? (kid ? 6 : 5);
    this.nextRemind = nextRemind ?? 8;
    this.phase = 'intro';
    this.t = 0; // seconds in this phase
    this.stars = 0; // filled stars
    this.held = 0; // seconds held (hold scenes)
    this.actions = []; // accepted moves in order: { dir } (dir = -1 / +1 for leans, else 0)
    this.idle = 0; // seconds of input with no progress
    this.reminds = 0;
    this.otherAt = -99;
    this.landed = 0; // playback landings so far
    this.reported = false;
    this.clock = 0;
    this.misses = 0; // near misses since the last star
    this.trying = 0; // seconds clearly trying since the last star
    this.almostTry = 0; // hold moves: seconds almost holding, toward "So close!"
    this.almostAt = -99;
    this.stall = 0; // seconds of input since the last star (resting included)
    this.helpAsk = false;
  }

  get target() { return this.s.target; }
  get left() { return this.target - this.stars; }
  get inputOpen() { return this.phase === 'input'; }
  get playing() { return this.phase === 'lock' || this.phase === 'watch' || this.phase === 'outro'; }
  // Whose turn the screen should show: 'child' while input is open, 'knight' otherwise.
  get whose() { return this.phase === 'input' ? 'child' : 'knight'; }
  // The lean side the next lean must use (0 = either), for highlighting.
  get nextSide() {
    if (this.s.move !== 'lean' || this.phase !== 'input' || !this.actions.length) return 0;
    return -this.actions[this.actions.length - 1].dir;
  }

  // Playback position: { i, k } = step index and 0..1 through it; i = -1 during the lead,
  // i = target once all steps are played.
  get play() {
    if (this.phase === 'outro' || this.phase === 'arrive' || this.phase === 'done') return { i: this.target, k: 1 };
    if (this.phase !== 'watch') return { i: -1, k: 0 };
    const x = this.t - this.s.lead;
    if (x < 0) return { i: -1, k: this.t / this.s.lead };
    const i = Math.min(this.target - 1, Math.floor(x / this.s.step));
    return { i, k: Math.min(1, (x - i * this.s.step) / this.s.step) };
  }

  _go(phase, ev, extra = {}) {
    this.phase = phase;
    this.t = 0;
    ev.push({ type: phase, ...extra });
  }

  // Whether the grown-up help button should show: the child's turn, and no star for a while.
  get helpOpen() { return this.phase === 'input' && this.stall >= HELP_AFTER_S; }

  // A grown-up counts one move for the child (the help button). Ignored outside the child's turn.
  help() {
    if (this.phase === 'input') this.helpAsk = true;
  }

  _give(ev, why) {
    const dir = this.nextSide || (this.s.move === 'lean' ? -1 : 0);
    this.stars++;
    if (this.s.hold) this.held = this.stars;
    this.actions.push({ dir });
    ev.push({ type: 'star', n: this.stars, dir, helped: why });
  }

  // act: null, or { rep: true, dir } for a counted move, or { holding: true } for a hold frame.
  // away: the player is out of view. During input nothing moves on (no reminders over the
  // engine's "Come back!"); playback and transitions carry on.
  // near / miss: from Moves, how close the attempt is and a near miss this frame (input only).
  update(dt, act = null, { away = false, near = 0, miss = 0 } = {}) {
    if (away && this.phase === 'input' && !this.helpAsk) return [];
    const ev = [];
    this.t += dt;
    this.clock += dt;
    const s = this.s;
    switch (this.phase) {
      case 'intro':
        if (this.t >= INTRO_S) this._go('input', ev, { text: s.cue });
        break;

      case 'input': {
        let progress = false;
        if (s.hold) {
          if (act?.holding) {
            const before = Math.floor(this.held);
            this.held = Math.min(this.target, this.held + dt);
            const now = Math.floor(this.held + 1e-9);
            progress = true;
            if (now > before) {
              this.stars = now;
              this.actions.push({ dir: 0 });
              ev.push({ type: 'star', n: now });
            }
          }
        } else if (act?.rep) {
          const dir = act.dir || 0;
          const need = this.nextSide;
          if (need && dir !== need) {
            // Same side twice: doesn't count. Point at the other side.
            if (this.clock - this.otherAt > OTHER_GAP_S) {
              this.otherAt = this.clock;
              ev.push({ type: 'other', side: need, text: s.remind[1] });
            }
          } else {
            this.stars++;
            this.actions.push({ dir });
            progress = true;
            ev.push({ type: 'star', n: this.stars, dir });
          }
        }
        const starred = ev.some((e) => e.type === 'star');
        const k = this.kid ? 1 : 0;
        if (this.helpAsk && !starred) { this._give(ev, 'grown-up'); progress = true; }
        else if (!starred && !away) {
          // The safety net: count the move for a child who keeps trying.
          if (s.hold) {
            const almost = !act?.holding && near >= HOLD_TRYING;
            if (almost) { this.trying += dt; this.almostTry += dt; } else this.almostTry = 0;
            if (this.trying >= GIVE_HOLD_S[k]) { this._give(ev, 'trying'); progress = true; }
            else if (this.almostTry >= ALMOST_HOLD_S && this.clock - this.almostAt > ALMOST_GAP_S) {
              this.almostAt = this.clock; this.almostTry = 0;
              ev.push({ type: 'almost', text: ALMOST[s.move] });
              progress = true; // a tip just played: hold the reminder back
            }
          } else {
            if (near >= TRYING) this.trying += dt;
            if (miss) {
              this.misses++;
              ev.push({ type: 'miss', best: miss });
            }
            if (this.misses >= GIVE_MISSES[k] || this.trying >= GIVE_TRYING_S[k]) { this._give(ev, 'trying'); progress = true; }
            else if (miss && this.misses >= 2 && this.clock - this.almostAt > ALMOST_GAP_S) {
              this.almostAt = this.clock;
              ev.push({ type: 'almost', text: ALMOST[s.move] });
              progress = true;
            }
          }
        }
        this.helpAsk = false;
        if (ev.some((e) => e.type === 'star')) { this.misses = 0; this.trying = 0; this.almostTry = 0; this.stall = 0; } else this.stall += dt;
        if (progress) { this.idle = 0; this.reminds = 0; } else this.idle += dt;
        if (this.stars >= this.target) { this._go('lock', ev); break; }
        const due = this.reminds === 0 ? this.firstRemind : this.nextRemind;
        if (this.idle >= due) {
          this.idle = 0;
          this.reminds++;
          ev.push({ type: 'remind', text: s.remind[this.left] || s.cue, left: this.left });
        }
        break;
      }

      case 'lock':
        if (this.t >= LOCK_S) this._go('watch', ev);
        break;

      case 'watch': {
        // One landing per saved move, in order.
        while (this.landed < this.target && this.t >= s.lead + (this.landed + s.land) * s.step) {
          ev.push({ type: 'land', i: this.landed, dir: this.actions[this.landed]?.dir || 0 });
          this.landed++;
        }
        if (this.t >= s.lead + this.target * s.step) this._go('outro', ev);
        break;
      }

      case 'outro':
        if (this.t >= s.outro) {
          if (ARRIVE[s.kind] > 0) this._go('arrive', ev);
          else this._finish(ev);
        }
        break;

      case 'arrive':
        if (this.t >= ARRIVE[s.kind]) this._finish(ev);
        break;
    }
    return ev;
  }

  _finish(ev) {
    this.phase = 'done';
    this.t = 0;
    if (!this.reported) { this.reported = true; ev.push({ type: 'done', id: this.id }); }
  }
}
