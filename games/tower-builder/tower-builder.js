import { drawReusedArt } from '../../engine/reused-art.js';
// Tower Builder: squat down to pick up a numbered block, stand up tall and reach high to drop it on
// top of the tower. The voice counts every block and says how many more reach the next goal: a bird,
// a cloud, a rainbow, then the moon. The view zooms out as the tower grows. No-fail, no timer.
// At Close (laptop) or Middle distance the legs are out of view, so there's no squat: reach a hand
// down to the cart of blocks to grab one, then reach up high.
// Keyboard: S / Down = squat (grab), Space / Up = reach (place).

import { say } from '../../engine/voice.js';
import { settings } from '../../engine/settings.js';
import { LM } from '../../engine/skeleton.js';
import { BodyFollower, bodyZones } from '../../engine/body-space.js';

const clamp = (x, a, b) => Math.max(a, Math.min(b, x));
const lerp = (a, b, k) => a + (b - a) * k;
const ease = (k) => 1 - (1 - k) ** 3;

const WORDS = ['zero', 'one', 'two', 'three', 'four', 'five', 'six', 'seven', 'eight', 'nine', 'ten', 'eleven', 'twelve',
  'thirteen', 'fourteen', 'fifteen', 'sixteen', 'seventeen', 'eighteen', 'nineteen', 'twenty'];
const word = (n) => WORDS[n] || String(n);
const Cap = (s) => s[0].toUpperCase() + s.slice(1);

// Goals, as total tower height. Each has a friend waiting at the top.
const GOALS = {
  kid: [3, 5, 7, 10],
  normal: [5, 10, 15, 20],
};
const SPOTS = [
  { id: 'bird', the: 'the bird', sky: ['#7cc8f5', '#cdeeff'] },
  { id: 'cloud', the: 'the cloud', sky: ['#5fb0ee', '#bfe6ff'] },
  { id: 'rainbow', the: 'the rainbow', sky: ['#4a7fd6', '#f7c6d9'] },
  { id: 'moon', the: 'the moon', sky: ['#121a4a', '#3b3f8f'] },
];
const COLORS = ['#ff5a6e', '#ffb02e', '#ffe14d', '#4ade80', '#3ec5ff', '#8b7bff', '#ff7ad9'];
const BONES = [[11, 12], [11, 13], [13, 15], [12, 14], [14, 16], [23, 25], [25, 27], [24, 26], [26, 28], [11, 23], [12, 24], [23, 24]];
const HINT_S = 7; // no progress this long: say a friendlier hint

// ---------- sounds ----------
let AC = null;
function audio() {
  if (!AC) { try { AC = new (window.AudioContext || window.webkitAudioContext)(); } catch { return null; } }
  if (AC.state === 'suspended') AC.resume();
  return AC;
}
function tone(f, d, { type = 'sine', vol = 0.15, slide = 0, delay = 0 } = {}) {
  const a = audio(); if (!a) return;
  const t = a.currentTime + delay;
  const o = a.createOscillator(), g = a.createGain();
  o.type = type;
  o.frequency.setValueAtTime(f, t);
  if (slide) o.frequency.exponentialRampToValueAtTime(slide, t + d);
  g.gain.setValueAtTime(0.0001, t);
  g.gain.exponentialRampToValueAtTime(vol, t + 0.01);
  g.gain.exponentialRampToValueAtTime(0.0001, t + d);
  o.connect(g); g.connect(a.destination);
  o.start(t); o.stop(t + d + 0.03);
}
const sfx = {
  grab: () => { tone(420, 0.12, { type: 'triangle', slide: 760 }); },
  thunk: () => { tone(180, 0.18, { slide: 70, vol: 0.35 }); tone(900, 0.05, { type: 'square', vol: 0.04 }); },
  goal: () => [523, 659, 784, 1047, 1319].forEach((f, i) => tone(f, 0.28, { type: 'triangle', delay: i * 0.1, vol: 0.12 })),
  tumble: () => { for (let i = 0; i < 8; i++) tone(220 - i * 15, 0.12, { delay: i * 0.09, vol: 0.2, slide: 90 }); },
};

