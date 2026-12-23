// Tiny Knight and the Dragon's Castle. A dragon has locked the morning sun in a magic shield on
// the castle roof. The child helps a tiny knight through seven rooms (shuffled every adventure),
// then breaks three shield rings and sends a sunbeam to bring the morning back.
//
// "You move, the knight moves." Every stop asks for a few small moves (jump, march,
// squat, lean, punch, reach, clap, flap like wings, freeze like a statue). Each move fills a star; there is no clock, no
// lives, no score. When the stars are full the knight plays the moves back to get past the room.
// A child icon shows it's the child's turn, a helmet shows it's the knight's turn.
//
//   route.js   the shuffled adventure (7! castle orders × 3! shield orders)
//   turn.js    one stop's turn: input → watch → arrive, reported once
//   sense.js   the move detectors (each needs a reset before it counts again)
//   scenes.js  what each stop asks for and how long its playback takes
//   draw.js    all the artwork
//
// Keys (simulator only, like every game): Space or M = do the move (hold it for wings or freeze);
// Q / E = lean left / right. Simulator body keys also work (J jump, C squat, Z / X knees,
// , / . lean, R / L reach, B with the mouse for wings).

import { say, hush } from '../../engine/voice.js';
import { settings } from '../../engine/settings.js';
import { Route } from './route.js';
import { Turn } from './turn.js';
import { Moves, readBody } from './sense.js';
import { SCENES, CASTLE, ARRIVE, KID_CLIMB } from './scenes.js';
import { stickers, addSticker } from './stickers.js';
import {
  ROOMS, ROOF, COLOUR, arriveKnight, showMove, walkMap, mapPoints, loadThumbs, knight, dragon, sun, icon, star, badge, child, castleMap, arch, pennant,
  stickerBook, clamp, lerp, ease, seg,
} from './draw.js';

const NUM = ['zero', 'one', 'two', 'three', 'four', 'five'];
const TAU = Math.PI * 2;
const OPEN_S = 5.6;
// The walk map between rooms: fade in, the new pennant pops up, the knight walks to the next
// point, hops on it, then the view closes in on it.
const WALK = { fade: 0.35, pop: [0.35, 0.9], walk: 0.9, stairs: 2.3, flat: 1.6, hop: 0.45, close: 0.55 };
const ROOF_ENTRY_S = 2.8;
const FINALE_S = 11;
// The sticker book after the finale: it opens, each new sticker pops in, then a moment to look.
const BOOK = { open: 0.6, first: 1.1, each: 0.6, pop: 0.35, look: 2.6 };
const BOOK_ICON = '<svg class="ma-icon" viewBox="0 0 24 24" fill="currentColor" aria-hidden="true"><path d="M2 5c3.5-1.5 7-1.5 9.2.5v14C9 17.8 5.5 17.8 2 19zM22 5c-3.5-1.5-7-1.5-9.2.5v14c2.2-1.7 5.7-1.7 9.2-.5z"/></svg>';
const bump = (k) => Math.sin(Math.PI * clamp(k));
// How long the opening waits for the 3D rooms before it plays in 2D.
const WORLD_WAIT_S = 4;

// three.js (~680 KB) starts loading as soon as this module does, i.e. while the How to play card
// is up, so the opening is usually 3D from its first frame. Not with ?flat=1 (2D on purpose).
let threeLoad = null;
const loadThree = () => threeLoad ??= /[?&]flat=1/.test(location.search)
  ? Promise.reject(new Error('?flat=1'))
  : Promise.all([import('./three/kit.js'), import('./three/rooms.js')]);
loadThree().catch(() => {}); // reported when the game starts

// The route lives for the whole page, so a replay (or picking the game again) opens in a
// different room from the last adventure.
const ROUTE = new Route();

