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

const ID = 'tidy-up';
const ROUND_S = 75;
const KID_TOYS = 10;
const MODES = {
  normal: { zone: 0.34, toyR: 0.055, pickHold: 0.45, dropHold: 0.35, autoDrop: false, stars: [10, 16] },
  kid: { zone: 0.38, toyR: 0.07, pickHold: 0.35, dropHold: 0.3, autoDrop: true, stars: [0, 0] },
};
const BOXES = {
  left: { color: '#ef4444', dark: '#991b1b', light: '#fca5a5', name: 'red' },
  right: { color: '#3b82f6', dark: '#1e3a8a', light: '#93c5fd', name: 'blue' },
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
.tu-results { position: fixed; inset: 0; display: grid; place-items: center; background: rgba(20,12,4,0.5); text-align: center; }
.tu-card { background: rgba(255,248,235,0.97); color: #3b2a12; border-radius: 36px; padding: 28px 48px; border: 8px solid #f59e0b;
  box-shadow: 0 20px 50px rgba(0,0,0,.4); }
.tu-card h2 { font-size: 52px; margin: 0; }
.tu-count { font-size: min(14vh, 110px); font-weight: 800; line-height: 1.05; }
.tu-stars { display: flex; justify-content: center; gap: 14px; margin: 6px 0; }
.tu-stars svg { width: 72px; height: 72px; fill: #f59e0b; }
.tu-stars .off { opacity: .18; }
.tu-sub { font-size: 26px; color: #7a5b2a; margin-bottom: 18px; }
.tu-sub.best { color: #c2410c; font-weight: 800; }
.tu-card .ma-menu { display: flex; gap: 18px; justify-content: center; flex-wrap: wrap; }
`;
const STAR_PATH = Array.from({ length: 10 }, (_, i) => {
  const a = -Math.PI / 2 + (i * Math.PI) / 5, r = i % 2 ? 0.42 : 1;
  return `${i ? 'L' : 'M'}${(Math.cos(a) * r).toFixed(3)} ${(Math.sin(a) * r).toFixed(3)}`;
}).join('') + 'Z';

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
    this.resultsEl.classList.add('ma-hidden');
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

  // ---------- results ----------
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

    const el = document.createElement('div');
    el.className = 'tu-results ma-hidden';
    el.innerHTML = `
      <div class="tu-card">
        <h2></h2>
        <div class="tu-count"></div>
        <div class="tu-stars"></div>
        <div class="tu-sub"></div>
        <div class="ma-menu">
          <button class="ma-btn ma-primary" data-hover data-say="Play again" data-act="again"><span>Play again</span></button>
          ${this.engine.hasMenu ? '<button class="ma-btn" data-hover data-say="Main menu" data-act="home"><span>Main menu</span></button>' : ''}
        </div>
      </div>`;
    el.querySelector('[data-act="again"]').addEventListener('click', () => this.reset());
    el.querySelector('[data-act="home"]')?.addEventListener('click', () => this.engine.toMenu());
    layer.appendChild(el);
    this.resultsEl = el;
  },

  _showResults() {
    const el = this.resultsEl;
    const n = this.done;
    const [two, three] = this.cfg.stars;
    const stars = this.kid ? 3 : n >= three ? 3 : n >= two ? 2 : 1;
    el.querySelector('h2').textContent = this.kid ? 'All tidy!' : "Time's up!";
    el.querySelector('.tu-count').textContent = n;
    el.querySelector('.tu-stars').innerHTML = [1, 2, 3].map((i) => `<svg class="${i <= stars ? '' : 'off'}" viewBox="-1 -1 2 2"><path d="${STAR_PATH}"/></svg>`).join('');
    const sub = el.querySelector('.tu-sub');
    if (this.kid) {
      sub.textContent = 'toys put away';
      sub.classList.remove('best');
      say('Three stars! The puppy says thank you!', { force: true });
    } else {
      const best = topScores(ID)[0]?.score ?? 0;
      const newBest = n > best;
      if (qualifies(ID, n)) saveResult(ID, { score: n, stars, duration: ROUND_S, icon: 'puppy' });
      sub.textContent = newBest ? 'New best!' : `Best: ${best}`;
      sub.classList.toggle('best', newBest);
      say(`You put away ${words(n)} toys! ${newBest ? 'New best!' : ''}`, { force: true });
    }
    this.touchEl.classList.add('ma-hidden');
    el.classList.remove('ma-hidden');
  },

  // ---------- drawing ----------
  render(ctx, input) {
    const { W, H } = input;
    if (!this.box) this._layout(W, H);
    const t = this.time;

    // Floor: a wooden strip under the camera picture, and a soft wall tint at the top.
    const fy = this.floorY;
    ctx.fillStyle = 'rgba(255, 214, 153, 0.10)';
    ctx.fillRect(0, 0, W, fy);
    const fg = ctx.createLinearGradient(0, fy, 0, H);
    fg.addColorStop(0, 'rgba(184, 120, 60, 0.92)');
    fg.addColorStop(1, 'rgba(120, 72, 32, 0.95)');
    ctx.fillStyle = fg;
    ctx.fillRect(0, fy, W, H - fy);
    ctx.strokeStyle = 'rgba(80, 45, 15, 0.35)';
    ctx.lineWidth = 2;
    for (let x = (W / 9) * 0.5; x < W; x += W / 9) { ctx.beginPath(); ctx.moveTo(x, fy); ctx.lineTo(x - W * 0.02, H); ctx.stroke(); }

    // Side zones: where you have to stand for each box to open.
    const z = this.cfg.zone * W;
    const needSide = this._neededSide();
    for (const side of ['left', 'right']) {
      const x0 = side === 'left' ? 0 : W - z;
      const here = this.bodySide === side;
      const want = needSide === side && !here;
      const pulse = want ? 0.5 + 0.5 * Math.sin(t * 5) : 0;
      const col = BOXES[side].color;
      ctx.globalAlpha = here ? 0.22 : 0.08 + pulse * 0.14;
      ctx.fillStyle = col;
      ctx.fillRect(x0, fy, z, H - fy);
      ctx.globalAlpha = 1;
      if (want) this._drawFootprints(ctx, side, pulse);
    }

    // Where you are standing: a glow on the floor under you.
    if (this.bodyX !== null) {
      const col = this.bodySide ? BOXES[this.bodySide].light : 'rgba(255,255,255,0.8)';
      const g = ctx.createRadialGradient(this.bodyX, fy + (H - fy) * 0.5, 0, this.bodyX, fy + (H - fy) * 0.5, W * 0.08);
      g.addColorStop(0, col);
      g.addColorStop(1, 'rgba(255,255,255,0)');
      ctx.fillStyle = g;
      ctx.beginPath();
      ctx.ellipse(this.bodyX, fy + (H - fy) * 0.5, W * 0.08, (H - fy) * 0.45, 0, 0, Math.PI * 2);
      ctx.fill();
    }

    for (const side of ['left', 'right']) this._drawBox(ctx, side, needSide === side);

    // Guide arrow from each carried toy to its box.
    for (const toy of Object.values(this.held)) {
      if (!toy) continue;
      const b = this.box[toy.to];
      const tx = b.x + b.w / 2, ty = b.y - H * 0.04;
      if (Math.abs(tx - toy.x) < W * 0.12) continue;
      ctx.save();
      ctx.strokeStyle = BOXES[toy.to].light;
      ctx.lineWidth = Math.max(5, H * 0.012);
      ctx.setLineDash([H * 0.03, H * 0.025]);
      ctx.lineDashOffset = -t * H * 0.15;
      ctx.globalAlpha = 0.85;
      const mx = (toy.x + tx) / 2, my = Math.min(toy.y, ty) - H * 0.12;
      ctx.beginPath();
      ctx.moveTo(toy.x, toy.y);
      ctx.quadraticCurveTo(mx, my, tx, ty);
      ctx.stroke();
      ctx.setLineDash([]);
      // Arrow head
      const a = Math.atan2(ty - my, tx - mx), s = H * 0.035;
      ctx.fillStyle = BOXES[toy.to].light;
      ctx.beginPath();
      ctx.moveTo(tx + Math.cos(a) * s, ty + Math.sin(a) * s);
      ctx.lineTo(tx + Math.cos(a + 2.4) * s, ty + Math.sin(a + 2.4) * s);
      ctx.lineTo(tx + Math.cos(a - 2.4) * s, ty + Math.sin(a - 2.4) * s);
      ctx.fill();
      ctx.restore();
    }

    // Toys: sinking into boxes, then loose / carried ones on top.
    for (const toy of this.toys) {
      if (!toy.sink) continue;
      const k = Math.min(1, toy.sink.t / 0.4);
      const x = toy.sink.sx + (toy.sink.x - toy.sink.sx) * k;
      const y = toy.sink.sy + (toy.sink.y - toy.sink.sy) * k - Math.sin(k * Math.PI) * H * 0.06;
      this._drawToy(ctx, toy, x, y, this.r * (1 - k * 0.5), 1 - k * 0.8);
    }
    this._drawDog(ctx);
    for (const toy of this.toys) {
      if (toy.sink || this.dog.carry === toy) continue;
      // Pick-up ring when a hand is resting on it.
      const hv = Object.values(this.hover).find((v) => v?.toy === toy);
      if (!toy.held) {
        const bob = toy.y >= this.floorY - this.r - 1 ? Math.sin(t * 3 + toy.born) * 2 : 0;
        ctx.globalAlpha = 0.5 + 0.3 * Math.sin(t * 4 + toy.born);
        ctx.strokeStyle = BOXES[toy.to].color;
        ctx.lineWidth = Math.max(4, this.r * 0.12);
        ctx.beginPath();
        ctx.arc(toy.x, toy.y + bob, this.r * 1.3, 0, Math.PI * 2);
        ctx.stroke();
        ctx.globalAlpha = 1;
        if (hv) {
          const k = Math.min(1, hv.t / this.cfg.pickHold);
          ctx.strokeStyle = '#fff';
          ctx.lineWidth = Math.max(6, this.r * 0.18);
          ctx.beginPath();
          ctx.arc(toy.x, toy.y, this.r * 1.3, -Math.PI / 2, -Math.PI / 2 + k * Math.PI * 2);
          ctx.stroke();
        }
        this._drawToy(ctx, toy, toy.x, toy.y + bob, this.r, 1);
      } else {
        this._drawToy(ctx, toy, toy.x, toy.y, this.r * 1.08, 1, Math.sin(t * 8) * 0.08);
      }
    }

    for (const p of this.parts) {
      ctx.globalAlpha = Math.max(0, 1 - p.t / p.life);
      ctx.fillStyle = p.col;
      ctx.beginPath();
      ctx.arc(p.x, p.y, p.r, 0, Math.PI * 2);
      ctx.fill();
    }
    ctx.globalAlpha = 1;

    this.engine.drawHands(ctx);
    this._drawHud(ctx, W, H);
  },

  // The side the player should walk to next (for the footprints), or null.
  _neededSide() {
    if (this.phase !== 'play') return null;
    const held = Object.values(this.held).find(Boolean);
    if (held) return held.to;
    const loose = this.toys.find((t) => !t.gone && !t.held && this.dog.carry !== t);
    return loose ? this._sideOf(loose.x) : null;
  },

  _drawFootprints(ctx, side, pulse) {
    const { W, H } = this, fy = this.floorY, z = this.cfg.zone * W;
    const cx = side === 'left' ? z * 0.55 : W - z * 0.55;
    const s = (H - fy) * 0.22;
    ctx.fillStyle = `rgba(255,255,255,${0.55 + pulse * 0.4})`;
    for (const [dx, dy, rot] of [[-s * 1.1, s * 0.2, -0.15], [s * 1.1, -s * 0.2, 0.15]]) {
      ctx.save();
      ctx.translate(cx + dx, fy + (H - fy) * 0.5 + dy);
      ctx.rotate(rot);
      ctx.beginPath(); ctx.ellipse(0, s * 0.25, s * 0.45, s * 0.75, 0, 0, Math.PI * 2); ctx.fill();
      for (let i = 0; i < 4; i++) { ctx.beginPath(); ctx.arc(-s * 0.36 + i * s * 0.24, -s * 0.72 - (i === 0 ? s * 0.08 : 0), s * 0.12, 0, Math.PI * 2); ctx.fill(); }
      ctx.restore();
    }
    // Arrow on the floor pointing that way.
    const dir = side === 'left' ? -1 : 1;
    const ax = W / 2 + dir * W * 0.03 * (1 + pulse), ay = fy + (H - fy) * 0.5;
    ctx.fillStyle = BOXES[side].light;
    ctx.beginPath();
    ctx.moveTo(ax + dir * s * 2.2, ay);
    ctx.lineTo(ax, ay - s * 1.4);
    ctx.lineTo(ax, ay - s * 0.6);
    ctx.lineTo(ax - dir * s * 1.6, ay - s * 0.6);
    ctx.lineTo(ax - dir * s * 1.6, ay + s * 0.6);
    ctx.lineTo(ax, ay + s * 0.6);
    ctx.lineTo(ax, ay + s * 1.4);
    ctx.closePath();
    ctx.fill();
  },

  _drawBox(ctx, side, wanted) {
    const b = this.box[side], c = BOXES[side], open = this.lid[side], t = this.time;
    const { x, y, w, h } = b;
    const glow = wanted ? 0.5 + 0.5 * Math.sin(t * 5) : 0;
    ctx.save();
    if (wanted) { ctx.shadowColor = c.light; ctx.shadowBlur = 20 + glow * 30; }
    // Inside (dark) visible when open
    ctx.fillStyle = c.dark;
    ctx.fillRect(x + w * 0.05, y, w * 0.9, h * 0.25);
    // Body
    const g = ctx.createLinearGradient(x, y, x + w, y + h);
    g.addColorStop(0, c.light);
    g.addColorStop(0.35, c.color);
    g.addColorStop(1, c.dark);
    ctx.fillStyle = g;
    this._round(ctx, x, y + h * 0.12, w, h * 0.88, w * 0.08);
    ctx.fill();
    ctx.shadowBlur = 0;
    // Planks + a big star or heart so colour isn't the only clue
    ctx.strokeStyle = 'rgba(0,0,0,0.18)';
    ctx.lineWidth = 3;
    for (let i = 1; i < 3; i++) { ctx.beginPath(); ctx.moveTo(x + 6, y + h * 0.12 + (h * 0.88 * i) / 3); ctx.lineTo(x + w - 6, y + h * 0.12 + (h * 0.88 * i) / 3); ctx.stroke(); }
    ctx.fillStyle = 'rgba(255,255,255,0.9)';
    const sx = x + w / 2, sy = y + h * 0.58, sr = Math.min(w, h) * 0.2;
    if (side === 'left') {
      ctx.save(); ctx.translate(sx, sy); ctx.scale(sr, sr); ctx.fill(new Path2D(STAR_PATH)); ctx.restore();
    } else {
      ctx.beginPath();
      ctx.moveTo(sx, sy + sr * 0.9);
      ctx.bezierCurveTo(sx - sr * 1.6, sy - sr * 0.1, sx - sr * 0.7, sy - sr * 1.2, sx, sy - sr * 0.4);
      ctx.bezierCurveTo(sx + sr * 0.7, sy - sr * 1.2, sx + sr * 1.6, sy - sr * 0.1, sx, sy + sr * 0.9);
      ctx.fill();
    }
    // Lid: hinged on the wall side, swings up when you stand on this side.
    const hx = side === 'left' ? x : x + w, dir = side === 'left' ? 1 : -1;
    ctx.translate(hx, y + h * 0.12);
    ctx.rotate(-dir * open * 1.9);
    ctx.fillStyle = c.color;
    ctx.strokeStyle = c.dark;
    ctx.lineWidth = 4;
    this._round(ctx, side === 'left' ? -w * 0.02 : -w * 1.02, -h * 0.12, w * 1.04, h * 0.12, 8);
    ctx.fill();
    ctx.stroke();
    ctx.restore();
  },

  _round(ctx, x, y, w, h, r) {
    ctx.beginPath();
    ctx.moveTo(x + r, y);
    ctx.arcTo(x + w, y, x + w, y + h, r);
    ctx.arcTo(x + w, y + h, x, y + h, r);
    ctx.arcTo(x, y + h, x, y, r);
    ctx.arcTo(x, y, x + w, y, r);
    ctx.closePath();
  },

  _drawToy(ctx, toy, x, y, r, alpha = 1, rot = 0) {
    const c = BOXES[toy.to];
    ctx.save();
    ctx.globalAlpha = alpha;
    ctx.translate(x, y);
    ctx.rotate(rot + (toy.held ? 0 : toy.spin * 0.3));
    ctx.lineWidth = Math.max(2, r * 0.07);
    ctx.strokeStyle = 'rgba(0,0,0,0.35)';
    switch (toy.kind) {
      case 'ball': {
        ctx.fillStyle = '#fff';
        ctx.beginPath(); ctx.arc(0, 0, r, 0, Math.PI * 2); ctx.fill();
        ctx.save(); ctx.clip();
        ctx.fillStyle = c.color;
        for (let i = 0; i < 3; i++) { ctx.beginPath(); ctx.moveTo(0, 0); ctx.arc(0, 0, r, i * 2.094, i * 2.094 + 1.047); ctx.fill(); }
        ctx.fillStyle = '#fde047';
        ctx.beginPath(); ctx.moveTo(0, 0); ctx.arc(0, 0, r, 1.047, 2.094); ctx.fill();
        ctx.restore();
        ctx.beginPath(); ctx.arc(0, 0, r, 0, Math.PI * 2); ctx.stroke();
        ctx.fillStyle = 'rgba(255,255,255,0.7)';
        ctx.beginPath(); ctx.arc(-r * 0.35, -r * 0.4, r * 0.2, 0, Math.PI * 2); ctx.fill();
        break;
      }
      case 'block': {
        const s = r * 0.85;
        ctx.fillStyle = c.dark;
        ctx.beginPath(); ctx.moveTo(-s, -s * 0.6); ctx.lineTo(-s * 0.6, -s); ctx.lineTo(s, -s); ctx.lineTo(s, s * 0.6); ctx.lineTo(s * 0.6, s); ctx.lineTo(-s, s); ctx.closePath(); ctx.fill();
        ctx.fillStyle = c.color;
        ctx.fillRect(-s, -s * 0.6, s * 1.6, s * 1.6);
        ctx.strokeRect(-s, -s * 0.6, s * 1.6, s * 1.6);
        ctx.fillStyle = '#fff';
        ctx.save(); ctx.translate(-s * 0.2, s * 0.2); ctx.scale(s * 0.55, s * 0.55); ctx.fill(new Path2D(STAR_PATH)); ctx.restore();
        break;
      }
      case 'car': {
        ctx.fillStyle = c.color;
        this._round(ctx, -r, -r * 0.2, r * 2, r * 0.6, r * 0.2); ctx.fill(); ctx.stroke();
        this._round(ctx, -r * 0.55, -r * 0.7, r * 1.05, r * 0.6, r * 0.25); ctx.fill(); ctx.stroke();
        ctx.fillStyle = '#cfeaff';
        this._round(ctx, -r * 0.4, -r * 0.58, r * 0.35, r * 0.36, r * 0.08); ctx.fill();
        this._round(ctx, r * 0.05, -r * 0.58, r * 0.35, r * 0.36, r * 0.08); ctx.fill();
        ctx.fillStyle = '#222';
        for (const wx of [-r * 0.55, r * 0.55]) { ctx.beginPath(); ctx.arc(wx, r * 0.45, r * 0.3, 0, Math.PI * 2); ctx.fill(); }
        ctx.fillStyle = '#bbb';
        for (const wx of [-r * 0.55, r * 0.55]) { ctx.beginPath(); ctx.arc(wx, r * 0.45, r * 0.12, 0, Math.PI * 2); ctx.fill(); }
        break;
      }
      case 'teddy': {
        ctx.fillStyle = '#b7793f';
        for (const ex of [-r * 0.5, r * 0.5]) { ctx.beginPath(); ctx.arc(ex, -r * 0.62, r * 0.25, 0, Math.PI * 2); ctx.fill(); }
        ctx.beginPath(); ctx.ellipse(0, r * 0.45, r * 0.62, r * 0.55, 0, 0, Math.PI * 2); ctx.fill();
        ctx.beginPath(); ctx.arc(0, -r * 0.25, r * 0.52, 0, Math.PI * 2); ctx.fill();
        ctx.fillStyle = '#e8c49a';
        ctx.beginPath(); ctx.ellipse(0, -r * 0.1, r * 0.24, r * 0.18, 0, 0, Math.PI * 2); ctx.fill();
        ctx.fillStyle = '#2b1a0c';
        for (const ex of [-r * 0.2, r * 0.2]) { ctx.beginPath(); ctx.arc(ex, -r * 0.35, r * 0.07, 0, Math.PI * 2); ctx.fill(); }
        ctx.beginPath(); ctx.arc(0, -r * 0.15, r * 0.07, 0, Math.PI * 2); ctx.fill();
        // Bow in the box colour
        ctx.fillStyle = c.color;
        ctx.beginPath(); ctx.moveTo(0, r * 0.22); ctx.lineTo(-r * 0.35, r * 0.05); ctx.lineTo(-r * 0.35, r * 0.4); ctx.closePath(); ctx.fill();
        ctx.beginPath(); ctx.moveTo(0, r * 0.22); ctx.lineTo(r * 0.35, r * 0.05); ctx.lineTo(r * 0.35, r * 0.4); ctx.closePath(); ctx.fill();
        break;
      }
      case 'duck': {
        ctx.fillStyle = c.color; // little boat it floats in
        ctx.beginPath(); ctx.moveTo(-r, r * 0.25); ctx.lineTo(r, r * 0.25); ctx.lineTo(r * 0.7, r * 0.8); ctx.lineTo(-r * 0.7, r * 0.8); ctx.closePath(); ctx.fill();
        ctx.fillStyle = '#facc15';
        ctx.beginPath(); ctx.ellipse(-r * 0.05, r * 0.1, r * 0.7, r * 0.42, 0, 0, Math.PI * 2); ctx.fill();
        ctx.beginPath(); ctx.arc(r * 0.35, -r * 0.4, r * 0.36, 0, Math.PI * 2); ctx.fill();
        ctx.fillStyle = '#f97316';
        ctx.beginPath(); ctx.moveTo(r * 0.65, -r * 0.42); ctx.lineTo(r * 1.0, -r * 0.32); ctx.lineTo(r * 0.65, -r * 0.24); ctx.closePath(); ctx.fill();
        ctx.fillStyle = '#222';
        ctx.beginPath(); ctx.arc(r * 0.45, -r * 0.5, r * 0.06, 0, Math.PI * 2); ctx.fill();
        break;
      }
      default: { // drum
        ctx.fillStyle = c.color;
        ctx.fillRect(-r * 0.8, -r * 0.45, r * 1.6, r * 1.0);
        ctx.strokeStyle = '#fde047';
        ctx.lineWidth = Math.max(2, r * 0.08);
        ctx.beginPath();
        for (let i = 0; i <= 4; i++) { const xx = -r * 0.8 + i * r * 0.4; ctx.lineTo(xx, i % 2 ? r * 0.55 : -r * 0.45); }
        ctx.stroke();
        ctx.fillStyle = '#f5f0e6';
        ctx.strokeStyle = 'rgba(0,0,0,0.3)';
        ctx.beginPath(); ctx.ellipse(0, -r * 0.45, r * 0.8, r * 0.25, 0, 0, Math.PI * 2); ctx.fill(); ctx.stroke();
        ctx.fillStyle = c.dark;
        ctx.beginPath(); ctx.ellipse(0, r * 0.55, r * 0.8, r * 0.22, 0, 0, Math.PI); ctx.fill();
      }
    }
    ctx.restore();
  },

  _drawDog(ctx) {
    const d = this.dog, s = this.H * 0.07, x = d.x * this.W, y = this.floorY;
    const step = Math.sin(d.phase), hop = Math.abs(step) * s * 0.12;
    ctx.save();
    ctx.translate(x, y - hop);
    ctx.scale(d.face, 1);
    // Tail
    const wag = Math.sin(this.time * (d.wag > 0 ? 24 : 6)) * (d.wag > 0 ? 0.6 : 0.25);
    ctx.strokeStyle = '#c98a4b';
    ctx.lineWidth = s * 0.2;
    ctx.lineCap = 'round';
    ctx.beginPath(); ctx.moveTo(-s * 1.0, -s * 1.0); ctx.quadraticCurveTo(-s * 1.5, -s * (1.5 + wag * 0.4), -s * (1.3 - wag * 0.4), -s * 1.9); ctx.stroke();
    // Legs
    ctx.strokeStyle = '#b7793f';
    ctx.lineWidth = s * 0.26;
    for (const [lx, ph] of [[-0.7, 0], [-0.4, Math.PI], [0.5, Math.PI], [0.8, 0]]) {
      const sw = Math.sin(d.phase + ph) * s * 0.2;
      ctx.beginPath(); ctx.moveTo(lx * s, -s * 0.8); ctx.lineTo(lx * s + sw, -s * 0.1); ctx.stroke();
    }
    // Body
    ctx.fillStyle = '#d89b5b';
    ctx.beginPath(); ctx.ellipse(0, -s * 0.95, s * 1.15, s * 0.5, 0, 0, Math.PI * 2); ctx.fill();
    ctx.fillStyle = '#f3d9b8';
    ctx.beginPath(); ctx.ellipse(s * 0.2, -s * 0.75, s * 0.55, s * 0.25, 0, 0, Math.PI * 2); ctx.fill();
    // Head
    ctx.fillStyle = '#d89b5b';
    ctx.beginPath(); ctx.arc(s * 1.05, -s * 1.55, s * 0.55, 0, Math.PI * 2); ctx.fill();
    ctx.beginPath(); ctx.ellipse(s * 1.55, -s * 1.4, s * 0.35, s * 0.25, 0, 0, Math.PI * 2); ctx.fill();
    // Ear
    ctx.fillStyle = '#8a5a2b';
    ctx.beginPath(); ctx.ellipse(s * 0.8, -s * 1.5, s * 0.2, s * 0.42, 0.3 + step * 0.15, 0, Math.PI * 2); ctx.fill();
    // Eye, nose, collar
    ctx.fillStyle = '#1f130a';
    ctx.beginPath(); ctx.arc(s * 1.2, -s * 1.7, s * 0.08, 0, Math.PI * 2); ctx.fill();
    ctx.beginPath(); ctx.arc(s * 1.86, -s * 1.45, s * 0.1, 0, Math.PI * 2); ctx.fill();
    ctx.strokeStyle = '#22c55e';
    ctx.lineWidth = s * 0.14;
    ctx.beginPath(); ctx.arc(s * 1.0, -s * 1.5, s * 0.5, 1.6, 2.5); ctx.stroke();
    if (!d.carry && d.wag > 0) { // happy tongue
      ctx.fillStyle = '#f472b6';
      ctx.beginPath(); ctx.ellipse(s * 1.6, -s * 1.15, s * 0.1, s * 0.16, 0, 0, Math.PI * 2); ctx.fill();
    }
    ctx.restore();
    if (d.carry) this._drawToy(ctx, d.carry, d.carry.x, d.carry.y, this.r * 0.85, 1);
  },

  _drawHud(ctx, W, H) {
    ctx.save();
    ctx.textBaseline = 'top';
    ctx.font = `800 ${H / 13}px ui-rounded, system-ui, sans-serif`;
    ctx.fillStyle = '#fff';
    ctx.shadowColor = 'rgba(0,0,0,0.6)';
    ctx.shadowBlur = 10;
    // Toys put away: a little drawn box + count, top left (the spoken prompt sits top centre).
    const label = this.kid ? `${this.done} / ${KID_TOYS}` : String(this.done);
    ctx.textAlign = 'left';
    const bs = H / 14, gx = 28;
    ctx.fillStyle = '#f59e0b';
    this._round(ctx, gx, 22 + bs * 0.25, bs, bs * 0.8, 6); ctx.fill();
    ctx.fillStyle = '#fbbf24';
    ctx.fillRect(gx - 3, 22 + bs * 0.1, bs + 6, bs * 0.22);
    ctx.fillStyle = '#fff';
    ctx.fillText(label, gx + bs * 1.3, 20);
    if (!this.kid && this.phase !== 'ready') {
      const s = Math.max(0, Math.ceil(this.timeLeft));
      ctx.textAlign = 'right';
      ctx.fillStyle = s <= 10 ? '#fbbf24' : '#fff';
      ctx.fillText(`${Math.floor(s / 60)}:${String(s % 60).padStart(2, '0')}`, W - 90, 20);
    }
    if (this.bannerT > 0 && this.banner) {
      ctx.globalAlpha = Math.min(1, this.bannerT * 2);
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.font = `800 ${H / 7}px ui-rounded, system-ui, sans-serif`;
      ctx.fillStyle = '#fff';
      ctx.shadowColor = '#f59e0b';
      ctx.shadowBlur = 30;
      ctx.fillText(this.banner, W / 2, H * 0.3);
    }
    ctx.restore();
  },
};