export const towerBuilder = {
  title: 'Tower Builder',

  get drawsHands() {
    const s = this.engine?.state;
    return (s === 'running' || s === 'grace') && this.phase !== 'done';
  },

  start(engine) {
    this.engine = engine;
    this.keys = { squat: false, reach: false };
    this._onKey = (e) => {
      if (e.target.closest?.('input, select, textarea')) return;
      const down = e.type === 'keydown';
      const k = e.key.toLowerCase();
      if (k === 's' || k === 'arrowdown') this.keys.squat = down;
      if (k === ' ' || k === 'arrowup') { this.keys.reach = down; if (down) e.preventDefault(); }
    };
    addEventListener('keydown', this._onKey);
    addEventListener('keyup', this._onKey);
    this.reset();
  },

  stop() {
    removeEventListener('keydown', this._onKey);
    removeEventListener('keyup', this._onKey);
    this.engine?.ui.prompt(null);
  },

  reset() {
    this.close = settings.distance !== 'far';
    this.goals = settings.kidMode ? GOALS.kid : GOALS.normal;
    this.goalIdx = 0;
    this.tower = []; // [{n, color, wob}]
    this.fallers = [];
    this.confetti = [];
    this.reached = []; // spot ids already reached (they stay happy)
    this.room = new BodyFollower(1.2); // where you stand, so the tower and cart stay beside you
    this.zoom = this._zoomFor(this.goals[0]);
    this.reps = 0;
    this.engine.finish(null);
    this._phase('intro');
    this.engine.ui.prompt(`Let's build a tower up to the bird! ${Cap(word(this.goals[0]))} blocks!`);
  },

  _phase(name) {
    this.phase = name;
    this.phaseT = 0;
    this.hinted = false;
    const n = this.tower.length + 1;
    const ui = this.engine.ui;
    if (name === 'ready') {
      this.block = { n, color: COLORS[(n - 1) % COLORS.length] };
      if (this.close) ui.prompt(this.reps < 2 ? `Reach down and grab block ${word(n)}!` : `Grab block ${word(n)}!`);
      else ui.prompt(this.reps < 2 ? `Squat down and pick up block ${word(n)}!` : `Squat and grab block ${word(n)}!`);
    } else if (name === 'carry') {
      sfx.grab();
      if (this.close) ui.prompt(this.reps < 2 ? 'Now lift it up high!' : 'Reach up high!');
      else ui.prompt(this.reps < 2 ? 'Now stand up tall and reach up high!' : 'Reach up high!');
    }
  },

  update(dt, input) {
    const { W, H } = input;
    this.W = W; this.H = H;
    if ((settings.distance !== 'far') !== this.close && this.phase !== 'done') { this.reset(); return; }
    this._map(input);
    this.room.update(input.player, (q) => this._pt(q), dt);
    this.phaseT += dt;
    const body = this._body(input);
    this.body = body;
    const goal = this.goals[this.goalIdx];
    this.zoom = lerp(this.zoom, this._zoomFor(goal ?? this.tower.length), 1 - Math.exp(-dt * 2));

    switch (this.phase) {
      case 'intro':
        if (this.phaseT > 3.2) this._phase('ready');
        break;
      case 'ready':
        if ((this.close ? body.atPile : body.squat) || this.keys.squat) this._phase('carry');
        else if (this.phaseT > HINT_S && !this.hinted) {
          this.hinted = true;
          if (this.close) this.engine.ui.prompt('Reach your hand down to the cart of blocks!');
          else this.engine.ui.prompt('Bend your knees and squat down low, like sitting on a tiny chair!');
        }
        break;
      case 'carry':
        // Must be standing again, with a hand up high.
        // Up close there's no squat to check.
        if ((this.close || !body.squat) && (body.reach || this.keys.reach)) this._launch();
        else if (this.phaseT > HINT_S && !this.hinted) {
          this.hinted = true;
          this.engine.ui.prompt(body.squat && !this.close ? 'Stand up tall!' : 'Stretch your arms way up high, like a giraffe!');
        }
        break;
      case 'fly': {
        const f = this.flight;
        f.k = clamp(this.phaseT / 0.6, 0, 1);
        if (f.k >= 1) this._land();
        break;
      }
      case 'celebrate':
        if (this.phaseT > 3.5) {
          if (this.goalIdx >= this.goals.length) this._finish();
          else {
            const next = this.goals[this.goalIdx];
            const more = next - this.tower.length;
            this.engine.ui.prompt(`Now let's reach ${SPOTS[this.goalIdx].the}! ${Cap(word(more))} more blocks!`);
            this._phase('announce');
          }
        }
        break;
      case 'announce':
        if (this.phaseT > 2.8) this._phase('ready');
        break;
      case 'next':
        if (this.phaseT > 0.5) this._phase('ready');
        break;
      case 'topple':
        if (this.phaseT > 2.2) this.reset();
        break;
    }

    for (const b of this.tower) b.wob *= Math.exp(-dt * 4);
    for (const f of this.fallers) { f.x += f.vx * dt; f.y += f.vy * dt; f.vy += H * 2 * dt; f.rot += f.spin * dt; }
    this.fallers = this.fallers.filter((f) => f.y < H * 1.5);
    for (const c of this.confetti) { c.x += c.vx * dt; c.y += c.vy * dt; c.vy += H * 0.5 * dt; c.rot += c.spin * dt; c.life -= dt; }
    this.confetti = this.confetti.filter((c) => c.life > 0);
  },

  // Body pose: squatting, a hand up high, a hand on the cart (close up), and where the hands are on screen.
  _body(input) {
    const p = input.player, sig = input.signals;
    const out = { squat: !!sig?.squatting, reach: false, atPile: false, hands: null, present: !!p?.present };
    if (!p?.present || !p.lm) return out;
    const lm = p.lm, scale = p.metrics?.scale || 100, nose = lm[LM.nose];
    const ws = [lm[LM.leftWrist], lm[LM.rightWrist]].filter((w) => w.v >= 0.5);
    // Up close the top of the frame is just above the head, so a hand near the top counts too.
    const top = (input.view?.vh || 720) * 0.12;
    out.reach = ws.some((w) => w.y < nose.y - (this.close ? 0 : 0.15) * scale || (this.close && w.y < top));
    if (ws.length) {
      const sp = ws.map((w) => this._pt(w));
      // The block on the cart, kept inside the camera frame's area so a hand can always reach it
      // (on a tall screen the frame is a band across the middle).
      const pile = this._pileTop(), r = this._blockRect(this.tower.length), f = this.fm;
      const vw = input.view?.vw || 1280, vh = input.view?.vh || 720;
      const gx = clamp(pile.x, f.ox + vw * f.s * 0.12, f.ox + vw * f.s * 0.88);
      const gy = clamp(pile.y - r.h / 2, f.oy + vh * f.s * 0.1, f.oy + vh * f.s * 0.88);
      const reach = Math.max(this.H * 0.14, vh * f.s * 0.16);
      out.atPile = sp.some((q) => Math.hypot(q.x - gx, q.y - gy) < reach);
      out.hands = { x: sp.reduce((s, q) => s + q.x, 0) / sp.length, y: Math.min(...sp.map((q) => q.y)) };
    } else if (p.metrics?.shoulderMid) {
      out.hands = this._pt(p.metrics.shoulderMid);
    }
    return out;
  },

  _launch() {
    const from = this.body.hands ? { ...this.body.hands } : { x: this.W * 0.5, y: this.H * 0.4 };
    this.flight = { from, k: 0 };
    this.engine.ui.prompt(null);
    tone(500, 0.25, { type: 'triangle', slide: 900, vol: 0.1 });
    this._phase('fly');
  },

  _land() {
    const b = this.block;
    this.tower.push({ ...b, wob: 1 });
    this.block = null;
    this.reps++;
    sfx.thunk();
    const n = this.tower.length, goal = this.goals[this.goalIdx];
    if (n >= goal) {
      const spot = SPOTS[this.goalIdx];
      this.reached.push(spot.id);
      this.goalIdx++;
      sfx.goal();
      this._burst(this._towerTop());
      const line = { bird: 'Tweet tweet! The bird loves your tower!', cloud: 'You reached the cloud! So fluffy!',
        rainbow: 'Wow! A rainbow tower!', moon: 'You reached the moon! Amazing!' }[spot.id];
      say(`${Cap(word(n))}! ${line}`, { force: true });
      this._phase('celebrate');
    } else {
      const more = goal - n;
      say(`${Cap(word(n))}! ${more === 1 ? 'One more' : `${Cap(word(more))} more`} to ${SPOTS[this.goalIdx].the}!`, { force: true });
      this._phase('next');
    }
  },

  _finish() {
    this.phase = 'done';
    this.phaseT = 0;
    this.engine.ui.prompt(null);
    const n = this.tower.length;
    this.engine.finish({
      compact: true,
      title: 'All the way to the moon!',
      line: this.close ? `${Cap(word(n))} blocks. Great reaching!` : `${Cap(word(n))} blocks. Great squats!`,
      say: this.close ? `You built a tower of ${word(n)} blocks, all the way to the moon! Great reaching!`
        : `You built a tower of ${word(n)} blocks, all the way to the moon! Great squats!`,
      again: { label: 'Build again', onClick: () => this._topple() },
    });
  },

  // Build again: the tower tumbles down (gently) and a new one starts.
  _topple() {
    if (this.phase === 'topple') return;
    this.engine.finish(null);
    const { W, H } = this;
    this.tower.forEach((b, i) => {
      const r = this._blockRect(i);
      this.fallers.push({ ...b, x: r.x + r.w / 2, y: r.y + r.h / 2, w: r.w, h: r.h,
        vx: (Math.random() * 0.6 + 0.1) * W * (i % 2 ? -1 : 1) * 0.3, vy: -Math.random() * H * 0.3, rot: 0, spin: (Math.random() - 0.5) * 6 });
    });
    this.tower = [];
    sfx.tumble();
    say('Timber! Let\'s build again!', { force: true });
    this.phase = 'topple';
    this.phaseT = 0;
  },

  _burst(at) {
    for (let i = 0; i < 60; i++) {
      const a = Math.random() * Math.PI * 2, s = (0.2 + Math.random() * 0.6) * this.H;
      this.confetti.push({ x: at.x, y: at.y, vx: Math.cos(a) * s, vy: Math.sin(a) * s - this.H * 0.3, rot: a,
        spin: (Math.random() - 0.5) * 10, life: 1.6, color: COLORS[i % COLORS.length], s: this.H * 0.012 });
    }
  },

  // ---------- geometry ----------
  // Camera frame (mirrored px) → screen, whole frame fitted so feet stay in view.
  _map(input) {
    const v = input.view, W = input.W, H = input.H;
    const vw = v?.vw || 1280, vh = v?.vh || 720;
    const s = Math.min(W / vw, H / vh);
    this.fm = { s, ox: (W - vw * s) / 2, oy: (H - vh * s) / 2 };
  },
  _pt(q) { const f = this.fm; return { x: f.ox + q.x * f.s, y: f.oy + q.y * f.s, v: q.v }; },

  // Block height in screen heights, so the next goal (plus its friend) fits on screen.
  _zoomFor(goal) { return Math.min(0.09, 0.66 / (goal + 1.6)); },
  _ground() { return this.H * 0.9; },
  // The tower stands right of you and the cart left of you: at their usual spots, or pushed out past
  // your shoulders when you're close enough to cover them (as far as the screen edge allows).
  _towerX() {
    const bw = Math.min(this.zoom * this.H * 1.7, this.W * 0.16), base = this.W * 0.76;
    const b = this.room?.b;
    if (!b) return base;
    const edge = Math.max(...bodyZones(b).map((z) => z.x1));
    return Math.min(Math.max(base, edge + bw / 2 + this.W * 0.02), this.W - bw / 2 - this.W * 0.01);
  },
  _pileX() {
    const cw = this.W * 0.17, base = this.W * 0.16;
    const b = this.room?.b;
    if (!b) return base;
    const edge = Math.min(...bodyZones(b).map((z) => z.x0));
    return Math.max(Math.min(base, edge - cw / 2 - this.W * 0.02), cw / 2 + this.W * 0.01);
  },
  _blockRect(i) {
    const bh = this.zoom * this.H, bw = Math.min(bh * 1.7, this.W * 0.16);
    return { x: this._towerX() - bw / 2, y: this._ground() - (i + 1) * bh, w: bw, h: bh };
  },
  _towerTop() {
    const r = this._blockRect(this.tower.length - 1);
    return { x: r.x + r.w / 2, y: r.y };
  },

  // ---------- drawing ----------
  render(ctx, input) {
    const { W, H, t } = input;
    if (!this.fm) this._map(input);
    this.W = W; this.H = H;
    const ground = this._ground();

    // Sky: bluer and then darker the higher the goal.
    const si = clamp(this.goalIdx - (this.phase === 'celebrate' || this.phase === 'done' || this.phase === 'topple' ? 1 : 0), 0, SPOTS.length - 1);
    const sky = ctx.createLinearGradient(0, 0, 0, ground);
    sky.addColorStop(0, SPOTS[si].sky[0]); sky.addColorStop(1, SPOTS[si].sky[1]);
    ctx.fillStyle = sky;
    ctx.fillRect(0, 0, W, H);
    if (SPOTS[si].id === 'moon') {
      ctx.fillStyle = '#fff';
      for (let i = 0; i < 50; i++) {
        ctx.globalAlpha = 0.3 + 0.5 * (0.5 + 0.5 * Math.sin(t * 2 + i));
        ctx.fillRect(((i * 0.618) % 1) * W, ((i * 0.381) % 1) * ground * 0.8, 2, 2);
      }
      ctx.globalAlpha = 1;
    }
    // Hills and grass.
    ctx.fillStyle = '#8fd07a';
    ctx.beginPath(); ctx.ellipse(W * 0.25, ground + H * 0.02, W * 0.4, H * 0.12, 0, Math.PI, 0); ctx.fill();
    ctx.fillStyle = '#7cc46a';
    ctx.beginPath(); ctx.ellipse(W * 0.8, ground + H * 0.03, W * 0.35, H * 0.1, 0, Math.PI, 0); ctx.fill();
    ctx.fillStyle = '#5aa84a';
    ctx.fillRect(0, ground, W, H - ground);

    this._drawSpots(ctx, t);
    this._drawPile(ctx, W, H);

    // Tower.
    this.tower.forEach((b, i) => {
      const r = this._blockRect(i);
      const sq = b.wob * 0.15 * Math.sin(t * 30);
      drawBlock(ctx, r.x - r.w * sq / 2, r.y + r.h * sq, r.w * (1 + sq), r.h * (1 - sq), b.color, b.n);
    });
    for (const f of this.fallers) {
      ctx.save(); ctx.translate(f.x, f.y); ctx.rotate(f.rot);
      drawBlock(ctx, -f.w / 2, -f.h / 2, f.w, f.h, f.color, f.n);
      ctx.restore();
    }

    // You.
    const p = input.player;
    if (p?.present && p.lm && settings.feed !== 'off') {
      const pts = p.lm.map((q) => this._pt(q));
      drawFigure(ctx, pts, (p.metrics?.scale || 100) * this.fm.s, 'rgba(255,255,255,0.55)');
    }
    // Hand glows.
    if (this.drawsHands && p?.present && p.lm) {
      for (const [i, col] of [[LM.leftWrist, '#ff5ad1'], [LM.rightWrist, '#3ee6ff']]) {
        if (p.lm[i].v < 0.5) continue;
        const q = this._pt(p.lm[i]);
        const g = ctx.createRadialGradient(q.x, q.y, 0, q.x, q.y, H * 0.035);
        g.addColorStop(0, col); g.addColorStop(1, col + '00');
        ctx.fillStyle = g;
        ctx.beginPath(); ctx.arc(q.x, q.y, H * 0.035, 0, Math.PI * 2); ctx.fill();
      }
    }

    // The block: waiting on the pile, carried in your hands, or flying to the top.
    const r = this._blockRect(this.tower.length);
    if (this.block && this.phase === 'ready') {
      const pile = this._pileTop();
      const bob = Math.sin(t * 4) * H * 0.008;
      drawBlock(ctx, pile.x - r.w / 2, pile.y - r.h + bob, r.w, r.h, this.block.color, this.block.n, 0.5 + 0.5 * Math.sin(t * 5));
      this._arrow(ctx, pile.x, pile.y - r.h - H * 0.05, t, 1);
    } else if (this.block && this.phase === 'carry') {
      const hnd = this.body?.hands || { x: W * 0.5, y: H * 0.5 };
      drawBlock(ctx, hnd.x - r.w / 2, hnd.y - r.h * 0.85, r.w, r.h, this.block.color, this.block.n);
      this._arrow(ctx, hnd.x, hnd.y - r.h - H * 0.05, t, -1);
    } else if (this.block && this.phase === 'fly') {
      const f = this.flight, k = ease(f.k);
      const tx = r.x + r.w / 2, ty = r.y;
      const x = lerp(f.from.x, tx, k), y = lerp(f.from.y, ty, k) - Math.sin(Math.PI * f.k) * H * 0.18;
      ctx.save(); ctx.translate(x, y + r.h / 2); ctx.rotate((1 - k) * 0.6);
      drawBlock(ctx, -r.w / 2, -r.h / 2, r.w, r.h, this.block.color, this.block.n);
      ctx.restore();
    }

    for (const c of this.confetti) {
      ctx.save(); ctx.globalAlpha = clamp(c.life / 0.6, 0, 1);
      ctx.translate(c.x, c.y); ctx.rotate(c.rot);
      ctx.fillStyle = c.color; ctx.fillRect(-c.s, -c.s / 2, c.s * 2, c.s);
      ctx.restore();
    }

    this._counter(ctx, W, H);
  },

  // The block pile on the left: a wooden cart of blocks.
  _pileTop() { return { x: this._pileX(), y: this._ground() - this.H * 0.12 }; },
  _drawPile(ctx, W, H) {
    const x = this._pileX(), g = this._ground();
    const cw = W * 0.17, ch = H * 0.09;
    ctx.fillStyle = '#b07a45';
    roundRect(ctx, x - cw / 2, g - ch - H * 0.03, cw, ch, H * 0.012); ctx.fill();
    ctx.fillStyle = '#8a5a30';
    ctx.fillRect(x - cw / 2, g - ch * 0.55 - H * 0.03, cw, ch * 0.12);
    ctx.fillStyle = '#3b3b3b';
    for (const dx of [-0.32, 0.32]) { ctx.beginPath(); ctx.arc(x + dx * cw, g - H * 0.025, H * 0.025, 0, Math.PI * 2); ctx.fill(); }
    // A few blocks peeking out.
    const s = H * 0.035;
    ['#3ec5ff', '#ffe14d', '#ff5a6e', '#4ade80'].forEach((c, i) => {
      ctx.fillStyle = c;
      roundRect(ctx, x - cw * 0.4 + i * cw * 0.22, g - ch - H * 0.03 - s * 0.6, s * 1.3, s, s * 0.2); ctx.fill();
    });
  },

  _arrow(ctx, x, y, t, dir) {
    const a = this.H * 0.035, o = Math.sin(t * 6) * this.H * 0.012 * dir;
    ctx.save();
    ctx.translate(x, y + o);
    ctx.fillStyle = '#fff';
    ctx.strokeStyle = 'rgba(0,0,0,0.35)'; ctx.lineWidth = 3;
    ctx.beginPath();
    if (dir > 0) { ctx.moveTo(-a, -a); ctx.lineTo(a, -a); ctx.lineTo(0, a * 0.4); }
    else { ctx.moveTo(-a, a); ctx.lineTo(a, a); ctx.lineTo(0, -a * 0.4); }
    ctx.closePath(); ctx.fill(); ctx.stroke();
    ctx.restore();
  },

  // The friend waiting at each goal height, beside the tower. Reached ones stay and smile.
  _drawSpots(ctx, t) {
    const H = this.H;
    this.goals.forEach((g, i) => {
      if (i > this.goalIdx) return; // only the next goal and the ones already reached
      const r = this._blockRect(g - 1);
      const happy = this.reached.includes(SPOTS[i].id);
      const x = r.x + r.w + H * 0.09, y = r.y + r.h * 0.3;
      if (y < -H * 0.2) return;
      drawSpot(ctx, SPOTS[i].id, x, y, H * 0.06, t, happy);
      if (!happy) {
        // A dashed line marks the goal height.
        ctx.save();
        ctx.setLineDash([10, 8]); ctx.strokeStyle = 'rgba(255,255,255,0.7)'; ctx.lineWidth = 3;
        ctx.beginPath(); ctx.moveTo(r.x - H * 0.04, r.y); ctx.lineTo(r.x + r.w + H * 0.02, r.y); ctx.stroke();
        ctx.restore();
      }
    });
  },

  // Blocks so far, top right: a big number.
  _counter(ctx, W, H) {
    ctx.save();
    ctx.fillStyle = '#fff';
    ctx.font = `800 ${H / 11}px ui-rounded, system-ui, sans-serif`;
    ctx.textAlign = 'right'; ctx.textBaseline = 'middle';
    ctx.shadowColor = 'rgba(0,0,0,0.45)'; ctx.shadowBlur = 8;
    ctx.fillText(String(this.tower.length), W - H * 0.04, H * 0.15);
    ctx.restore();
  },
};