// ---------- sound effects ----------
let AC = null;
function audio() {
  if (!AC) { try { AC = new (window.AudioContext || window.webkitAudioContext)(); } catch { return null; } }
  if (AC.state === 'suspended') AC.resume();
  return AC;
}
function tone(f, d, o = {}) {
  const a = audio(); if (!a) return;
  const t = a.currentTime + (o.delay || 0);
  const os = a.createOscillator(), g = a.createGain();
  os.type = o.type || 'sine';
  os.frequency.setValueAtTime(f, t);
  if (o.slide) os.frequency.exponentialRampToValueAtTime(o.slide, t + d);
  g.gain.setValueAtTime(0.0001, t);
  g.gain.exponentialRampToValueAtTime(o.vol || 0.12, t + 0.01);
  g.gain.exponentialRampToValueAtTime(0.0001, t + d);
  os.connect(g); g.connect(a.destination);
  os.start(t); os.stop(t + d + 0.03);
}
// A burst of filtered noise: splashes, swishes, crumbles, flaps.
let NOISE = null;
function noise(d, o = {}) {
  const a = audio(); if (!a) return;
  if (!NOISE) {
    NOISE = a.createBuffer(1, a.sampleRate, a.sampleRate);
    const ch = NOISE.getChannelData(0);
    for (let i = 0; i < ch.length; i++) ch[i] = Math.random() * 2 - 1;
  }
  const t = a.currentTime + (o.delay || 0);
  const src = a.createBufferSource(), f = a.createBiquadFilter(), g = a.createGain();
  src.buffer = NOISE;
  f.type = o.type || 'bandpass';
  f.Q.value = o.q || 1;
  f.frequency.setValueAtTime(o.f || 800, t);
  if (o.to) f.frequency.exponentialRampToValueAtTime(o.to, t + d);
  g.gain.setValueAtTime(0.0001, t);
  g.gain.exponentialRampToValueAtTime(o.vol || 0.1, t + (o.attack || 0.01));
  g.gain.exponentialRampToValueAtTime(0.0001, t + d);
  src.connect(f); f.connect(g); g.connect(a.destination);
  src.start(t, Math.random() * 0.5); src.stop(t + d + 0.05);
}
const NOTES = [523, 659, 784, 1047, 1319];
const sfx = {
  star: (n) => { tone(NOTES[(n - 1) % NOTES.length], 0.2, { type: 'triangle', vol: 0.12 }); tone(NOTES[(n - 1) % NOTES.length] * 2, 0.15, { vol: 0.04, delay: 0.05 }); },
  full: () => [784, 988, 1175].forEach((f, i) => tone(f, 0.14, { type: 'triangle', vol: 0.09, delay: i * 0.07 })),
  land: (i) => { tone(180, 0.12, { type: 'sine', vol: 0.18, slide: 90 }); tone(NOTES[i % NOTES.length], 0.18, { type: 'triangle', vol: 0.08, delay: 0.03 }); },
  bell: () => { tone(880, 0.6, { vol: 0.07 }); tone(1318, 0.5, { vol: 0.04 }); },
  bonk: () => tone(300, 0.15, { type: 'square', vol: 0.06, slide: 120 }),
  whoosh: () => tone(300, 0.45, { type: 'sawtooth', vol: 0.03, slide: 1200 }),
  pop: () => { tone(500, 0.12, { type: 'square', vol: 0.06, slide: 1500 }); [1047, 1319, 1568].forEach((f, i) => tone(f, 0.2, { type: 'triangle', vol: 0.07, delay: 0.08 + i * 0.06 })); },
  fanfare: () => [523, 659, 784, 1047].forEach((f, i) => tone(f, 0.24, { type: 'triangle', vol: 0.1, delay: i * 0.1 })),
  hic: () => { tone(700, 0.08, { type: 'square', vol: 0.06, slide: 1100 }); },
  // room sounds for the knight's landings
  splash: () => { noise(0.5, { f: 1800, to: 500, vol: 0.16, q: 0.7 }); tone(620, 0.12, { vol: 0.04, slide: 1200, delay: 0.05 }); },
  stepUp: (i) => { tone(140, 0.1, { vol: 0.16, slide: 80 }); noise(0.35, { f: 600, to: 2400, vol: 0.05, delay: 0.08 }); tone(NOTES[i % 5], 0.2, { type: 'triangle', vol: 0.05, delay: 0.1 }); },
  swish: () => noise(0.4, { f: 400, to: 2600, vol: 0.09, q: 2 }),
  crumble: () => { for (let q = 0; q < 4; q++) noise(0.12, { f: 300 + q * 120, vol: 0.08, type: 'lowpass', delay: 0.05 + q * 0.07 }); },
  chime: (i) => { tone([784, 988][i % 2], 0.7, { vol: 0.06 }); tone([1568, 1976][i % 2], 0.5, { vol: 0.03, delay: 0.02 }); noise(0.3, { f: 3000, vol: 0.03, delay: 0.1, q: 3 }); },
  flap: () => { noise(0.14, { f: 500, vol: 0.09, type: 'lowpass' }); noise(0.14, { f: 500, vol: 0.07, type: 'lowpass', delay: 0.18 }); },
  twinkle: (i) => [1047, 1319, 1568, 2093].forEach((f, q) => tone(f * (1 + i * 0.12), 0.25, { vol: 0.04, delay: q * 0.06 })),
  tiptoe: () => { tone(880, 0.06, { type: 'triangle', vol: 0.05 }); tone(740, 0.06, { type: 'triangle', vol: 0.05, delay: 0.16 }); },
  murmur: () => tone(330, 0.5, { type: 'triangle', vol: 0.05, slide: 260, delay: 0.1 }),
  ding: (i) => { tone([1319, 1760][i % 2], 0.8, { vol: 0.07 }); tone([2637, 3520][i % 2], 0.4, { vol: 0.025 }); },
  zap: () => { tone(1200, 0.18, { type: 'sawtooth', vol: 0.03, slide: 200 }); noise(0.2, { f: 2500, vol: 0.05, q: 4 }); },
  crack: (i) => { noise(0.18, { f: 1500 + i * 500, vol: 0.12, q: 3 }); tone(220 + i * 80, 0.1, { type: 'square', vol: 0.04 }); },
  shimmer: (i) => [784, 988, 1175, 1568, 1976].forEach((f, q) => tone(f * (i ? 1.5 : 1), 0.4, { vol: 0.035, delay: q * 0.05 })),
  creak: () => { tone(160, 0.45, { type: 'sawtooth', vol: 0.035, slide: 110 }); for (let q = 0; q < 5; q++) noise(0.05, { f: 3500, vol: 0.05, q: 6, delay: q * 0.07 }); },
  ratchet: () => { for (let q = 0; q < 6; q++) noise(0.04, { f: 2200, vol: 0.06, q: 5, delay: q * 0.09 }); },
  bubble: () => { for (let q = 0; q < 4; q++) tone(300 + q * 90, 0.09, { type: 'sine', vol: 0.06, slide: 700 + q * 120, delay: q * 0.11 }); },
  whirr: () => { tone(300, 0.5, { type: 'triangle', vol: 0.04, slide: 900 }); noise(0.4, { f: 1200, to: 3000, vol: 0.03, q: 3 }); },
  heave: () => { tone(150, 0.18, { type: 'square', vol: 0.05, slide: 90 }); noise(0.25, { f: 700, vol: 0.06, type: 'lowpass', delay: 0.05 }); },
  boom: () => { tone(70, 0.6, { vol: 0.25, slide: 45 }); tone(140, 0.3, { vol: 0.08, slide: 90 }); },
  clank: (i) => { tone(900 + i * 150, 0.25, { type: 'square', vol: 0.03 }); tone(1400 + i * 200, 0.2, { vol: 0.03, delay: 0.02 }); noise(0.1, { f: 4000, vol: 0.04, q: 4 }); },
  slide: () => { noise(0.7, { f: 3000, to: 1200, vol: 0.05, q: 1.5 }); tone(1200, 0.5, { vol: 0.02, slide: 1800 }); },
  gong: () => { [110, 165, 220, 277].forEach((f, q) => tone(f, 2.2, { vol: [0.12, 0.06, 0.05, 0.03][q], slide: f * 0.97 })); noise(0.2, { f: 500, vol: 0.08, type: 'lowpass' }); },
  clop: (i) => { tone(i % 2 ? 520 : 440, 0.05, { type: 'square', vol: 0.05 }); tone(i % 2 ? 480 : 400, 0.05, { type: 'square', vol: 0.04, delay: 0.12 }); },
  thump: () => { tone(90, 0.35, { vol: 0.2, slide: 50 }); noise(0.3, { f: 400, vol: 0.08, type: 'lowpass' }); },
  yay: () => [784, 1047, 1319].forEach((f, q) => tone(f, q === 2 ? 0.3 : 0.1, { type: 'square', vol: 0.03, delay: q * 0.09 })),
  grumble: () => { tone(110, 0.35, { type: 'sawtooth', vol: 0.05, slide: 80 }); tone(140, 0.3, { type: 'sawtooth', vol: 0.04, slide: 95, delay: 0.25 }); },
  oof: () => { tone(260, 0.25, { type: 'sawtooth', vol: 0.05, slide: 110 }); noise(0.25, { f: 300, vol: 0.06, type: 'lowpass' }); },
  almost: () => tone(392, 0.16, { type: 'triangle', vol: 0.05, slide: 330 }),
  morning: () => [523, 659, 784, 1047, 784, 1047, 1319].forEach((f, i) => tone(f, 0.3, { type: 'triangle', vol: 0.1, delay: i * 0.13 })),
};
// Each room's sound for a playback landing (i = which landing).
const LAND_SFX = {
  moat: (i) => { sfx.land(i); sfx.splash(); },
  gatehouse: (i) => sfx.stepUp(i),
  tunnel: (i) => { sfx.land(i); sfx.swish(); },
  clock: () => { sfx.bell(); sfx.whoosh(); },
  wall: () => { sfx.bonk(); sfx.crumble(); },
  wing: (i) => sfx.chime(i),
  bridge: () => sfx.flap(),
  fireflies: (i) => sfx.twinkle(i),
  nursery: () => { sfx.tiptoe(); sfx.murmur(); },
  crystal: (i) => { sfx.land(i); sfx.ding(i); },
  sparks: () => { sfx.zap(); sfx.bonk(); },
  stars: (i) => sfx.crack(i),
  sunbeam: (i) => sfx.shimmer(i),
  drawbridge: () => sfx.creak(),
  well: (i) => { sfx.creak(); if (i) sfx.splash(); },
  crank: (i) => { sfx.ratchet(); sfx.land(i); },
  cauldron: () => sfx.bubble(),
  spool: () => sfx.whirr(),
  tug: () => sfx.heave(),
  library: (i) => { sfx.swish(); tone(200, 0.12, { vol: 0.1, slide: 120, delay: 0.25 }); sfx.chime(i); },
  drum: () => sfx.boom(),
  armory: (i) => sfx.clank(i),
  ice: () => sfx.slide(),
  gong: () => sfx.gong(),
  stable: (i) => sfx.clop(i),
  ledge: () => sfx.tiptoe(),
  net: (i) => { tone(523 * (1 + i * 0.25), 0.35, { type: 'triangle', vol: 0.06, slide: 1046 * (1 + i * 0.25) }); sfx.twinkle(i); },
  pebbles: (i) => { sfx.chime(i); tone(330 + i * 60, 0.3, { vol: 0.05, delay: 0.05 }); },
};
// What the dragon says as each ring breaks (by how many were already gone).
const DRAGON_SAYS = ['Hey! That was my shield!', 'Grr! Not another one!', 'Uh oh. Only the sun is left!'];
const DRAGON_SAY_S = 1.9; // into a shield's arrive, after the knight's praise
// The dragon peeks into every other castle room as the knight leaves.
const PEEK = [0.4, 0.88]; // part of the castle arrive phase

