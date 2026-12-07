// Toy Tidy-Up: a playful puppy keeps dropping toys on one side of the room. Pick each toy up, walk
// it across to the toy box of the same colour on the other side, and put it in.
// The point is moving: a box only opens when your BODY is standing on its side of the room (not just
// a stretched-out arm), so every toy means walking from one side of the screen to the other.
// Picking up: close your hand on a toy (fist), or hold a hand on it. Putting down: open your hand
// (over the box it goes in; anywhere else it drops to the floor). Without hand shapes, hold a hand on
// the open box. Mouse / touch: drag a toy into its box.
// Little-kids mode: ten toys, no clock, bigger toys, boxes open a little sooner, and holding a toy over
// the right box drops it in by itself. Normal mode: 75 s, as many toys as you can; two toys at once later.

import { say } from '../../engine/voice.js';
import { qualifies, saveResult, topScores } from '../../engine/storage.js';
import { KID_TOYS, BOXES } from './world.js';
import { drawing } from './draw.js';

const ID = 'tidy-up';
const ROUND_S = 75;
const MODES = {
  normal: { zone: 0.34, toyR: 0.055, pickHold: 0.45, dropHold: 0.35, autoDrop: false, stars: [10, 16] },
  kid: { zone: 0.38, toyR: 0.07, pickHold: 0.35, dropHold: 0.3, autoDrop: true, stars: [0, 0] },
};
const KINDS = ['ball', 'block', 'car', 'teddy', 'duck', 'drum'];
const ONES = ['zero', 'one', 'two', 'three', 'four', 'five', 'six', 'seven', 'eight', 'nine', 'ten', 'eleven',
  'twelve', 'thirteen', 'fourteen', 'fifteen', 'sixteen', 'seventeen', 'eighteen', 'nineteen'];
const TENS = ['', '', 'twenty', 'thirty', 'forty', 'fifty', 'sixty', 'seventy', 'eighty', 'ninety'];
const words = (n) => (n < 20 ? ONES[n] : n < 100 ? TENS[Math.floor(n / 10)] + (n % 10 ? '-' + ONES[n % 10] : '') : String(n));
const PRAISE = ['In it goes!', 'Great tidying!', 'Nice carrying!', 'Good job!', 'Yay, tidy!'];
const other = (s) => (s === 'left' ? 'right' : 'left');
const rnd = (a, b) => a + Math.random() * (b - a);
const pick = (a) => a[Math.floor(Math.random() * a.length)];

const STYLE = `
.tu-touch { position: fixed; inset: 0; }
`;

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
const sfx = {
  pick: () => tone(520, 0.14, { type: 'triangle', slide: 880, vol: 0.1 }),
  put: () => tone(330, 0.12, { type: 'triangle', slide: 220, vol: 0.1 }),
  plop: () => { tone(700, 0.08, { type: 'triangle', vol: 0.12 }); tone(1050, 0.16, { type: 'triangle', vol: 0.1, delay: 0.07 }); tone(1400, 0.2, { type: 'triangle', vol: 0.08, delay: 0.14 }); },
  open: () => tone(440, 0.1, { type: 'sine', slide: 660, vol: 0.05 }),
  woof: () => { tone(260, 0.09, { type: 'sawtooth', slide: 180, vol: 0.05 }); tone(240, 0.11, { type: 'sawtooth', slide: 160, vol: 0.05, delay: 0.15 }); },
  yay: () => [523, 659, 784, 1047, 784, 1047].forEach((f, i) => tone(f, 0.26, { type: 'triangle', vol: 0.11, delay: i * 0.11 })),
};