// ---------- drawing helpers ----------
function drawBlock(c, x, y, w, h, color, n, glow = 0) {
  c.save();
  if (glow) { c.shadowColor = '#fff'; c.shadowBlur = 10 + glow * 20; }
  roundRect(c, x, y, w, h, Math.min(w, h) * 0.16);
  c.fillStyle = color; c.fill();
  c.shadowBlur = 0;
  c.fillStyle = 'rgba(255,255,255,0.3)';
  roundRect(c, x + w * 0.06, y + h * 0.08, w * 0.88, h * 0.22, h * 0.1); c.fill();
  c.strokeStyle = 'rgba(0,0,0,0.25)'; c.lineWidth = Math.max(1.5, h * 0.05);
  roundRect(c, x, y, w, h, Math.min(w, h) * 0.16); c.stroke();
  if (h > 14) {
    c.fillStyle = '#fff';
    c.font = `900 ${h * 0.68}px ui-rounded, system-ui, sans-serif`;
    c.textAlign = 'center'; c.textBaseline = 'middle';
    c.strokeStyle = 'rgba(0,0,0,0.35)'; c.lineWidth = Math.max(2, h * 0.07);
    c.strokeText(String(n), x + w / 2, y + h * 0.55);
    c.fillText(String(n), x + w / 2, y + h * 0.55);
  }
  c.restore();
}