export const tinyKnight = {
  title: 'Tiny Knight',

  get drawsHands() {
    const s = this.engine?.state;
    // While Skip Scene shows, the engine draws the hand cursors so the child can aim at it.
    return (s === 'running' || s === 'grace') && this.mode !== 'end' && !this.skipShown;
  },

  get skipShown() { return this.mode === 'stop' && !(this.entryT > 0) && !!this.turn?.skipOpen; },

  start(engine) {
    this.engine = engine;
    this.engine.ui.prompt(null);
    this.moves = new Moves();
    // Grown-up help: shows after a while without a star; a real tap or click counts one move.
    // No data-hover, so a child's hand hovering over it never presses it.
    this.helpBtn = document.createElement('button');
    this.helpBtn.type = 'button';
    this.helpBtn.className = 'tk-help';
    this.helpBtn.textContent = 'Grown-ups: tap to count a move';
    this.helpBtn.style.cssText = 'position:fixed;right:16px;bottom:16px;display:none;padding:10px 16px;border-radius:14px;'
      + 'border:2px solid rgba(255,255,255,0.7);background:rgba(15,23,42,0.75);color:#fff;font:700 16px ui-rounded,system-ui,sans-serif;cursor:pointer';
    this.helpBtn.addEventListener('pointerdown', (e) => {
      if (!e.isTrusted) return;
      e.preventDefault();
      if (this.mode === 'stop' && this.turn?.helpOpen) this.turn.help();
    });
    engine.ui.gameLayer.appendChild(this.helpBtn);
    // Skip Scene: 10 s into the child's turn in any scene. The child holds a hand over it (the
    // arcade's usual dwell), or anyone clicks or taps it. Dwell only: a punch or a clap crossing
    // it never skips. Absolute, not fixed: hover.js can't see fixed elements.
    this.skipBtn = document.createElement('button');
    this.skipBtn.type = 'button';
    this.skipBtn.className = 'ma-btn tk-skip';
    this.skipBtn.dataset.hover = '';
    this.skipBtn.dataset.dwellOnly = '';
    this.skipBtn.dataset.say = 'Skip Scene';
    this.skipBtn.innerHTML = '<span>Skip Scene</span>';
    this.skipBtn.style.cssText = 'position:absolute;left:16px;bottom:16px;display:none;min-width:0;min-height:96px;padding:14px 28px;font-size:28px';
    this.skipBtn.addEventListener('click', () => {
      if (this.mode === 'stop' && this.turn?.skipOpen) this.turn.skip();
    });
    engine.ui.gameLayer.appendChild(this.skipBtn);
    // The 3D rooms (loading since the module loaded). The opening waits up to WORLD_WAIT_S for
    // them; if this computer can't do WebGL, or with ?flat=1, the 2D drawings are used.
    this.world = null;
    this.worldPending = true;
    this.worldWait = 0;
    loadThree()
      .then(([kit, rooms]) => { this.world = new rooms.World(kit); })
      .catch((err) => { if (!/flat=1/.test(err?.message)) console.warn('Tiny Knight: 3D unavailable, using 2D', err); })
      .finally(() => { this.worldPending = false; });
    this._onKey = (e) => this._key(e);
    addEventListener('keydown', this._onKey);
    addEventListener('keyup', this._onKey);
    this.reset();
  },

  stop() {
    this.helpBtn?.remove();
    this.skipBtn?.remove();
    removeEventListener('keydown', this._onKey);
    removeEventListener('keyup', this._onKey);
  },

  onPause() { this.keyHold = false; },
  onResume() {
    // Back from a pause: say again what's wanted. Nothing else moved while paused.
    const t = this.turn;
    if (this.mode === 'stop' && t?.inputOpen) say(t.stars ? t.s.remind[t.left] : t.s.cue, { force: true });
  },

  // A new adventure: fresh shuffle, no pennants, every ring back.
  reset() {
    loadThumbs(Object.keys(SCENES));
    this.kid = !!this.engine.input?.kidMode || !!settings.kidMode;
    ROUTE.newAdventure(null, { kid: this.kid, seen: stickers() });
    this.newStickers = []; // rooms that earned their sticker in this adventure
    // Playtest shortcut: ?room=moat opens the first adventure in that room.
    const want = new URLSearchParams(location.search).get('room');
    if (want && SCENES[want] && !this.roomForced) {
      this.roomForced = true;
      const kind = SCENES[want].kind;
      for (let q = 0; q < 500 && (kind === 'castle' ? ROUTE.castle[0] : kind === 'shield' ? ROUTE.shields[0] : want) !== want; q++) ROUTE.newAdventure(null, { kid: this.kid });
      // a rooftop scene: start on the roof with the climb done (and the rings broken, for the sunbeam)
      if (kind !== 'castle') {
        ROUTE.pennants = ROUTE.pos = ROUTE.castle.length;
        if (kind === 'final') { ROUTE.ringsBroken = ROUTE.shields.length; ROUTE.pos = ROUTE.stops.length - 1; }
      }
    }
    this.route = ROUTE;
    this.engine.finish(null);
    this.time = 0;
    this.mode = 'opening';
    this.openT = 0;
    this.turn = null;
    this.landT = [];
    this.parts = [];
    this.badgePop = 0;
    this.demoPulse = 0;
    this.nearShow = 0;
    this.wiggle = 0;
    this.keyRep = null;
    this.keyHold = false;
    this.lastKnight = null;
    this.flyPennant = null;
    this.saidOpen = {};
    this.moves.reset();
  },

  _key(e) {
    if (!this.engine?.sim || e.target.closest?.('input, select, textarea')) return;
    const k = e.key.toLowerCase();
    const down = e.type === 'keydown';
    if (k === ' ' || k === 'm') {
      if (k === ' ') e.preventDefault();
      if (down && !e.repeat) { this.keyRep = { dir: 0 }; audio(); }
      this.keyHold = down;
    } else if ((k === 'q' || k === 'e') && down && !e.repeat) {
      this.keyRep = { dir: k === 'q' ? -1 : 1 };
    }
  },

  // ---------- flow ----------
  _startStop(id) {
    this.turn = new Turn(id, { kid: this.kid });
    this.landT = [];
    this.moves.reset();
    this.fx = {}; // one-off moments in this stop that already happened
    this.flyPennant = null;
    this.entryT = SCENES[id].kind === 'shield' && this.route.ringsBroken === 0 ? ROOF_ENTRY_S : 0;
    if (this.entryT) { say('The rooftop door is open! Let\'s break the dragon\'s shield!', { force: true }); sfx.fanfare(); }
    this.mode = 'stop';
  },

  update(dt, input) {
    this.time += dt;
    this.W = input.W; this.H = input.H;
    this.badgePop = Math.max(0, this.badgePop - dt * 2.5);
    this.demoPulse = Math.max(0, this.demoPulse - dt);
    this.wiggle = Math.max(0, this.wiggle - dt);
    if (this.helpBtn) this.helpBtn.style.display = this.mode === 'stop' && !(this.entryT > 0) && this.turn?.helpOpen ? 'block' : 'none';
    if (this.skipBtn) this.skipBtn.style.display = this.skipShown ? '' : 'none';
    this._updateParts(dt);

    if (this.mode === 'opening') {
      // Hold the opening on a night sky until the 3D rooms are ready (a slow connection), so it
      // doesn't start in 2D and switch to 3D halfway through.
      if (this.worldPending && this.worldWait < WORLD_WAIT_S) { this.worldWait += dt; return; }
      this.openT += dt;
      const at = (s, fn) => { if (this.openT >= s && !this.saidOpen[s]) { this.saidOpen[s] = true; fn(); } };
      at(0.2, () => say('Oh no! The dragon took the sun!', { force: true }));
      at(1.6, () => sfx.whoosh());
      at(4.4, () => say('Help Tiny Knight climb the castle, and bring back the sun!', { force: true }));
      if (this.openT >= OPEN_S) this._startWalk(0);
      return;
    }

    if (this.mode === 'stop') {
      if (this.entryT > 0) { this.entryT -= dt; this.keyRep = null; return; }
      const turn = this.turn;
      const body = readBody(input);
      const key = this.keyRep || this.keyHold ? this._keyAct() : null;
      this.keyRep = null;
      // The detectors run every frame (so they always know the pose), but only count while it's
      // the child's turn.
      const act = this.moves.update(body, turn.s.move, { kid: this.kid, key, dt });
      const open = turn.inputOpen;
      // How close the attempt is: shown in the next star (rises fast, falls slowly).
      this.nearShow = open ? Math.max(this.moves.near, this.nearShow - dt * 1.2) : 0;
      this._moments(turn);
      const ev = turn.update(dt, open ? act : null, {
        away: !body.present && !key,
        near: open ? this.moves.near : 0,
        miss: open ? this.moves.miss : 0,
      });
      for (const e of ev) this._event(e);
      return;
    }

    if (this.mode === 'walk') { this._updateWalk(dt); return; }

    if (this.mode === 'book') { this._updateBook(dt); return; }

    if (this.mode === 'finale') {
      this.finT += dt;
      const at = (s, fn) => { if (this.finT >= s && !this.saidOpen['f' + s]) { this.saidOpen['f' + s] = true; fn(); } };
      at(0.6, () => sfx.whoosh());
      at(1.5, () => { sfx.hic(); say('Hic!', { force: true }); });
      at(2.3, () => { sfx.morning(); say('Good morning, sun!', { force: true }); });
      at(3.2, () => sfx.hic());
      if (this.finT >= FINALE_S) { if (this.newStickers.length) this._startBook(this.newStickers); else this._showEnd(); }
    }
  },

  // One-off moments during a stop's arrive phase: the knight's cheer, the dragon peeking in,
  // the dragon's reaction to a broken ring. Driven by turn time, so a pause just delays them.
  _moments(turn) {
    if (turn.phase !== 'arrive') return;
    const once = (key, fn) => { if (!this.fx[key]) { this.fx[key] = true; fn(); } };
    if (turn.s.kind === 'castle') {
      const k = turn.t / ARRIVE.castle;
      if (k >= 0.3) once('yay', () => sfx.yay());
      if (this._peeks() && k >= PEEK[0] + 0.03) once('peek', () => sfx.grumble());
    } else if (turn.s.kind === 'shield') {
      once('oof', () => sfx.oof());
      if (turn.t >= DRAGON_SAY_S) once('dragon', () => say(DRAGON_SAYS[Math.min(this.route.ringsBroken, 2)], { force: true }));
    }
  },

  // Does the dragon peek into this castle room? Every other room, starting with the second.
  _peeks() { return this.turn?.s.kind === 'castle' && this.route.pos % 2 === 1; },

  // Keyboard stand-in for this stop's move (simulator only).
  _keyAct() {
    const t = this.turn;
    if (t.s.hold) return { holding: this.keyHold };
    if (!this.keyRep) return null;
    let dir = this.keyRep.dir;
    if (t.s.move === 'lean' && !dir) dir = t.nextSide || -1;
    return { rep: true, dir };
  },

  _event(e) {
    const turn = this.turn, s = turn.s;
    switch (e.type) {
      case 'show':
        say('Watch me!', { force: true });
        break;
      case 'input':
        // A new set: forget anything half-done during the transition.
        this.moves.reset();
        this.badgePop = 1;
        say(e.text, { force: true });
        break;
      case 'star':
        sfx.star(e.n);
        this._sparkle(this.starPos?.[e.n - 1]);
        this.nearShow = 0;
        // The safety net counted it: praise the effort (a grown-up's tap just counts). A skip
        // fills every star at once without counting them out loud.
        if (e.helped !== 'skip') say(e.helped === 'trying' ? 'Great try! That counts!' : NUM[e.n], { force: true });
        break;
      case 'miss':
        this.wiggle = 0.6;
        sfx.almost();
        break;
      case 'almost':
        this.demoPulse = 2;
        say(e.text, { force: true });
        break;
      case 'other':
      case 'remind':
        this.demoPulse = 2;
        say(e.text, { force: true });
        break;
      case 'watch':
        // the set is full: the knight finishes his steps
        sfx.full();
        this.badgePop = 1;
        break;
      case 'land':
        this.landT[e.i] = this.time;
        (LAND_SFX[turn.id] || sfx.land)(e.i);
        break;
      case 'outro':
        if (s.kind === 'shield') sfx.pop();
        if (turn.id === 'wall') sfx.bonk();
        if (turn.id === 'drawbridge') sfx.thump();
        if (turn.id === 'well' || turn.id === 'cauldron') sfx.chime(1);
        if (turn.id === 'sunbeam') sfx.whoosh();
        break;
      case 'arrive':
        say(s.praise, { force: true });
        if (s.kind === 'castle') {
          if (addSticker(turn.id)) this.newStickers.push(turn.id);
          sfx.fanfare();
          this.flyPennant = { id: turn.id, slot: this.route.pennants };
        }
        break;
      case 'done': {
        this.lastKnight = this.knightAt;
        this.flyPennant = null;
        const next = this.route.complete(e.id);
        if (s.kind === 'final' || next === 'end') this._startFinale();
        else if (next && s.kind === 'castle') this._startWalk(this.route.pennants);
        else if (next) this._startStop(next);
        break;
      }
    }
  },

  // Walk from map point `from` (0 = the gate, j = the j-th room) to the next one.
  _startWalk(from) {
    const pts = mapPoints(this.W || 1280, this.H || 720, this.route.castle.length);
    const stairs = pts[from].row !== pts[from + 1].row;
    const walk = stairs ? WALK.stairs : WALK.flat;
    const start = from === 0 ? WALK.walk + 0.6 : WALK.walk;
    this.walk = { from, t: 0, start, end: start + walk, steps: 0, sounds: {} };
    this.walk.total = this.walk.end + WALK.hop + WALK.close;
    this.turn = null;
    this.keyRep = null;
    this.mode = 'walk';
  },

  _updateWalk(dt) {
    const w = this.walk;
    w.t += dt;
    const once = (key, at, fn) => { if (w.t >= at && !w.sounds[key]) { w.sounds[key] = true; fn(); } };
    if (w.from > 0) once('pop', WALK.pop[0], () => sfx.pop());
    // footsteps while walking
    if (w.t > w.start && w.t < w.end) {
      const n = Math.floor((w.t - w.start) / 0.26);
      if (n >= w.steps) { w.steps = n + 1; tone(n % 2 ? 620 : 540, 0.05, { type: 'triangle', vol: 0.05 }); }
    }
    once('arrive', w.end, () => sfx.chime(0));
    once('close', w.end + WALK.hop, () => sfx.whoosh());
    if (w.t >= w.total) this._startStop(this.route.current);
  },

  _drawWalk(ctx, input) {
    const { W, H } = input, w = this.walk, t = this.time;
    const k = ease(seg(w.t, w.start, w.end));
    const hop = w.t > w.end ? seg(w.t, w.end, w.end + WALK.hop) : 0;
    const o = {
      castle: this.route.castle, shields: this.route.shields, at: w.from, k, done: this.route.pennants,
      pop: seg(w.t, WALK.pop[0], WALK.pop[1]), t, hop: hop < 1 ? hop : 0,
    };
    // the picture centre of each stop on screen, for the sparkle and the spyglass
    let centre = null;
    if (this.world) {
      try {
        const r = this.world.drawWalk(ctx, { W, H, gy: H * 0.82, kh: H * 0.24, t }, o);
        centre = (i) => r.centres[i];
      } catch (err) { console.warn('Tiny Knight: 3D map failed, using 2D', err); this.world = null; }
    }
    if (!centre) {
      const { pts, cardH, lift } = walkMap(ctx, W, H, o);
      centre = (i) => ({ x: pts[i].x, y: pts[i].y - lift - cardH / 2 });
    }
    if (w.from > 0 && w.t > WALK.pop[0] + 0.3 && !w.sparkled) { w.sparkled = true; this._sparkle(centre(w.from), 14); }
    // the helmet: it's the knight's turn to move
    const br = H * 0.075;
    badge(ctx, br + H * 0.04, br + H * 0.025, br, 'knight', t, 0);
    // fade in, and at the end close in on the next point like a spyglass
    if (w.t < WALK.fade) { ctx.fillStyle = `rgba(5,7,13,${1 - w.t / WALK.fade})`; ctx.fillRect(0, 0, W, H); }
    const c = seg(w.t, w.end + WALK.hop, w.total);
    if (c > 0) {
      const p = centre(w.from + 1), rad = lerp(Math.hypot(W, H), 0, ease(c));
      ctx.fillStyle = '#05070d';
      ctx.beginPath(); ctx.rect(0, 0, W, H); ctx.arc(p.x, p.y, Math.max(0.1, rad), 0, TAU, true); ctx.fill();
    }
  },

  _startFinale() {
    this.mode = 'finale';
    this.finT = 0;
    this.lastKnight = this.knightAt;
  },

  // The sticker book, over the daylight castle: `fresh` stickers pop in one by one. Then the end
  // card, which can open the book again.
  _startBook(fresh = []) {
    this.engine.finish(null);
    this.mode = 'book';
    this.book = { t: 0, fresh, have: stickers(), popped: 0, at: null, said: false };
    if (fresh.length) say('New stickers for your sticker book!', { force: true });
  },

  _updateBook(dt) {
    const b = this.book, last = BOOK.first + b.fresh.length * BOOK.each;
    b.t += dt;
    while (b.popped < b.fresh.length && b.t >= BOOK.first + b.popped * BOOK.each + BOOK.pop) {
      sfx.star(b.popped + 1);
      this._sparkle(b.at?.[b.fresh[b.popped]], 14);
      b.popped++;
    }
    const full = b.have.length === CASTLE.length;
    if (full && !b.said && b.t >= last) {
      b.said = true;
      sfx.fanfare();
      say('Your sticker book is full! You found every room in the castle!', { force: true });
    }
    if (b.t >= last + BOOK.look + (full ? 2.4 : 0)) this._showEnd();
  },

  _drawBook(ctx, input) {
    this._drawFinale(ctx, input);
    const { W, H } = input, b = this.book;
    ctx.fillStyle = `rgba(5,7,13,${0.45 * clamp(b.t / BOOK.open)})`; ctx.fillRect(0, 0, W, H);
    const full = b.have.length === CASTLE.length ? seg(b.t, BOOK.first + b.fresh.length * BOOK.each, BOOK.first + b.fresh.length * BOOK.each + 0.4) : 0;
    b.at = stickerBook(ctx, W, H, {
      ids: CASTLE, have: b.have, full, k: clamp(b.t / BOOK.open),
      fresh: b.fresh.map((id, i) => ({ id, k: clamp((b.t - BOOK.first - i * BOOK.each) / BOOK.pop) })),
    });
  },

  _showEnd() {
    if (this.mode === 'end') return;
    this.mode = 'end';
    this.endT = 0;
    this.engine.finish({
      title: 'You brought back the sun!',
      // (written out, not built, so the voice script can record both; KID_CLIMB is 4)
      line: this.route.castle.length === KID_CLIMB ? 'Four pennants, three rings, one big sunbeam!' : 'Seven pennants, three rings, one big sunbeam!',
      say: 'You brought back the sun! Hooray for Tiny Knight!',
      compact: true,
      again: { onClick: () => this.reset() },
      extra: [{ label: 'Sticker book', say: 'Sticker book', icon: BOOK_ICON, onClick: () => this._startBook() }],
    });
  },

  // ---------- particles ----------
  _sparkle(p, n = 12, cols = ['#fde047', '#fff', '#f9a8d4', '#67e8f9']) {
    if (!p) return;
    for (let i = 0; i < n; i++) {
      const a = Math.random() * TAU, sp = (0.15 + Math.random() * 0.35) * this.H;
      this.parts.push({ x: p.x, y: p.y, vx: Math.cos(a) * sp, vy: Math.sin(a) * sp - this.H * 0.15, t: 0, life: 0.5 + Math.random() * 0.4, col: cols[i % cols.length], r: (0.005 + Math.random() * 0.006) * this.H });
    }
  },
  _updateParts(dt) {
    for (const p of this.parts) { p.t += dt; p.x += p.vx * dt; p.y += p.vy * dt; p.vy += this.H * 1.1 * dt; }
    this.parts = this.parts.filter((p) => p.t < p.life);
  },

  // ---------- drawing ----------
  _view(input) {
    const { W, H } = input;
    // The rooms see the knight's side of the turn: once he's started moving, the room shows his
    // steps (landings lit, the path he's taken), even while the child is still earning the rest.
    const turn = this.turn;
    // While he shows the move, the room still looks as it did when it faded in.
    const phase = !turn ? null : turn.phase === 'show' ? 'intro' : turn.phase === 'input' && (turn.played > 0 || turn.cur >= 0) ? 'watch' : null;
    const view = phase ? Object.create(turn, { phase: { value: phase } }) : turn;
    const v = { W, H, gy: H * 0.82, kh: H * 0.24, t: this.time, turn: view };
    v.landAge = (i) => (this.landT[i] === undefined ? 99 : this.time - this.landT[i]);
    return v;
  },

  render(ctx, input) {
    const { W, H } = input;
    this.W = W; this.H = H;
    ctx.save();
    if (this.mode === 'opening') this._drawOpening(ctx, input);
    else if (this.mode === 'stop') this._drawStop(ctx, input);
    else if (this.mode === 'walk') this._drawWalk(ctx, input);
    else if (this.mode === 'book') this._drawBook(ctx, input);
    else this._drawFinale(ctx, input);
    for (const p of this.parts) {
      ctx.globalAlpha = Math.max(0, 1 - p.t / p.life);
      ctx.fillStyle = p.col;
      ctx.beginPath(); ctx.arc(p.x, p.y, p.r, 0, TAU); ctx.fill();
    }
    ctx.globalAlpha = 1;
    ctx.restore();
    if (this.mode !== 'opening') this._drawSelfView(ctx, input);
  },

  _drawStop(ctx, input) {
    const v = this._view(input), { W, H } = v, turn = this.turn, s = turn.s;
    const placed = (art) => (turn.showing >= 0 ? showMove(art.knight(v), s.move, turn.showing, v) : art.knight(v));
    let kpos, in3d = s.kind === 'castle' && this.world?.has(turn.id);
    const peek = turn.phase === 'arrive' && this._peeks() ? this._peekState(v, turn.t / ARRIVE.castle) : null;
    if (in3d) {
      const art = ROOMS[turn.id];
      if (turn.phase === 'arrive' || turn.phase === 'done') kpos = arriveKnight(art, v, turn.phase === 'done' ? 1 : turn.t / ARRIVE.castle, COLOUR[turn.id]);
      else kpos = placed(art);
      try { kpos = this.world.drawRoom(ctx, turn.id, v, kpos, { peek }); } catch (err) {
        console.warn('Tiny Knight: 3D room failed, using 2D', err); this.world = null; in3d = false; art.draw(ctx, v);
      }
    } else if (s.kind === 'castle') {
      const art = ROOMS[turn.id];
      art.draw(ctx, v);
      if (turn.phase === 'arrive' || turn.phase === 'done') {
        const k = turn.phase === 'done' ? 1 : turn.t / ARRIVE.castle;
        kpos = arriveKnight(art, v, k, COLOUR[turn.id]);
        // planted pennant stays in the ground until it flies up to the map
        const e = art.end(v);
        if (k >= 0.22 && k < 0.3) pennant(ctx, e.x + v.kh * 0.25, e.y, v.kh * 0.62, COLOUR[turn.id], v.t * 4);
      } else kpos = placed(art);
    } else {
      kpos = this._drawRoof(ctx, v);
      in3d = !!kpos.in3d;
    }
    this.knightAt = { x: kpos.x / W, y: kpos.y };
    if (!in3d) {
      knight(ctx, kpos.x, kpos.y, v.kh, kpos.pose);
      // things in a room that sit in front of the knight (pillars it slides behind, a hobby horse)
      if (s.kind === 'castle' && ROOMS[turn.id].front) ROOMS[turn.id].front(ctx, v, kpos);
    }
    if (peek) this._drawPeek(ctx, v, peek, in3d);
    this._drawHud(ctx, v, kpos);
    // Fades: in at the start of each stop, out at the end of a castle room.
    let dark = 0;
    if (turn.phase === 'intro' && s.kind === 'castle') dark = 1 - ease(turn.t / 1.0);
    if (turn.phase === 'arrive' && s.kind === 'castle') dark = seg(turn.t / ARRIVE.castle, 0.86, 1);
    if (turn.phase === 'done' && s.kind === 'castle') dark = 1;
    if (this.entryT > 0) dark = clamp(this.entryT / ROOF_ENTRY_S - 0.55) * 2.2;
    if (dark > 0) { ctx.fillStyle = `rgba(5,7,13,${clamp(dark)})`; ctx.fillRect(0, 0, W, H); }
  },

  // The dragon peeks in from the left edge as the knight leaves a room, gasps, and ducks away.
  _peekState(v, k) {
    const { H, gy } = v, s = H * 0.26;
    const p = ease(seg(k, PEEK[0], PEEK[0] + 0.1)) * (1 - ease(seg(k, PEEK[1] - 0.12, PEEK[1])));
    if (p <= 0) return null;
    return {
      k, s, x: lerp(-s * 0.55, s * 0.08, p), y: gy + s * 0.02,
      mouth: seg(k, PEEK[0] + 0.05, PEEK[0] + 0.12) * (1 - seg(k, PEEK[0] + 0.2, PEEK[0] + 0.3)),
    };
  },
  _drawPeek(ctx, v, P, in3d) {
    const { t } = v, { k, s, x, y } = P;
    if (!in3d) dragon(ctx, x, y, s, { t, flip: true, look: -1, worried: true, blink: false, mouth: P.mouth });
    const bang = seg(k, PEEK[0] + 0.06, PEEK[0] + 0.1) * (1 - seg(k, PEEK[0] + 0.3, PEEK[0] + 0.36));
    if (bang > 0) {
      ctx.save();
      ctx.globalAlpha *= bang;
      ctx.font = `900 ${s * 0.32}px ui-rounded, system-ui, sans-serif`;
      ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
      ctx.lineWidth = s * 0.04; ctx.strokeStyle = '#1e1b4b'; ctx.fillStyle = '#fde047';
      const bx = x + s * 0.3, by = y - s * 1.05 - bang * s * 0.05;
      ctx.strokeText('!', bx, by); ctx.fillText('!', bx, by);
      ctx.restore();
    }
  },

  // ---------- rooftop ----------
  _drawRoof(ctx, v) {
    const S = this._roofState(v);
    if (this.world) {
      try { return this.world.drawRoof(ctx, v, S); } catch (err) { console.warn('Tiny Knight: 3D roof failed, using 2D', err); this.world = null; }
    }
    this._drawRoof2d(ctx, v, S);
    return S.knight;
  },

  // Everything happening on the roof this frame, in screen pixels, for the 2D or the 3D roof.
  _roofState(v) {
    const { W, H, gy, kh, t } = v, turn = v.turn, R = ROOF, route = this.route;
    const { i, k } = turn.play;
    const id = turn.id, ph = turn.phase;
    const S = { id, sunX: R.sunX * W, sunR: H * 0.075, rings: R.rings(route, turn, v), ringsBroken: route.ringsBroken };
    // sun position and brightness
    S.sy = R.sunY * H; S.bright = 0.25 + route.ringsBroken * 0.15;
    if (id === 'sunbeam') {
      const lifted = i > 0 || ph === 'outro' || ph === 'done' ? 1 : i === 0 ? ease(seg(k, 0.3, 0.9)) : 0;
      S.sy = lerp(R.sunY * H, H * 0.27, lifted);
      S.bright = lerp(0.7, 1, lifted);
    }
    // crystal switches
    if (id === 'crystal') {
      S.switches = R.switches.map((sx, j) => ({
        x: sx * W, lit: turn.landed > j || ph === 'arrive', hint: ph === 'input' && turn.stars > j,
        beam: ph === 'outro' ? 0.8 : ph === 'arrive' && turn.t < 0.5 ? 0.8 - turn.t : 0,
      }));
    }
    // the dragon waits patiently on its perch; a broken ring makes it jump, flap, then grumble
    const sparkStep = id === 'sparks' && ph === 'watch' && i >= 0;
    const hit = turn.s.kind === 'shield' && ph === 'arrive' ? turn.t : -1;
    const talking = hit >= DRAGON_SAY_S && hit < DRAGON_SAY_S + 1.4;
    let mouth = sparkStep ? bump(seg(k, 0, 0.25)) : 0;
    if (hit >= 0 && hit < 0.7) mouth = 1;
    if (talking) mouth = 0.5 + 0.5 * Math.sin(t * 18);
    S.dragon = {
      x: R.dragonX * W, y: gy - H * 0.13 - (hit >= 0 ? bump(seg(hit, 0, 0.7)) * H * 0.07 : 0), size: H * 0.28,
      o: { t, blink: hit < 0 && (t % 4.2) < 0.15, mouth, flap: hit >= 0 && hit < 1.5 ? t * 16 : undefined, worried: route.ringsBroken >= 2 || id === 'sunbeam' || hit >= 0, look: -1 },
    };
    // the golden wave of the sunbeam
    S.wave = id === 'sunbeam' && (i === 1 || ph === 'outro' || ph === 'done') ? (i === 1 ? seg(k, 0.35, 1) : 1) : 0;

    // where the knight is
    const home = R.home * W;
    let x = home, y = gy, pose = { blink: (t % 3.4) < 0.12 };
    if (ph === 'intro' && this.lastKnight) {
      const from = this.lastKnight.x * W, a = ease(turn.t / 1.2);
      x = lerp(from, home, a); y = lerp(Math.min(this.lastKnight.y, gy), gy, a);
      pose = { walk: a < 1 ? t * 11 : null, face: from > home + 2 && a < 1 ? -1 : 1 };
    }
    if (this.entryT > 0) { x = lerp(-kh, home, ease(1 - this.entryT / ROOF_ENTRY_S)); pose = { walk: t * 11 }; }
    if (id === 'crystal') {
      const P = [R.home, ...R.switches];
      if (i >= 0 && ph === 'watch') {
        const a = seg(k, 0, 0.8), j = Math.min(i, 1);
        x = lerp(P[j], P[j + 1], ease(a)) * W; y = gy - kh * 0.1 * seg(a, 0.6, 1) - bump(a) * H * 0.15;
        pose = { arm: 'cheer', armK: bump(a), air: bump(a), crouch: k > 0.8 ? bump(seg(k, 0.8, 1)) * 0.4 : 0 };
      } else if (ph !== 'intro' && ph !== 'input' && !(ph === 'watch' && i < 0)) {
        x = P[2] * W; y = gy - kh * 0.1;
      }
    }
    if (id === 'sparks' && ph === 'watch' && i >= 0) {
      const dir = turn.actions[i]?.dir || 1;
      pose = { lean: dir * ease(seg(k, 0.2, 0.38)) * (1 - ease(seg(k, 0.55, 0.7))), arm: 'shield' };
      // the spark: dragon → past the knight → bounces off the wall → back up into the ring
      const mouthP = { x: R.dragonX * W - H * 0.13, y: gy - H * 0.32 };
      const head = { x: home + dir * -kh * 0.05, y: gy - kh * 0.7 };
      const wall = { x: W * 0.04, y: gy - kh * 0.6 };
      const ring = { x: R.sunX * W - H * 0.13, y: R.sunY * H + H * 0.12 };
      if (k < 0.4) { const a = k / 0.4; S.spark = { x: lerp(mouthP.x, head.x, a), y: lerp(mouthP.y, head.y, a) - bump(a) * H * 0.08 }; }
      else if (k < 0.5) { const a = (k - 0.4) / 0.1; S.spark = { x: lerp(head.x, wall.x, a), y: lerp(head.y, wall.y, a) }; }
      else if (k < 0.75) { const a = (k - 0.5) / 0.25; S.spark = { x: lerp(wall.x, ring.x, a), y: lerp(wall.y, ring.y, a) - bump(a) * H * 0.25 }; }
    } else if (id === 'sparks' && (ph === 'watch' || ph === 'outro')) pose = { arm: 'shield' };
    if (id === 'stars' && ph === 'watch' && i >= 0) {
      pose = { arm: 'punch', armK: bump(seg(k, 0.1, 0.6)), lean: bump(seg(k, 0.1, 0.6)) * 0.12 };
      if (k > 0.3 && k < 0.6) {
        const a = (k - 0.3) / 0.3;
        const from = { x: home + kh * 0.35, y: gy - kh * 0.45 }, to = { x: R.sunX * W - H * 0.12, y: R.sunY * H - H * 0.12 };
        S.shot = { x: lerp(from.x, to.x, a), y: lerp(from.y, to.y, a), r: H * (0.025 + a * 0.02), a };
      }
    }
    if (id === 'spool' || id === 'tug') {
      // the ring being wound off onto a spool, or lassoed and pulled off the sun
      const ring = route.ringsBroken;
      S.ringRad = H * 0.075 * [2.55, 2.1, 1.65][ring];
      S.ringCol = ['#67e8f9', '#a78bfa', '#f0abfc'][ring];
      const live = ph !== 'arrive' && ph !== 'done';
      if (id === 'spool') {
        const un = R.progress(turn, 0.1, 0.9);
        S.spool = { un, x: R.spoolX * W, y: gy - kh * 0.3, thread: live && un > 0 && un < 1 };
        if (ph === 'watch' && i >= 0) pose = { arm: 'crank', armK: un * turn.target };
      } else {
        const pk = R.pullK(turn), tug = R.progress(turn, 0.1, 0.6) * (ph === 'watch' ? 0.75 : 1);
        const hand = { x: home + kh * 0.14, y: gy - kh * 0.43 + lerp(-kh * 0.3, kh * 0.1, pk) };
        const grab = { x: R.sunX * W - tug * H * 0.075 * 1.1 - S.ringRad, y: S.sy + tug * H * 0.075 * 0.5 };
        S.lasso = { hand, grab, pk, tug, show: (ph === 'watch' && (i >= 0 || k > 0.5)) || ph === 'outro' };
        if (ph === 'watch' && i < 0 && k > 0.2) pose = { arm: 'pull', armK: 0 };
        if (ph === 'watch' && i >= 0) pose = { arm: 'pull', armK: pk, lean: -pk * 0.2, crouch: pk * 0.15 };
      }
    }
    if (id === 'sunbeam' && ph === 'watch' && i >= 0) pose = { arm: 'reach', armK: ease(seg(k, 0.1, 0.35)) * (1 - ease(seg(k, 0.85, 1))) };
    if (id === 'sunbeam' && (ph === 'outro' || ph === 'done')) pose = { arm: 'cheer', armK: 1 };
    S.knight = { x, y, pose };
    if (this.turn.showing >= 0) S.knight = showMove({ x: home, y: gy, pose: {} }, this.turn.s.move, this.turn.showing, v);
    return S;
  },

  _drawRoof2d(ctx, v, S) {
    const { W, H, gy, kh, t } = v, R = ROOF;
    R.back(ctx, v);
    for (const sw of S.switches || []) {
      const x = sw.x;
      ctx.fillStyle = sw.lit ? '#67e8f9' : sw.hint ? '#a5f3fc' : '#155e75';
      ctx.shadowColor = '#67e8f9'; ctx.shadowBlur = sw.lit ? 25 : 0;
      ctx.beginPath(); ctx.moveTo(x - kh * 0.16, gy); ctx.lineTo(x - kh * 0.1, gy - kh * 0.1); ctx.lineTo(x + kh * 0.1, gy - kh * 0.1); ctx.lineTo(x + kh * 0.16, gy); ctx.closePath(); ctx.fill();
      ctx.shadowBlur = 0;
      if (sw.beam > 0) {
        ctx.strokeStyle = `rgba(165,243,252,${sw.beam})`; ctx.lineWidth = 6;
        ctx.beginPath(); ctx.moveTo(x, gy - kh * 0.1); ctx.lineTo(S.sunX, S.sy + H * 0.09 * 2.55); ctx.stroke();
      }
    }
    sun(ctx, S.sunX, S.sy, S.sunR, { t, bright: S.bright, rings: S.rings, drawIcon: icon });
    const D = S.dragon;
    dragon(ctx, D.x, D.y, D.size, D.o);
    if (S.wave > 0) {
      const r = S.wave * W * 1.3;
      const g = ctx.createRadialGradient(S.sunX, S.sy, r * 0.7, S.sunX, S.sy, Math.max(1, r));
      g.addColorStop(0, 'rgba(253,224,71,0)'); g.addColorStop(0.8, 'rgba(253,224,71,0.55)'); g.addColorStop(1, 'rgba(253,224,71,0)');
      ctx.fillStyle = g; ctx.fillRect(0, 0, W, H);
    }
    if (S.spark) { star(ctx, S.spark.x, S.spark.y, H * 0.03, '#fb7185', '#fff', 2); star(ctx, S.spark.x, S.spark.y, H * 0.012, '#fff'); }
    if (S.shot) star(ctx, S.shot.x, S.shot.y, S.shot.r, '#fde047', '#fff', 2);
    if (S.spool) {
      const { un, x: sx, y: sy2 } = S.spool, col = S.ringCol;
      ctx.fillStyle = '#57534e'; ctx.fillRect(sx - kh * 0.03, sy2, kh * 0.06, gy - sy2);
      ctx.fillStyle = col; ctx.beginPath(); ctx.arc(sx, sy2, kh * (0.05 + 0.1 * un), 0, TAU); ctx.fill();
      ctx.save(); ctx.translate(sx, sy2); ctx.rotate(un * TAU * 4);
      ctx.strokeStyle = '#7c3aed'; ctx.lineWidth = kh * 0.03; ctx.beginPath(); ctx.arc(0, 0, kh * 0.17, 0, TAU); ctx.stroke();
      ctx.beginPath(); ctx.moveTo(-kh * 0.17, 0); ctx.lineTo(kh * 0.17, 0); ctx.stroke();
      ctx.restore();
      if (S.spool.thread) {
        const a = Math.PI / 2 + un * TAU;
        ctx.strokeStyle = col; ctx.lineWidth = H * 0.008;
        ctx.beginPath(); ctx.moveTo(S.sunX + Math.cos(a) * S.ringRad, S.sy + Math.sin(a) * S.ringRad); ctx.lineTo(sx, sy2); ctx.stroke();
      }
    }
    if (S.lasso?.show) {
      const { hand, grab, pk } = S.lasso;
      ctx.strokeStyle = '#fdba74'; ctx.lineWidth = H * 0.008;
      ctx.beginPath(); ctx.moveTo(hand.x, hand.y);
      ctx.quadraticCurveTo((hand.x + grab.x) / 2, Math.max(hand.y, grab.y) + H * 0.05 * (1 - pk), grab.x, grab.y); ctx.stroke();
      ctx.beginPath(); ctx.ellipse(grab.x, grab.y, H * 0.025, H * 0.04, 0, 0, TAU); ctx.stroke();
    }
  },

  // ---------- HUD: turn badge, castle map, stars, demonstration, cue ----------
  _drawHud(ctx, v, kpos) {
    const { W, H, t } = v, turn = this.turn, s = turn.s, route = this.route;
    const br = H * 0.075;
    // castle map with the pennant slots and the rooftop door
    const mapX0 = br * 2 + H * 0.12, mapX1 = W - H * 0.14, mapY = H * 0.075, sr = H * 0.032;
    const hide = this.flyPennant && turn.phase === 'arrive' && turn.t / ARRIVE.castle < 0.55 ? this.flyPennant.slot : -1;
    const filled = route.pennants + (this.flyPennant && turn.phase === 'arrive' ? 1 : 0);
    const map = castleMap(ctx, mapX0, mapX1, mapY, sr, {
      castle: route.castle, pennants: filled, onRoof: route.onRoof, t, hide,
      current: route.onRoof ? -1 : route.pos,
    });
    // rings still on the sun, beside the door
    if (route.onRoof) {
      for (let r = 0; r < 3; r++) {
        ctx.strokeStyle = r < route.ringsBroken ? 'rgba(255,255,255,0.15)' : ['#67e8f9', '#a78bfa', '#f0abfc'][r];
        ctx.lineWidth = 4;
        ctx.beginPath(); ctx.arc(map.door.x - sr * 2.4, mapY + sr * 1.9, sr * (0.9 - r * 0.25), 0, TAU); ctx.stroke();
      }
    }
    // the pennant flying up from the knight to its slot
    if (this.flyPennant && turn.phase === 'arrive') {
      const k = seg(turn.t / ARRIVE.castle, 0.25, 0.55);
      if (k > 0 && k < 1) {
        const art = ROOMS[turn.id], e = art.end(v), slot = map.slots[this.flyPennant.slot];
        const x = lerp(e.x + v.kh * 0.25, slot.x, ease(k)), y = lerp(e.y, slot.y + sr * 0.6, ease(k)) - bump(k) * H * 0.1;
        pennant(ctx, x, y, lerp(v.kh * 0.62, sr * 1.3, ease(k)), COLOUR[turn.id], t * 5);
        if (k > 0.9 && !this.flyPennant.sparkled) { this.flyPennant.sparkled = true; this._sparkle(slot, 16); }
      }
    }
    // whose turn: child (input) or helmet (knight)
    const whose = this.entryT > 0 ? 'knight' : turn.whose;
    badge(ctx, br + H * 0.04, br + H * 0.025, br, whose, t, this.badgePop);

    // stars above the knight
    const showStars = ['show', 'input', 'lock', 'watch', 'outro'].includes(turn.phase) || (turn.phase === 'intro' && turn.t > 0.6);
    this.starPos = [];
    if (showStars) {
      const n = turn.target, r = H * 0.034, gap = r * 2.7;
      const kx = clamp(kpos.x, gap * n / 2 + 20, W - gap * n / 2 - H * 0.25);
      const top = Math.max(H * 0.22, kpos.y - v.kh * 1.25 - H * 0.05 - (kpos.pose?.lift || 0));
      for (let j = 0; j < n; j++) {
        const x = kx + (j - (n - 1) / 2) * gap, y = top;
        this.starPos.push({ x, y });
        const filled = j < turn.stars;
        const age = this.landT[j] === undefined ? 99 : this.time - this.landT[j];
        const flash = age < 0.5 ? 1 - age / 0.5 : 0;
        const r2 = r * (filled ? 1.1 : 0.9) * (1 + flash * 0.6);
        const next = j === turn.stars && turn.phase === 'input';
        // a near miss wiggles the star that was almost earned
        const wx = next && this.wiggle > 0 ? Math.sin(this.wiggle * 40) * r * 0.25 * (this.wiggle / 0.6) : 0;
        if (flash > 0) {
          const g = ctx.createRadialGradient(x, y, 1, x, y, r * 3);
          g.addColorStop(0, `rgba(255,255,255,${0.8 * flash})`); g.addColorStop(1, 'rgba(255,255,255,0)');
          ctx.fillStyle = g; ctx.beginPath(); ctx.arc(x, y, r * 3, 0, TAU); ctx.fill();
        }
        if (s.hold && j === turn.stars && turn.phase === 'input') {
          // the star that is filling: a gold arc for the part of the second held so far
          const part = turn.held - Math.floor(turn.held);
          star(ctx, x, y, r2, 'rgba(255,255,255,0.25)', 'rgba(255,255,255,0.8)', 3);
          ctx.strokeStyle = '#fde047'; ctx.lineWidth = 5;
          ctx.beginPath(); ctx.arc(x, y, r * 1.4, -Math.PI / 2, -Math.PI / 2 + part * TAU); ctx.stroke();
        } else {
          star(ctx, x + wx, y, r2, filled ? '#fde047' : 'rgba(255,255,255,0.25)', filled ? '#ca8a04' : 'rgba(255,255,255,0.8)', 3);
          if (next && this.nearShow > 0.05) {
            // the next star fills from the bottom as the move gets close to counting
            const h = r2 * 2 * 0.85 * this.nearShow; // never looks quite full: full means earned
            ctx.save();
            ctx.beginPath(); ctx.rect(x + wx - r2 * 1.2, y + r2 - h, r2 * 2.4, h); ctx.clip();
            star(ctx, x + wx, y, r2, 'rgba(253,224,71,0.5)', 'rgba(255,255,255,0.8)', 3);
            ctx.restore();
          }
        }
      }
      // the looping demonstration beside the stars, while it's the child's turn
      if (turn.phase === 'input' || turn.phase === 'intro' || turn.phase === 'show') {
        const pulse = this.demoPulse > 0 ? 1 + 0.12 * Math.sin(this.demoPulse * 10) + 0.15 : 1;
        const cs = H * 0.17 * pulse;
        let cx = kx + gap * n / 2 + cs * 0.7;
        if (cx + cs * 0.6 > W - 10) cx = kx - gap * n / 2 - cs * 0.7;
        const cy = top + cs * 0.15;
        ctx.fillStyle = this.demoPulse > 0 ? 'rgba(22,163,74,0.9)' : 'rgba(15,23,42,0.6)';
        ctx.strokeStyle = '#fff'; ctx.lineWidth = 3;
        ctx.beginPath(); ctx.roundRect(cx - cs * 0.5, cy - cs * 0.55, cs, cs, cs * 0.18); ctx.fill(); ctx.stroke();
        const loop = (t / (s.hold ? 2.4 : 1.2)) % 1;
        child(ctx, cx, cy + cs * 0.38, cs * 0.8, s.move, loop, { side: turn.nextSide });
        if (turn.nextSide) {
          // the side to lean to next, lit up
          const ax = cx + turn.nextSide * cs * 0.36, ay = cy - cs * 0.3;
          ctx.fillStyle = '#fde047';
          ctx.beginPath(); ctx.moveTo(ax + turn.nextSide * cs * 0.12, ay); ctx.lineTo(ax, ay - cs * 0.09); ctx.lineTo(ax, ay + cs * 0.09); ctx.fill();
        }
      }
    }

    // the cue, written as well as spoken (reading is optional: the pictures carry it)
    let text = null;
    if (turn.phase === 'input') text = turn.stars ? s.remind[turn.left] : s.cue;
    if (text && this.engine.state !== 'grace') {
      ctx.font = `800 ${H / 17}px ui-rounded, system-ui, sans-serif`;
      ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
      const tw = ctx.measureText(text).width, y = H * 0.94;
      ctx.fillStyle = 'rgba(15,23,42,0.7)';
      ctx.beginPath(); ctx.roundRect(W / 2 - tw / 2 - H * 0.04, y - H * 0.04, tw + H * 0.08, H * 0.08, H * 0.04); ctx.fill();
      ctx.fillStyle = turn.phase === 'input' ? '#bbf7d0' : '#fde68a';
      ctx.fillText(text, W / 2, y);
    }
  },

  // ---------- opening ----------
  _drawOpening(ctx, input) {
    const { W, H } = input, t = this.time, o = this.openT, gy = H * 0.82;
    const night = seg(o, 2.2, 4.0);
    const v = { W, H, gy, kh: H * 0.24, t };
    if (this.worldPending && o === 0) { ctx.fillStyle = '#0b1033'; ctx.fillRect(0, 0, W, H); return; }
    if (this.world) {
      try {
        this.world.drawOpening(ctx, v, o);
        if (o > 5.0) { ctx.fillStyle = `rgba(5,7,13,${seg(o, 5.0, OPEN_S)})`; ctx.fillRect(0, 0, W, H); }
        return;
      } catch (err) { console.warn('Tiny Knight: 3D opening failed, using 2D', err); this.world = null; }
    }
    ROOF.back(ctx, v, { day: 1 - night });
    // the castle in the distance
    ctx.fillStyle = night > 0.5 ? '#2e2a55' : '#a8a29e';
    const cx = W * 0.62;
    ctx.fillRect(cx - H * 0.18, gy - H * 0.42, H * 0.36, H * 0.42);
    for (let q = 0; q < 5; q++) ctx.fillRect(cx - H * 0.18 + q * H * 0.08, gy - H * 0.46, H * 0.04, H * 0.04);
    ctx.fillRect(cx - H * 0.05, gy - H * 0.6, H * 0.1, H * 0.2);
    // the sun, grabbed and wrapped in rings, then carried to the castle top
    const sunHome = { x: W * 0.28, y: H * 0.26 }, top = { x: cx, y: gy - H * 0.72 };
    const carry = ease(seg(o, 2.4, 4.0));
    const sp = { x: lerp(sunHome.x, top.x, carry), y: lerp(sunHome.y, top.y, carry) - bump(carry) * H * 0.1 };
    const rings = [0, 1, 2].map((r) => ({ gone: o < 1.6 + r * 0.25 }));
    sun(ctx, sp.x, sp.y, H * 0.06 * (1 - carry * 0.3), { t, bright: 1 - night * 0.7, rings });
    // the dragon swoops in
    const inK = ease(seg(o, 0, 1.6));
    let dx = lerp(W * 1.15, sp.x + H * 0.12, inK), dy = lerp(H * 0.15, sp.y + H * 0.1, inK);
    if (o > 2.4) { dx = sp.x + H * 0.12; dy = sp.y + H * 0.12; }
    if (o > 4.0) { const a = seg(o, 4.0, 5.0); dx += a * W * 0.6; dy -= a * H * 0.4; }
    if (o < 5.2) dragon(ctx, dx, dy, H * 0.22, { t, flap: t * 9, look: -1 });
    if (o > 5.0) { ctx.fillStyle = `rgba(5,7,13,${seg(o, 5.0, OPEN_S)})`; ctx.fillRect(0, 0, W, H); }
  },

  // ---------- finale: the dragon tumbles, morning returns, pan down the castle ----------
  _drawFinale(ctx, input) {
    const { W, H } = input, t = this.time, f = this.mode === 'end' || this.mode === 'book' ? FINALE_S : this.finT, gy = H * 0.82;
    const v = { W, H, gy, kh: H * 0.24, t };
    const floorH = H * 0.42, floors = this.route.castle.length;
    const panK = ease(seg(f, 3.8, 10.2)), pan = panK * (floors * floorH + H * 0.42);
    const flash = 1 - seg(f, 0, 1.2);
    if (this.world) {
      try {
        const kx = (this.lastKnight?.x ?? ROOF.home) * W;
        const hicAt = this.world.drawFinale(ctx, v, f, panK, {
          castle: this.route.castle, knightX: kx,
          pose: { arm: 'cheer', armK: 1, lift: Math.abs(Math.sin(t * 5)) * H * 0.02 * (f > 1.5 ? 1 : 0) },
        });
        if (f > 1.5 && f < 4.2) this._hic(ctx, H, hicAt.x, hicAt.y, clamp((4.2 - f) * 2));
        if (flash > 0) { ctx.fillStyle = `rgba(254,243,199,${flash * 0.9})`; ctx.fillRect(0, 0, W, H); }
        return;
      } catch (err) { console.warn('Tiny Knight: 3D finale failed, using 2D', err); this.world = null; }
    }
    ctx.save();
    ctx.translate(0, -pan);
    // ---- roof (top of the world) ----
    const day = ease(seg(f, 1.0, 3.4));
    ROOF.back(ctx, v, { day });
    const sunK = ease(seg(f, 0.8, 3.0));
    sun(ctx, lerp(ROOF.sunX * W, W * 0.5, sunK), lerp(H * 0.27, H * 0.16, sunK), H * 0.075, { t, bright: 1 });
    // the giant nest the dragon lands in
    const nx = W * 0.8, ny = gy + H * 0.01;
    ctx.fillStyle = '#92400e';
    ctx.beginPath(); ctx.ellipse(nx, ny - H * 0.03, H * 0.2, H * 0.07, 0, 0, TAU); ctx.fill();
    ctx.strokeStyle = '#78350f'; ctx.lineWidth = 3;
    for (let q = 0; q < 9; q++) { ctx.beginPath(); ctx.moveTo(nx - H * 0.2 + q * H * 0.05, ny - H * 0.08); ctx.lineTo(nx - H * 0.16 + q * H * 0.04, ny); ctx.stroke(); }
    // the dragon: blasted off its perch, tumbling, into the nest with a hiccup
    const g = ease(seg(f, 0, 1.4));
    const from = { x: ROOF.dragonX * W, y: gy - H * 0.13 }, to = { x: nx, y: ny - H * 0.05 };
    const hic = f > 1.5 ? Math.max(0, Math.sin((f - 1.5) * 3)) * (f < 4 ? 1 : 0) : 0;
    dragon(ctx, lerp(from.x, to.x, g), lerp(from.y, to.y, g) - bump(g) * H * 0.3 - hic * H * 0.03, H * 0.26, {
      t, spin: g < 1 ? g * TAU * 2 : 0, blink: f > 1.4 && f < 1.7, mouth: hic * 0.6, worried: f < 2, look: -1,
    });
    if (f > 1.5 && f < 4.2) this._hic(ctx, H, nx - H * 0.2, ny - H * 0.33, clamp((4.2 - f) * 2));
    // the knight cheers on the roof
    const kx = (this.lastKnight?.x ?? ROOF.home) * W;
    knight(ctx, kx, gy, v.kh, { arm: 'cheer', armK: 1, lift: Math.abs(Math.sin(t * 5)) * H * 0.02 * (f > 1.5 ? 1 : 0) });
    // ---- the castle below, in daylight: one floor per room, top = the last room visited ----
    const cx0 = W * 0.2, cx1 = W * 0.8, top = H;
    const sky = ctx.createLinearGradient(0, top, 0, top + floors * floorH + H);
    sky.addColorStop(0, '#bae6fd'); sky.addColorStop(1, '#e0f2fe');
    const by = top + floors * floorH, base = H * 0.3; // the gatehouse floor at the bottom
    ctx.fillStyle = sky; ctx.fillRect(0, top, W, floors * floorH + H);
    ctx.fillStyle = '#86efac'; ctx.fillRect(0, by + base, W, H);
    ctx.fillStyle = '#d6d3d1'; ctx.fillRect(cx0, top, cx1 - cx0, floors * floorH + base);
    ctx.strokeStyle = 'rgba(120,113,108,0.4)'; ctx.lineWidth = 2;
    for (let y = top; y < by + base; y += H * 0.05) { ctx.beginPath(); ctx.moveTo(cx0, y); ctx.lineTo(cx1, y); ctx.stroke(); }
    const order = this.route.castle.slice().reverse();
    order.forEach((id, j) => {
      const fy = top + j * floorH, mid = fy + floorH * 0.5;
      // window with the room's picture
      ctx.fillStyle = '#fef9c3';
      ctx.beginPath(); ctx.moveTo(W / 2 - H * 0.1, mid + H * 0.1); ctx.lineTo(W / 2 - H * 0.1, mid - H * 0.04); ctx.arc(W / 2, mid - H * 0.04, H * 0.1, Math.PI, 0); ctx.lineTo(W / 2 + H * 0.1, mid + H * 0.1); ctx.closePath(); ctx.fill();
      ctx.strokeStyle = '#78716c'; ctx.lineWidth = 6; ctx.stroke();
      icon(ctx, id, W / 2, mid, H * 0.075);
      // lit torches either side, and the room's pennant flying outside
      for (const d of [-1, 1]) {
        const tx = W / 2 + d * H * 0.22;
        ctx.fillStyle = '#57534e'; ctx.fillRect(tx - 4, mid - H * 0.02, 8, H * 0.06);
        ctx.fillStyle = '#f97316'; ctx.beginPath(); ctx.ellipse(tx, mid - H * 0.04, H * 0.016, H * 0.03 * (1 + Math.sin(t * 12 + j) * 0.1), 0, 0, TAU); ctx.fill();
        ctx.fillStyle = '#fde047'; ctx.beginPath(); ctx.ellipse(tx, mid - H * 0.035, H * 0.008, H * 0.015, 0, 0, TAU); ctx.fill();
      }
      const side = j % 2 ? -1 : 1, px = side > 0 ? cx1 : cx0;
      ctx.save(); ctx.translate(px, mid + H * 0.05); ctx.scale(side, 1);
      pennant(ctx, 0, 0, H * 0.16, COLOUR[id], t * 3 + j);
      ctx.restore();
    });
    // the ground, with the moat and the gate at the bottom
    const gb = by + base;
    ctx.fillStyle = '#38bdf8'; ctx.fillRect(0, gb + H * 0.04, W, H * 0.05);
    ctx.fillStyle = '#78350f'; ctx.beginPath(); ctx.moveTo(W / 2 - H * 0.09, gb); ctx.lineTo(W / 2 - H * 0.09, gb - H * 0.12); ctx.arc(W / 2, gb - H * 0.12, H * 0.09, Math.PI, 0); ctx.lineTo(W / 2 + H * 0.09, gb); ctx.fill();
    ctx.restore();
    // the flash of the golden wave
    if (flash > 0) { ctx.fillStyle = `rgba(254,243,199,${flash * 0.9})`; ctx.fillRect(0, 0, W, H); }
  },

  // The dragon's "hic!" bubble.
  _hic(ctx, H, x, y, alpha) {
    ctx.save(); ctx.globalAlpha = alpha;
    ctx.fillStyle = '#fff'; ctx.beginPath(); ctx.ellipse(x, y, H * 0.07, H * 0.045, 0, 0, TAU); ctx.fill();
    ctx.fillStyle = '#4c1d95'; ctx.font = `800 ${H / 22}px ui-rounded, system-ui, sans-serif`; ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
    ctx.fillText('hic!', x, y);
    ctx.restore();
  },

  _drawSelfView(ctx, input) {
    const video = this.engine.video;
    if (['off', 'silhouette'].includes(settings.feed) || this.engine.sim || !video || video.readyState < 2 || !input.view?.box) return;
    const { W, H } = input;
    const k = 0.18, w = W * k, h = H * k, x = W - w - 16, y = H * 0.17;
    ctx.save();
    ctx.beginPath(); ctx.roundRect(x, y, w, h, 14); ctx.clip();
    ctx.translate(x, y); ctx.scale(k, k);
    input.view.drawFeed(ctx, video);
    ctx.restore();
    ctx.strokeStyle = 'rgba(255,255,255,0.9)'; ctx.lineWidth = 4;
    ctx.beginPath(); ctx.roundRect(x, y, w, h, 14); ctx.stroke();
  },
};

// Exposed for the browser console and tests: the controller of the adventure in progress.
export const tinyKnightRoute = ROUTE;