export const tidyUp = {
  title: 'Toy Tidy-Up',
  drawsHands: false,

  start(engine) {
    this.engine = engine;
    if (!document.querySelector('style[data-tu]')) {
      const s = document.createElement('style');
      s.dataset.tu = '';
      s.textContent = STYLE;
      document.head.appendChild(s);
    }
    this._buildUI();
    this.reset();
  },

  stop() {
    this.engine?.ui.prompt(null);
  },

  onPause() { this.engine.ui.prompt(null); this.hintShown = null; },

  reset() {
    const kid = !!this.engine.input?.kidMode;
    this.kid = kid;
    this.cfg = kid ? MODES.kid : MODES.normal;
    this.time = 0;
    this.phase = 'ready';
    this.readyT = 0;
    this.timeLeft = ROUND_S;
    this.done = 0;
    this.spawned = 0;
    this.toys = [];
    this.parts = [];
    this.held = { left: null, right: null, mouse: null };
    this.hover = { left: null, right: null };
    this.dropT = { left: 0, right: 0 };
    this.lostT = { left: 0, right: 0 };
    this.nextSide = Math.random() < 0.5 ? 'left' : 'right';
    this.dog = { x: 0.5, tx: 0.5, carry: null, face: 1, phase: 0, wag: 0, waitT: 0.6 };
    this.lid = { left: 0, right: 0 };
    this.wasOpen = { left: false, right: false };
    this.bodyX = null;
    this.bodySide = null;
    this.hint = null; this.hintT = 0; this.hintShown = null;
    this.said = {};
    this.banner = null; this.bannerT = 0;
    this.endAt = 0;
    this.engine.finish(null);
    this.touchEl.classList.remove('ma-hidden');
    const how = this.engine.input?.gripOn ? 'close your hand to pick it up' : 'touch it to pick it up';
    this.engine.ui.prompt('Carry each toy to the box with the same colour!', { speak: false });
    say(`Help the puppy tidy up! Find a toy, ${how}, and walk it over to the box with the same colour.`, { force: true });
  },

  // ---------- layout ----------
  _layout(W, H) {
    this.W = W; this.H = H;
    this.floorY = H * 0.88;
    const bw = W * 0.17, bh = H * 0.3;
    this.box = {
      left: { x: W * 0.012, y: this.floorY - bh, w: bw, h: bh },
      right: { x: W - W * 0.012 - bw, y: this.floorY - bh, w: bw, h: bh },
    };
    this.r = H * this.cfg.toyR;
  },

  // Which part of the room an x position is in: 'left', 'right' or null (the middle).
  _sideOf(x) {
    const z = this.cfg.zone * this.W;
    return x < z ? 'left' : x > this.W - z ? 'right' : null;
  },

  // A hand is "at" a box: over it, or anywhere in the screen strip above/at the box mouth.
  _overBox(x, y) {
    for (const side of ['left', 'right']) {
      const b = this.box[side];
      if (x > b.x - this.r && x < b.x + b.w + this.r * 1.2 && y > b.y - this.H * 0.28 && y < this.floorY + this.r) return side;
    }
    return null;
  },

  _boxOpen(side) {
    // No body found (e.g. mouse only): don't block.
    return this.bodyX === null || this.bodySide === side;
  },

  // ---------- spawning ----------
  _wantToys() {
    if (this.kid) return this.spawned < KID_TOYS ? 1 : 0;
    return this.time > 25 ? 2 : 1;
  },

  _spawn() {
    const d = this.dog;
    if (d.carry || d.waitT > 0) return;
    const out = this.toys.filter((t) => !t.gone).length;
    if (out >= this._wantToys()) return;
    // Two toys: one on each side, so either hand can carry one across.
    const used = this.toys.find((t) => !t.gone)?.from;
    const side = used ? other(used) : this.nextSide;
    this.nextSide = this.kid ? other(side) : (Math.random() < 0.65 ? other(side) : side);
    let kind = pick(KINDS);
    if (kind === this.lastKind) kind = pick(KINDS);
    this.lastKind = kind;
    const toy = { kind, from: side, to: other(side), x: 0, y: 0, vy: 0, held: null, gone: false, onFloor: false, spin: rnd(-0.2, 0.2), born: this.time };
    this.spawned++;
    d.carry = toy;
    // The puppy drops the toy just inside its side's walking zone, near (not on) the box.
    const zx = this.cfg.zone;
    d.tx = side === 'left' ? rnd(0.2, zx - 0.04) : 1 - rnd(0.2, zx - 0.04);
    this.toys.push(toy);
  },

  // ---------- update ----------
  update(dt, input) {
    this.time += dt;
    const { W, H, hands } = input;
    this._layout(W, H);

    // Where is the body? Shoulder midpoint, in screen px.
    const m = input.player?.present ? input.player.metrics : null;
    if (m?.shoulderMid && input.view?.box) {
      const x = input.view.toScreen(m.shoulderMid).x;
      this.bodyX = this.bodyX === null ? x : this.bodyX + (x - this.bodyX) * Math.min(1, dt * 12);
    } else this.bodyX = null;
    this.bodySide = this.bodyX === null ? null : this._sideOf(this.bodyX);

    for (const side of ['left', 'right']) {
      const open = this._boxOpen(side) && this.bodyX !== null;
      this.lid[side] += ((open ? 1 : 0) - this.lid[side]) * Math.min(1, dt * 10);
      if (open && !this.wasOpen[side] && this.phase === 'play') sfx.open();
      this.wasOpen[side] = open;
    }

    this._updateDog(dt);
    this._updateParts(dt);
    this.bannerT -= dt;

    if (this.phase === 'ready') {
      this.readyT += dt;
      if (this.readyT > 4.5) { this.phase = 'play'; this.engine.ui.prompt(null); }
      return;
    }
    if (this.phase === 'over') {
      if (this.endAt && this.time > this.endAt) { this.endAt = 0; this._showResults(); }
      return;
    }

    if (!this.kid) {
      this.timeLeft -= dt;
      if (this.timeLeft <= 0) { this._end(); return; }
    }
    this._spawn();

    // Hands pick up, carry and put down.
    let hint = null;
    for (const side of ['left', 'right']) {
      const h = hands[side];
      const toy = this.held[side];
      if (toy) {
        if (!h.visible) {
          this.lostT[side] += dt;
          if (this.lostT[side] > 0.7) this._putDown(side);
          continue;
        }
        this.lostT[side] = 0;
        toy.x += (h.x - toy.x) * Math.min(1, dt * 20);
        toy.y += (h.y + this.r * 0.4 - toy.y) * Math.min(1, dt * 20);
        const at = this._overBox(h.x, h.y);
        const box = BOXES[toy.to];
        if (at === toy.to && this._boxOpen(at)) {
          this.dropT[side] += dt;
          const opened = input.gripOn && (h.release || h.grip === 'open');
          if (opened || (this.dropT[side] > this.cfg.dropHold && (!input.gripOn || this.cfg.autoDrop || h.grip !== 'fist'))) {
            this._deliver(side);
            continue;
          }
          hint = hint || (input.gripOn ? 'Open your hand to put it in!' : 'Hold it over the box!');
        } else {
          this.dropT[side] = 0;
          if (at === toy.to) hint = `Walk over to the ${box.name} box!`;
          else if (at === toy.from) hint = hint || `This one goes in the ${box.name} box!`;
          else hint = hint || `Walk it to the ${box.name} box!`;
          // Open hand away from the right box: put the toy down on the floor.
          if (input.gripOn && h.release && !this.cfg.autoDrop) { this._putDown(side); continue; }
        }
      } else {
        this.dropT[side] = 0;
        if (!h.visible) { this.hover[side] = null; continue; }
        const near = this._toyNear(h.x, h.y);
        if (!near) { this.hover[side] = null; continue; }
        const ts = this._sideOf(near.x);
        const reachable = !ts || this.bodyX === null || ts === this.bodySide;
        if (!reachable) {
          this.hover[side] = null;
          hint = hint || 'Walk closer to the toy!';
          continue;
        }
        if (this.hover[side]?.toy !== near) this.hover[side] = { toy: near, t: 0 };
        this.hover[side].t += dt;
        const holdOk = !input.gripOn || this.kid || h.grip !== 'fist';
        if ((input.gripOn && h.grab) || (holdOk && this.hover[side].t > this.cfg.pickHold)) this._pickUp(side, near);
        else hint = hint || (input.gripOn ? 'Close your hand to pick it up!' : 'Hold your hand on the toy!');
      }
    }
    if (!hint) {
      const loose = this.toys.find((t) => !t.gone && !t.held && t.x);
      if (loose && !Object.values(this.held).some(Boolean)) {
        const ts = this._sideOf(loose.x);
        if (ts && this.bodySide !== ts && this.bodyX !== null) hint = 'Walk over to the toy!';
      }
    }
    this._setHint(hint, dt);

    // Loose toys fall to the floor.
    for (const t of this.toys) {
      if (t.gone || t.held || this.dog.carry === t) continue;
      if (t.y < this.floorY - this.r) {
        t.vy += H * 2.6 * dt;
        t.y += t.vy * dt;
        if (t.y >= this.floorY - this.r) {
          t.y = this.floorY - this.r;
          t.vy = Math.abs(t.vy) > H * 0.3 ? -Math.abs(t.vy) * 0.35 : 0;
        }
      }
      t.x = Math.min(Math.max(t.x, this.r), W - this.r);
    }
  },

  _toyNear(x, y) {
    let best = null, bd = Infinity;
    for (const t of this.toys) {
      if (t.gone || t.held || this.dog.carry === t) continue;
      const d = Math.hypot(t.x - x, t.y - y);
      if (d < this.r * 1.7 && d < bd) { best = t; bd = d; }
    }
    return best;
  },

  _pickUp(side, toy) {
    toy.held = side;
    toy.vy = 0;
    this.held[side] = toy;
    this.hover[side] = null;
    sfx.pick();
    this._sparkle(toy.x, toy.y, '#fff7c2', 8);
    const box = BOXES[toy.to];
    this._sayOnce('carry' + toy.to, `Now carry it to the ${box.name} box!`, 6);
  },

  _putDown(side) {
    const toy = this.held[side];
    if (!toy) return;
    toy.held = null;
    toy.vy = 0;
    this.held[side] = null;
    this.dropT[side] = 0;
    sfx.put();
  },

  _deliver(side) {
    const toy = this.held[side];
    this.held[side] = null;
    this.dropT[side] = 0;
    toy.held = null;
    toy.gone = true;
    const b = this.box[toy.to];
    toy.sink = { x: b.x + b.w / 2, y: b.y + b.h * 0.25, t: 0, sx: toy.x, sy: toy.y };
    this.done++;
    sfx.plop();
    this._sparkle(b.x + b.w / 2, b.y, BOXES[toy.to].light, 22);
    this._sparkle(b.x + b.w / 2, b.y, '#fff7c2', 10);
    this.dog.wag = 1.2;
    const n = this.done;
    if (this.kid && n >= KID_TOYS) { this._end(); return; }
    this._banner(this.kid ? words(n) : '+1');
    say(this.kid ? `${pick(PRAISE)} ${words(n)}!` : pick(PRAISE), { force: true });
  },

  _setHint(hint, dt) {
    // Only show a hint once it has been wanted for a moment, so it doesn't flicker or chatter.
    if (hint !== this.hint) { this.hint = hint; this.hintT = 0; }
    this.hintT += dt;
    const show = hint && this.hintT > 0.6 ? hint : null;
    if (show === this.hintShown) return;
    if (!show && this.hintT < 1.2 && this.hintShown) return; // linger briefly
    this.hintShown = show;
    this.engine.ui.prompt(show, { speak: false });
    if (show) this._sayOnce(show, show, 5);
  },

  _sayOnce(key, text, gap) {
    if (this.time - (this.said[key] ?? -99) < gap) return;
    this.said[key] = this.time;
    say(text, { force: true });
  },

  _updateDog(dt) {
    const d = this.dog;
    d.wag = Math.max(0, d.wag - dt);
    d.waitT -= dt;
    const dx = d.tx - d.x;
    const speed = this.kid ? 0.55 : 0.75;
    if (Math.abs(dx) > 0.005) {
      d.face = Math.sign(dx);
      d.x += Math.sign(dx) * Math.min(Math.abs(dx), speed * dt);
      d.phase += dt * 14;
    } else {
      d.phase = 0;
      if (d.carry) {
        const t = d.carry;
        d.carry = null;
        t.vy = -this.H * 0.5;
        sfx.woof();
        d.waitT = this.kid ? 1.2 : 0.6;
        // Trot back toward the middle (not right on top of the toy).
        d.tx = 0.5 + rnd(-0.08, 0.08);
        if (this.spawned === 1 || this.kid) this._sayOnce('woof', 'Woof! A toy!', 4);
      }
    }
    if (d.carry && this.W) {
      const p = this._dogMouth();
      d.carry.x = p.x; d.carry.y = p.y;
    }
  },

  _dogMouth() {
    const d = this.dog, s = this.H * 0.07;
    return { x: d.x * this.W + d.face * s * 1.5, y: this.floorY - s * 1.7 };
  },

  _banner(text) { this.banner = text; this.bannerT = 1.1; },

  _sparkle(x, y, col, n) {
    for (let i = 0; i < n; i++) {
      const a = rnd(0, Math.PI * 2), s = rnd(0.25, 0.6) * this.H;
      this.parts.push({ x, y, vx: Math.cos(a) * s, vy: Math.sin(a) * s - this.H * 0.3, life: rnd(0.5, 0.9), t: 0, col, r: rnd(0.006, 0.012) * this.H });
    }
  },

  _updateParts(dt) {
    for (const p of this.parts) { p.t += dt; p.x += p.vx * dt; p.y += p.vy * dt; p.vy += this.H * 1.6 * dt; }
    this.parts = this.parts.filter((p) => p.t < p.life);
    for (const t of this.toys) if (t.sink) t.sink.t += dt;
    this.toys = this.toys.filter((t) => !t.sink || t.sink.t < 0.5);
  },

  _end() {
    this.phase = 'over';
    this.endAt = this.time + 1.8;
    for (const s of ['left', 'right']) this._putDown(s);
    this.engine.ui.prompt(null);
    sfx.yay();
    if (this.kid) {
      this._banner('All tidy!');
      say(`All tidy! You put away ${words(this.done)} toys!`, { force: true });
    } else {
      this._banner("Time's up!");
      say("Time's up!", { force: true });
    }
  },

  // ---------- touch input ----------
  _buildUI() {
    const layer = this.engine.ui.gameLayer;

    // Mouse / touch: drag a toy into its box (in ?sim=1 the mouse is a hand instead).
    this.touchEl = document.createElement('div');
    this.touchEl.className = 'tu-touch';
    if (!this.engine.sim) {
      const pt = (e) => ({ x: e.clientX, y: e.clientY });
      this.touchEl.addEventListener('pointerdown', (e) => {
        if (this.phase !== 'play') return;
        audio();
        const p = pt(e), toy = this._toyNear(p.x, p.y);
        if (!toy) return;
        e.preventDefault();
        this.touchEl.setPointerCapture?.(e.pointerId);
        toy.held = 'mouse';
        this.held.mouse = toy;
        sfx.pick();
      });
      this.touchEl.addEventListener('pointermove', (e) => {
        const toy = this.held.mouse;
        if (toy) { toy.x = e.clientX; toy.y = e.clientY; }
      });
      const up = (e) => {
        const toy = this.held.mouse;
        if (!toy) return;
        if (this.phase === 'play' && this._overBox(e.clientX, e.clientY) === toy.to) this._deliver('mouse');
        else this._putDown('mouse');
      };
      this.touchEl.addEventListener('pointerup', up);
      this.touchEl.addEventListener('pointercancel', up);
    }
    layer.appendChild(this.touchEl);

  },

  _showResults() {
    const n = this.done;
    const [two, three] = this.cfg.stars;
    const stars = this.kid ? 3 : n >= three ? 3 : n >= two ? 2 : 1;
    let line, spoken;
    if (this.kid) {
      line = `${n} toys put away!`;
      spoken = 'Three stars! The puppy says thank you!';
    } else {
      const best = topScores(ID)[0]?.score ?? 0;
      const newBest = n > best;
      if (qualifies(ID, n)) saveResult(ID, { score: n, stars, duration: ROUND_S, icon: 'puppy' });
      line = `${n} toys put away. ${newBest ? 'New best!' : `Best: ${best}`}`;
      spoken = `You put away ${words(n)} toys! ${newBest ? 'New best!' : ''}`;
    }
    this.touchEl.classList.add('ma-hidden');
    this.engine.finish({
      title: this.kid ? 'All tidy!' : "Time's up!",
      line, stars, say: spoken,
      again: { onClick: () => this.reset() },
    });
  },

  // The side the player should walk to next (for the footprints), or null.
  _neededSide() {
    if (this.phase !== 'play') return null;
    const held = Object.values(this.held).find(Boolean);
    if (held) return held.to;
    const loose = this.toys.find((t) => !t.gone && !t.held && this.dog.carry !== t);
    return loose ? this._sideOf(loose.x) : null;
  },

  ...drawing,
};