function drawSpot(c, id, x, y, s, t, happy) {
  c.save();
  c.translate(x, y + Math.sin(t * 2) * s * 0.08);
  const face = (fy = 0) => {
    c.fillStyle = '#222';
    c.beginPath(); c.arc(-s * 0.22, fy - s * 0.08, s * 0.07, 0, Math.PI * 2); c.arc(s * 0.22, fy - s * 0.08, s * 0.07, 0, Math.PI * 2); c.fill();
    c.strokeStyle = '#222'; c.lineWidth = s * 0.06; c.lineCap = 'round';
    c.beginPath();
    if (happy) c.arc(0, fy + s * 0.05, s * 0.2, 0.15 * Math.PI, 0.85 * Math.PI);
    else { c.moveTo(-s * 0.12, fy + s * 0.15); c.lineTo(s * 0.12, fy + s * 0.15); }
    c.stroke();
  };
  if (id === 'bird') {
    const flap = Math.sin(t * (happy ? 14 : 4)) * 0.5;
    c.fillStyle = '#ffcf3e';
    c.beginPath(); c.ellipse(0, 0, s * 0.7, s * 0.55, 0, 0, Math.PI * 2); c.fill();
    c.fillStyle = '#f2a93b';
    c.save(); c.rotate(-0.4 - flap); c.beginPath(); c.ellipse(-s * 0.5, -s * 0.1, s * 0.45, s * 0.2, 0, 0, Math.PI * 2); c.fill(); c.restore();
    c.fillStyle = '#ff8a3d';
    c.beginPath(); c.moveTo(s * 0.6, -s * 0.05); c.lineTo(s * 0.95, s * 0.05); c.lineTo(s * 0.6, s * 0.15); c.closePath(); c.fill();
    face();
  } else if (id === 'cloud') {
    c.fillStyle = '#fff';
    for (const [dx, dy, r] of [[-0.6, 0.1, 0.45], [0, -0.15, 0.6], [0.6, 0.1, 0.45], [0, 0.25, 0.5]]) {
      c.beginPath(); c.arc(dx * s, dy * s, r * s, 0, Math.PI * 2); c.fill();
    }
    face(s * 0.05);
  } else if (id === 'rainbow') {
    if (!drawReusedArt(c, 'rainbow', -s*1.1, -s*.85, s*2.2, s*1.6))
    ['#ff5a6e', '#ffb02e', '#ffe14d', '#4ade80', '#3ec5ff', '#8b7bff'].forEach((col, i) => {
      c.strokeStyle = col; c.lineWidth = s * 0.16;
      c.beginPath(); c.arc(0, s * 0.5, s * (1.1 - i * 0.15), Math.PI, 0); c.stroke();
    });
    if (happy) { c.fillStyle = '#fff'; c.globalAlpha = 0.5 + 0.5 * Math.sin(t * 5); c.beginPath(); c.arc(s * 0.8, -s * 0.5, s * 0.1, 0, Math.PI * 2); c.fill(); }
  } else if (id === 'moon') {
    c.shadowColor = '#fff6c0'; c.shadowBlur = s * (happy ? 0.8 : 0.4);
    c.fillStyle = '#fff3b0';
    c.beginPath(); c.arc(0, 0, s * 0.75, 0, Math.PI * 2); c.fill();
    c.shadowBlur = 0;
    c.fillStyle = 'rgba(200,180,110,0.5)';
    c.beginPath(); c.arc(s * 0.3, s * 0.35, s * 0.12, 0, Math.PI * 2); c.arc(-s * 0.35, s * 0.3, s * 0.08, 0, Math.PI * 2); c.fill();
    face();
  }
  c.restore();
}

function drawFigure(c, pts, scale, color) {
  const vis = (i) => pts[i] && pts[i].v >= 0.5;
  const width = Math.max(6, scale * 0.32);
  c.save();
  c.fillStyle = color; c.strokeStyle = color;
  c.lineCap = 'round'; c.lineJoin = 'round';
  if ([11, 12, 24, 23].every(vis)) {
    c.beginPath();
    [11, 12, 24, 23].forEach((i, n) => (n ? c.lineTo(pts[i].x, pts[i].y) : c.moveTo(pts[i].x, pts[i].y)));
    c.closePath(); c.fill();
  }
  c.lineWidth = width;
  c.beginPath();
  for (const [a, b] of BONES) {
    if (!vis(a) || !vis(b)) continue;
    c.moveTo(pts[a].x, pts[a].y); c.lineTo(pts[b].x, pts[b].y);
  }
  c.stroke();
  if (vis(0)) { c.beginPath(); c.ellipse(pts[0].x, pts[0].y, width * 0.85, width * 1.05, 0, 0, Math.PI * 2); c.fill(); }
  c.restore();
}

function roundRect(c, x, y, w, h, r) {
  c.beginPath();
  c.moveTo(x + r, y);
  c.arcTo(x + w, y, x + w, y + h, r); c.arcTo(x + w, y + h, x, y + h, r);
  c.arcTo(x, y + h, x, y, r); c.arcTo(x, y, x + w, y, r);
  c.closePath();
}
