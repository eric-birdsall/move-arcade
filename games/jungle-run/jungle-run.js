// Jungle Run: a first-person hurdles race down a jungle path against a frog. You run by yourself;
// jump with your whole body (signals 'jump' event) to jump the logs, bamboo hurdles, rocks, mud and
// a sleepy crocodile coming toward you. Space / up arrow / a tap also jump. No-fail: bumping an
// obstacle knocks it aside and slows you down; the frog only wins after several trips near the end.
// Little-kids mode: slower, and the race pauses before every obstacle until you jump.
// Normal mode: only the first three obstacles of race 1 wait for you. Each won race is a bit faster.
//
// The view is a Canvas 2D pinhole camera at the runner's eyes: world x = sideways, y = up,
// z = distance along the path (the same "virtual px" units the race logic has always used).
// Ground, walls and canopy are projected planes with distance haze; everything standing on the
// path is a billboard drawn at its own depth, back to front. Jumping lifts the camera.

import { say } from '../../engine/voice.js';
import { settings } from '../../engine/settings.js';

const LEVEL_KEY = 'moveArcade.jungleRun.level';
const G = 2400, JV = 1000; // virtual px/s², jump speed → about 0.83 s in the air, 208 px high
const TYPES = { hurdle: { w: 34, h: 72 }, log: { w: 54, h: 50 }, rock: { w: 66, h: 56 }, mud: { w: 130, h: 10 }, croc: { w: 140, h: 36 } };
const typesFor = (lv) => (lv === 1 ? ['hurdle', 'log'] : lv === 2 ? ['hurdle', 'log', 'rock', 'mud'] : ['hurdle', 'log', 'rock', 'mud', 'croc']);
const ONES = ['zero', 'one', 'two', 'three', 'four', 'five', 'six', 'seven', 'eight', 'nine', 'ten', 'eleven',
  'twelve', 'thirteen', 'fourteen', 'fifteen', 'sixteen', 'seventeen', 'eighteen', 'nineteen'];
const TENS = ['', '', 'twenty', 'thirty', 'forty', 'fifty', 'sixty', 'seventy', 'eighty', 'ninety'];
const words = (n) => (n < 20 ? ONES[n] : n < 100 ? TENS[Math.floor(n / 10)] + (n % 10 ? '-' + ONES[n % 10] : '') : String(n));
const OOPS = ['Oops! Keep going!', 'Up you get!', 'Whoa! Keep running!'];
const GREAT = ['Great jump!', 'Wow, so high!', 'Super jumping!'];
const rnd = (a, b) => a + Math.random() * (b - a);
const pick = (a) => a[Math.floor(Math.random() * a.length)];
const clamp = (x, a, b) => Math.max(a, Math.min(b, x));
const hash = (i, s = 0) => { const x = Math.sin(i * 127.1 + s * 311.7) * 43758.5453; return x - Math.floor(x); };

// ---------- 3D world ----------
const EYE = 110;      // eye height on the ground
const BACK = 90;      // camera sits this far behind the runner's body, so obstacles stay in view up close
const LANE = -30;     // runner's lane (sideways); the frog races in the lane to the right
const FROG_X = 95;
const PATH = 170;     // half width of the dirt path
const WALL = 560;     // jungle walls either side
const ROOF = 640;     // leafy canopy overhead
const DRAW = 3000;    // draw distance; haze reaches full at the end
const NEAR = 10;
const HAZE = [205, 228, 178];
const SLOT = 110;     // scenery spacing along the path

const rgbCache = new Map();
function rgbOf(hex) {
  let v = rgbCache.get(hex);
  if (!v) {
    const n = parseInt(hex.slice(1), 16);
    v = hex.length === 4
      ? [((n >> 8) & 15) * 17, ((n >> 4) & 15) * 17, (n & 15) * 17]
      : [(n >> 16) & 255, (n >> 8) & 255, n & 255];
    rgbCache.set(hex, v);
  }
  return v;
}
const fogK = (d) => clamp((d - 250) / (DRAW - 250), 0, 1) ** 0.85;
function fogged(hex, d) {
  if (hex[0] !== '#') return hex;
  const k = fogK(d);
  if (k < 0.01) return hex;
  const c = rgbOf(hex);
  return `rgb(${Math.round(c[0] + (HAZE[0] - c[0]) * k)},${Math.round(c[1] + (HAZE[1] - c[1]) * k)},${Math.round(c[2] + (HAZE[2] - c[2]) * k)})`;
}

const STYLE = `
.jr-tap { position: fixed; inset: 0; }
.jr-results { position: fixed; inset: 0; display: grid; place-items: center; background: rgba(8,40,14,0.45); text-align: center; }
.jr-card { background: rgba(255,250,230,0.96); color: #3b2a12; border-radius: 36px; padding: 28px 48px; border: 8px solid #7cc35a;
  box-shadow: 0 20px 50px rgba(0,0,0,.4); }
.jr-prize { display: flex; align-items: center; justify-content: center; gap: 48px; margin-bottom: 20px; }
.jr-prize svg.medal { width: min(22vh, 180px); height: auto; }
.jr-bn { display: flex; align-items: center; gap: 14px; font-size: min(14vh, 110px); font-weight: 800; }
.jr-bn svg { width: min(12vh, 100px); height: auto; }
.jr-card .ma-menu { display: flex; gap: 18px; justify-content: center; flex-wrap: wrap; }
`;
const BANANA_SVG = '<svg viewBox="0 0 60 50" aria-hidden="true"><path d="M8 14 Q14 44 50 38" stroke="#b07f00" stroke-width="15" fill="none" stroke-linecap="round"/><path d="M8 14 Q14 44 50 38" stroke="#ffd84d" stroke-width="10" fill="none" stroke-linecap="round"/><circle cx="8" cy="12" r="3.5" fill="#6b4a12"/><circle cx="51" cy="38" r="3" fill="#6b4a12"/></svg>';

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
  g.gain.exponentialRampToValueAtTime(o.vol || 0.15, t + 0.01);
  g.gain.exponentialRampToValueAtTime(0.0001, t + d);
  os.connect(g); g.connect(a.destination);
  os.start(t); os.stop(t + d + 0.03);
}
let noiseBuf = null;
function noise(d, o = {}) {
  const a = audio(); if (!a) return;
  if (!noiseBuf) {
    noiseBuf = a.createBuffer(1, a.sampleRate, a.sampleRate);
    const ch = noiseBuf.getChannelData(0);
    for (let i = 0; i < ch.length; i++) ch[i] = Math.random() * 2 - 1;
  }
  const t = a.currentTime;
  const src = a.createBufferSource(), f = a.createBiquadFilter(), g = a.createGain();
  src.buffer = noiseBuf; f.type = 'bandpass'; f.frequency.value = o.freq || 800; f.Q.value = o.q || 1;
  g.gain.setValueAtTime(o.vol || 0.12, t); g.gain.exponentialRampToValueAtTime(0.0001, t + d);
  src.connect(f); f.connect(g); g.connect(a.destination);
  src.start(t, Math.random() * 0.5); src.stop(t + d + 0.02);
}
const sfx = {
  jump: () => tone(300, 0.24, { type: 'triangle', slide: 720, vol: 0.13 }),
  land: () => noise(0.07, { freq: 260, vol: 0.06 }),
  banana: () => { tone(1047, 0.09, { type: 'triangle', vol: 0.1 }); tone(1568, 0.14, { type: 'triangle', vol: 0.1, delay: 0.06 }); },
  bonk: () => { tone(200, 0.22, { type: 'triangle', slide: 110, vol: 0.18 }); noise(0.1, { freq: 400, vol: 0.08 }); },
  splash: () => { noise(0.4, { freq: 1200, q: 0.7, vol: 0.14 }); tone(500, 0.15, { slide: 200, vol: 0.05 }); },
  go: () => { tone(988, 0.35, { type: 'triangle', vol: 0.14 }); tone(1319, 0.35, { type: 'triangle', vol: 0.08 }); },
  yay: () => [523, 659, 784, 1047, 784, 1047].forEach((f, i) => tone(f, 0.26, { type: 'triangle', vol: 0.12, delay: i * 0.11 })),
  nice: () => [659, 784].forEach((f, i) => tone(f, 0.18, { type: 'triangle', vol: 0.08, delay: i * 0.08 })),
};

export const jungleRun = {
  title: 'Jungle Run',

  // The engine's hand glows would float over the jungle; show them only on the results card and pause screens.
  get drawsHands() {
    const s = this.engine?.state;
    return (s === 'running' || s === 'grace') && this.phase !== 'results';
  },

  start(engine) {
    this.engine = engine;
    if (!document.querySelector('style[data-jr]')) {
      const s = document.createElement('style');
      s.dataset.jr = '';
      s.textContent = STYLE;
      document.head.appendChild(s);
    }
    try { this.level = Math.max(1, parseInt(localStorage.getItem(LEVEL_KEY), 10) || 1); } catch { this.level = 1; }
    this._buildUI();
    this._onKey = (e) => {
      if (e.repeat || e.target.closest?.('input, select, textarea')) return;
      if ([' ', 'arrowup', 'w'].includes(e.key.toLowerCase())) { e.preventDefault(); this._press(); }
    };
    addEventListener('keydown', this._onKey);
    this.time = 0;
    this._newRace('first');
  },

  stop() {
    removeEventListener('keydown', this._onKey);
    this.engine?.ui.prompt(null);
  },

  onPause() { this.engine.ui.prompt(null); },

  // ---------- race setup ----------
  _newRace(opening) {
    const kid = !!this.engine.input?.kidMode;
    const lv = this.level;
    this.kid = kid;
    const speed = Math.min(330 + 26 * (lv - 1), 520) * (kid ? 0.85 : 1);
    const R = { lv, speed, obs: [], bananas: [], L: 0, got: 0, trips: 0, streak: 0, winner: null, helped: 0, said: {}, fin: 0, frogRel: 100 };
    const ts = typesFor(lv);
    let x = 1000, last = null;
    // Bananas sit on the path of a well-timed jump.
    const arcY = (dx) => 208 + 36 - (G / 2) * (dx / speed) ** 2;
    const n = Math.min(5 + 2 * lv, 22);
    for (let i = 0; i < n; i++) {
      let type = i === 0 ? 'log' : i === 1 ? 'hurdle' : pick(ts);
      if (type === last) type = pick(ts);
      last = type;
      const T = TYPES[type];
      R.obs.push({ type, x, w: T.w, h: T.h, hit: false, passed: false, kt: 0, side: Math.random() < 0.5 ? -1 : 1, seed: Math.random() * 100 });
      if (type !== 'mud' && Math.random() < 0.75) {
        const c = x + T.w / 2;
        for (const dx of [-95, 0, 95]) R.bananas.push({ x: c + dx, y: arcY(dx), got: false });
      }
      // Body jumps need recovery time, so gaps are roomier than in a tap game.
      const gap = speed * (1.6 + Math.random() * (lv === 1 ? 1.3 : lv < 4 ? 1.0 : 0.8));
      if (Math.random() < 0.55) {
        const gx = x + T.w + gap * 0.42;
        for (let k = 0; k < 3; k++) R.bananas.push({ x: gx + k * 46, y: 34, got: false });
      }
      x += T.w + gap;
    }
    R.L = x + 400;
    this.R = R;
    this.P = { x: 0, y: 0, vy: 0, ground: true, pace: 1, stumble: 0, phase: 0, buf: 0, squash: 0, mud: 0 };
    // The frog starts just ahead, in its own lane to the right, so you can see who you're racing.
    this.F = { x: 100, hop: 0 };
    this.parts = [];
    this.splats = [];
    this.flyers = [];
    this.confetti = [];
    this.arm = { lx: 0, ly: 0, rx: 0, ry: 0 };
    this.timeScale = 1;
    this.helpOn = false;
    this.helpO = null;
    this.lastSay = -9;
    this.goT = -9;
    this.phase = 'ready';
    this.readyT = 0;
    this.resultsEl.classList.add('ma-hidden');
    this.tapEl.classList.remove('ma-hidden');
    const lead = opening === 'next' ? 'Next race! A little faster! ' : opening === 'again' ? "Let's race again! " : "Let's race the frog! ";
    this.engine.ui.prompt('Jump up high to jump over the logs!', { speak: false });
    say(lead + 'Jump up high to jump over the logs!', { force: true });
  },

  _press() {
    audio();
    if (this.phase === 'run') this.P.buf = 0.25;
  },

  _say(text, gap = 2.5) {
    if (this.time - this.lastSay > gap) { this.lastSay = this.time; say(text, { force: true }); }
  },

  // ---------- update ----------
  update(dt, input) {
    this.time += dt;
    const { R, P, F } = this;
    if (input.events?.includes('jump')) this._press();
    this._layout(input.W, input.H);

    if (this.phase === 'ready') {
      this.readyT += dt;
      if (this.readyT > 3.2) {
        this.phase = 'run';
        this.goT = this.time;
        sfx.go();
        say('Go!', { force: true });
        this.engine.ui.prompt(null);
      }
      return;
    }
    if (this.phase === 'results') { this._updateParts(dt, dt); return; }

    // Helper: slow time, then stop, before an obstacle until the player jumps.
    let target = 1;
    this.helpOn = false;
    this.helpO = null;
    const helping = this.kid || (R.lv === 1 && R.helped < 3);
    if (this.phase === 'run' && helping) {
      const o = R.obs.find((q) => !q.passed && !q.hit);
      if (o && o.type !== 'mud') {
        const d = o.x - (P.x + 16);
        if (P.ground && P.stumble <= 0 && d > 0 && d < R.speed * 0.3) {
          target = d < R.speed * 0.2 ? 0 : 0.05;
          this.helpOn = true;
          this.helpO = o;
          if (!o.helpSaid) { o.helpSaid = true; this.lastSay = this.time; say('Jump!', { force: true }); }
        }
      }
    }
    this.timeScale += (target - this.timeScale) * Math.min(1, dt * (target < 1 ? 14 : 8));
    const sdt = dt * this.timeScale;

    let v = 0;
    if (this.phase === 'run') {
      P.pace = Math.min(1, P.pace + sdt * 0.9);
      v = R.speed * P.pace;
    } else if (this.phase === 'finish') {
      R.fin += dt;
      v = R.speed * Math.max(0, 1 - R.fin / 1.3);
    }
    P.x += v * sdt;
    if (P.ground) P.phase += (v * sdt) / 34;
    P.buf -= dt;
    if (P.stumble > 0) P.stumble -= sdt;
    if (P.mud > 0) P.mud -= sdt;
    if (P.buf > 0 && P.ground && P.stumble <= 0 && this.phase === 'run') {
      P.vy = JV; P.ground = false; P.buf = 0; sfx.jump(); this._dust(6);
      // If the helper had stopped time, restart it now so the jump takes off (and doesn't land at once).
      if (this.timeScale < 0.3) this.timeScale = 0.3;
    }
    if (!P.ground) {
      P.vy -= G * sdt; P.y += P.vy * sdt;
      if (P.y <= 0 && P.vy <= 0) { P.y = 0; P.vy = 0; P.ground = true; P.squash = 1; sfx.land(); this._dust(8); }
    }
    P.squash = Math.max(0, P.squash - sdt * 5);
    if (this.phase === 'finish' && R.winner === 'you' && P.ground && R.fin > 1.3 && R.fin < 3) { P.vy = 620; P.ground = false; }

    for (const o of R.obs) {
      if (o.hit) { o.kt += sdt; continue; }
      if (!o.passed && P.x - 16 > o.x + o.w) {
        o.passed = true;
        if (R.lv === 1 && R.helped < 3) R.helped++;
        R.streak++;
        if (o.type !== 'mud') { sfx.nice(); if (R.streak % 4 === 0) this._say(pick(GREAT), 4); }
      }
      const overlapX = P.x + 16 > o.x + 8 && P.x - 16 < o.x + o.w - 8;
      if (!overlapX || o.passed) continue;
      if (o.type === 'mud') {
        if (P.y < 4) {
          o.hit = true; R.streak = 0; P.pace = Math.min(P.pace, 0.45); P.mud = 1.6; sfx.splash();
          this._mudSplash();
          this._say('Splish splash! Muddy feet!', 3);
        }
      } else if (P.y < o.h - 10) {
        o.hit = true; R.streak = 0; R.trips++; P.pace = 0.2; P.stumble = 0.45; sfx.bonk(); this._dust(10);
        this._say(pick(OOPS), 3);
      }
    }
    for (const b of R.bananas) {
      if (b.got) continue;
      if (Math.abs(b.x - P.x) < 36 && Math.abs(b.y - (P.y + 38)) < 50) {
        b.got = true; R.got++; sfx.banana(); this._grabBanana(b);
      }
    }

    // Frog: steady hops, a bit slower than a clean run, kept near the runner so the race stays close.
    const fv0 = R.speed * (R.lv === 1 || this.kid ? 0.88 : R.lv < 4 ? 0.92 : 0.94);
    let fv = fv0;
    const rel = F.x - P.x;
    if (rel < -250) fv = Math.max(fv0, v);
    if (rel > 430) fv = Math.min(fv0, v);
    if (F.x > R.L + 90) fv = 0;
    F.x += fv * sdt;
    if (fv > 0) F.hop += (sdt * fv) / 120; else F.hop = Math.ceil(F.hop);
    if (this.phase === 'run' && R.frogRel < 0 && rel >= 0 && !R.said.frog) { R.said.frog = true; this._say('Catch that frog!', 2); }
    R.frogRel = rel;
    if (!R.winner && F.x >= R.L) R.winner = 'frog';

    if (this.phase === 'run') {
      if (!R.said.half && P.x > R.L / 2) { R.said.half = true; this._say('Halfway there!', 1); }
      if (!R.said.almost && P.x > R.L - R.speed * 3.2) { R.said.almost = true; this._say('Almost there! Go, go, go!', 1); }
      if (P.x >= R.L) {
        if (!R.winner) R.winner = 'you';
        this.phase = 'finish';
        R.fin = 0;
        if (R.winner === 'you') { sfx.yay(); this._burstConfetti(); } else sfx.nice();
      }
    }
    if (this.phase === 'finish' && R.fin > 2.6) this._showResults();
    this._updateParts(sdt, dt);
  },

  _layout(W, H) {
    // HUD units: at least 760 wide and 540 tall, scaled to the screen.
    this.W = W; this.H = H;
    this.SC = Math.min(H / 540, W / 760);
    this.VW = W / this.SC;
    this.VH = H / this.SC;
  },

  // Screen-space effects (screen px).
  _dust(n) {
    const { W, H } = this;
    for (let i = 0; i < n; i++) {
      const side = i % 2 ? 1 : -1;
      this.parts.push({ x: W / 2 + side * rnd(W * 0.1, W * 0.35), y: H + 10, vx: side * rnd(40, 220), vy: rnd(-420, -200), life: rnd(0.35, 0.6), t: 0, r: rnd(H * 0.02, H * 0.045), col: '#d8b27a', g: 900 });
    }
  },
  _mudSplash() {
    const { W, H } = this;
    for (let i = 0; i < 9; i++) {
      const side = i % 2 ? 1 : -1;
      this.splats.push({ x: W / 2 + side * rnd(W * 0.12, W * 0.46), y: rnd(H * 0.55, H * 0.98), r: rnd(H * 0.03, H * 0.07), t: 0, life: 1.6, seed: Math.random() * 10 });
    }
    for (let i = 0; i < 18; i++) this.parts.push({ x: W / 2 + rnd(-W * 0.3, W * 0.3), y: H + 10, vx: rnd(-300, 300), vy: rnd(-700, -350), life: rnd(0.4, 0.7), t: 0, r: rnd(H * 0.012, H * 0.03), col: '#6d4424', g: 1400 });
  },
  _grabBanana(b) {
    const p = this._proj(LANE, b.y, b.x);
    const x = p ? clamp(p.x, this.W * 0.2, this.W * 0.8) : this.W / 2;
    const y = p ? clamp(p.y, this.H * 0.2, this.H * 0.8) : this.H * 0.7;
    for (let i = 0; i < 8; i++) {
      const a = (i / 8) * Math.PI * 2, sp = this.H * 0.35;
      this.parts.push({ x, y, vx: Math.cos(a) * sp, vy: Math.sin(a) * sp, life: 0.4, t: 0, r: this.H * 0.012, col: '#fff3a0', g: 0, star: true });
    }
    this.flyers.push({ x, y, t: 0 });
  },
  _burstConfetti() {
    const cols = ['#ff6b8b', '#ffd23f', '#7cdb5a', '#4fc3f7', '#ff9f43', '#c58bff'];
    for (let i = 0; i < 90; i++) this.confetti.push({ x: rnd(0, this.VW), y: rnd(-this.VH * 0.6, -10), vy: rnd(90, 190), vx: rnd(-30, 30), rot: rnd(0, 6), vr: rnd(-4, 4), col: pick(cols), s: rnd(6, 12), leaf: Math.random() < 0.4 });
  },
  _updateParts(sdt, dt) {
    for (const p of this.parts) { p.t += sdt; p.x += p.vx * sdt; p.y += p.vy * sdt; p.vy += p.g * sdt; }
    this.parts = this.parts.filter((p) => p.t < p.life);
    for (const s of this.splats) s.t += dt;
    this.splats = this.splats.filter((s) => s.t < s.life);
    for (const f of this.flyers) f.t += dt;
    this.flyers = this.flyers.filter((f) => f.t < 0.55);
    for (const c of this.confetti) { c.y += c.vy * dt; c.x += (c.vx + Math.sin(this.time * 2 + c.rot) * 40) * dt; c.rot += c.vr * dt; }
    this.confetti = this.confetti.filter((c) => c.y < this.VH + 20);
  },

  // ---------- results ----------
  _buildUI() {
    const layer = this.engine.ui.gameLayer;
    // Mouse / touch: tap anywhere to jump (in ?sim=1 the mouse is a hand, so use J or Space there).
    this.tapEl = document.createElement('div');
    this.tapEl.className = 'jr-tap';
    if (!this.engine.sim) this.tapEl.addEventListener('pointerdown', (e) => { e.preventDefault(); this._press(); });
    layer.appendChild(this.tapEl);

    const el = document.createElement('div');
    el.className = 'jr-results ma-hidden';
    el.innerHTML = `
      <div class="jr-card">
        <div class="jr-prize">
          <svg class="medal" viewBox="0 0 120 160" aria-hidden="true">
            <path d="M30 0 L52 62 L40 66 L18 4 Z" fill="#e24a3b"/><path d="M90 0 L68 62 L80 66 L102 4 Z" fill="#3b7de2"/>
            <circle cx="60" cy="102" r="50" class="jr-rim"/><circle cx="60" cy="102" r="40" class="jr-face"/>
            <text x="60" y="122" text-anchor="middle" font-size="56" font-weight="bold" fill="#fff" class="jr-place">1</text>
          </svg>
          <div class="jr-bn">${BANANA_SVG}<span class="jr-got">0</span></div>
        </div>
        <div class="ma-menu">
          <button class="ma-btn ma-primary" data-hover data-act="again"><span>Next race</span></button>
          ${this.engine.hasMenu ? '<button class="ma-btn" data-hover data-say="Main menu" data-act="home"><span>Main menu</span></button>' : ''}
        </div>
      </div>`;
    el.querySelector('[data-act="again"]').addEventListener('click', () => this._continue());
    el.querySelector('[data-act="home"]')?.addEventListener('click', () => this.engine.toMenu());
    layer.appendChild(el);
    this.resultsEl = el;
  },

  _showResults() {
    this.phase = 'results';
    const won = this.R.winner === 'you';
    const el = this.resultsEl;
    el.querySelector('.jr-rim').setAttribute('fill', won ? '#d99a00' : '#8f9ba3');
    el.querySelector('.jr-face').setAttribute('fill', won ? '#ffd23f' : '#d5dde2');
    el.querySelector('.jr-place').textContent = won ? '1' : '2';
    el.querySelector('.jr-got').textContent = this.R.got;
    const btn = el.querySelector('[data-act="again"]');
    btn.querySelector('span').textContent = won ? 'Next race' : 'Race again';
    btn.dataset.say = won ? 'Next race' : 'Race again';
    this.tapEl.classList.add('ma-hidden');
    el.classList.remove('ma-hidden');
    const n = this.R.got;
    const got = n === 1 ? 'You got one banana!' : `You got ${words(n)} bananas!`;
    say(`${won ? 'You won the race!' : 'The frog won this time. Great running!'} ${got}`, { force: true });
  },

  _continue() {
    const won = this.R.winner === 'you';
    if (won) {
      this.level++;
      try { localStorage.setItem(LEVEL_KEY, String(this.level)); } catch {}
    }
    this._newRace(won ? 'next' : 'again');
  },

  // ---------- camera ----------
  _camera(W, H) {
    const P = this.P, R = this.R;
    const running = this.phase === 'run' || (this.phase === 'finish' && R.fin < 1.3);
    const bob = P.ground && running ? Math.abs(Math.sin(P.phase)) * 7 : 0;
    let dip = P.squash * 16, roll = 0;
    if (P.stumble > 0) {
      const k = 1 - P.stumble / 0.45;
      dip += Math.sin(k * Math.PI) * 34;
      roll = Math.sin(k * Math.PI * 2) * 0.09;
    }
    const air = clamp(P.y / 208, 0, 1);
    this.cam = {
      W, H,
      f: H * 0.8,
      vx: W / 2,
      // Looking a little down while high in the air keeps the obstacle under you in view.
      hy: H * (0.38 - air * 0.07),
      x: LANE + (running && P.ground ? Math.sin(P.phase * 0.5) * 5 : 0),
      y: EYE + P.y + bob - dip,
      z: P.x - BACK,
      roll,
    };
  },
  _proj(x, y, z) {
    const C = this.cam;
    const d = z - C.z;
    if (d < NEAR) return null;
    const s = C.f / d;
    return { x: C.vx + (x - C.x) * s, y: C.hy + (C.y - y) * s, s, d };
  },
  // A gradient along one screen axis for a plane whose screen coordinate is v + K / depth, hazed with depth.
  _fogGrad(v, K, edge, horiz, base) {
    const c = this.ctx;
    let d0 = K / (edge - v);
    if (!(d0 > NEAR)) d0 = NEAR;
    const a = v + K / d0, b = v + K / DRAW;
    const g = horiz ? c.createLinearGradient(a, 0, b, 0) : c.createLinearGradient(0, a, 0, b);
    if (Math.abs(b - a) < 1) { g.addColorStop(0, fogged(base, DRAW)); return g; }
    for (let k = 0; k <= 8; k++) {
      const d = d0 * (DRAW / d0) ** (k / 8);
      g.addColorStop(clamp((K / d - K / d0) / (K / DRAW - K / d0), 0, 1), fogged(base, d));
    }
    return g;
  },
  // Fill a polygon of world points, clipping each edge against the near plane.
  _poly(pts, fill) {
    const C = this.cam, zn = C.z + NEAR, out = [];
    for (let i = 0; i < pts.length; i++) {
      const a = pts[i], b = pts[(i + 1) % pts.length];
      const ain = a[2] >= zn, bin = b[2] >= zn;
      if (ain) out.push(a);
      if (ain !== bin) {
        const t = (zn - a[2]) / (b[2] - a[2]);
        out.push([a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t, zn]);
      }
    }
    if (out.length < 3) return;
    const c = this.ctx;
    c.fillStyle = fill;
    c.beginPath();
    for (const q of out) { const p = this._proj(q[0], q[1], Math.max(q[2], zn + 0.001)); c.lineTo(p.x, p.y); }
    c.fill();
  },
  _groundQuad(x0, x1, z0, z1, fill) { this._poly([[x0, 0, z0], [x1, 0, z0], [x1, 0, z1], [x0, 0, z1]], fill); },
  // Flat ellipse lying on the ground (puddles, sun spots, pebbles).
  _groundEllipse(cx, cz, rx, rz, fill, n = 20) {
    const pts = [];
    for (let i = 0; i < n; i++) { const a = (i / n) * Math.PI * 2; pts.push([cx + Math.cos(a) * rx, 0, cz + Math.sin(a) * rz]); }
    this._poly(pts, fill);
  },

  // ---------- drawing ----------
  render(ctx, input) {
    if (!this.R) return;
    const { W, H } = input;
    this._layout(W, H);
    this._camera(W, H);
    this.ctx = ctx;
    this.fd = 0;
    const C = this.cam;
    ctx.save();
    if (C.roll) { ctx.translate(W / 2, H / 2); ctx.rotate(C.roll); ctx.scale(1.08, 1.08); ctx.translate(-W / 2, -H / 2); }
    this._drawPlanes();
    this._drawGround();
    this._drawThings();
    ctx.restore();
    this._drawScreenFx();
    this._drawArms();
    ctx.save();
    ctx.scale(this.SC, this.SC);
    this._drawHelp();
    for (const c of this.confetti) {
      ctx.save(); ctx.translate(c.x, c.y); ctx.rotate(c.rot);
      if (c.leaf) this._leaf(-c.s, 0, c.s * 2, 0, '#5cbf4a'); else { ctx.fillStyle = c.col; ctx.fillRect(-c.s / 2, -c.s / 4, c.s, c.s / 2); }
      ctx.restore();
    }
    this._drawHUD();
    ctx.restore();
    this._drawSelfView(ctx, input);
  },

  // Small mirrored camera picture, bottom right, so players can see themselves jump.
  _drawSelfView(ctx, input) {
    const video = this.engine.video;
    if (['off', 'silhouette'].includes(settings.feed) || this.engine.sim || !video || video.readyState < 2 || !input.view?.box) return;
    const { W, H } = input;
    const k = 0.22, w = W * k, h = H * k, x = W - w - 16, y = H - h - 16;
    ctx.save();
    ctx.beginPath();
    ctx.roundRect(x, y, w, h, 16);
    ctx.clip();
    ctx.translate(x, y);
    ctx.scale(k, k);
    input.view.drawFeed(ctx, video);
    ctx.restore();
    ctx.strokeStyle = this.P.ground ? 'rgba(255,255,255,0.85)' : '#ffd23f';
    ctx.lineWidth = 5;
    ctx.beginPath();
    ctx.roundRect(x, y, w, h, 16);
    ctx.stroke();
  },

  // Drawing helpers: colours are hazed by this.fd, the depth of what is being drawn (0 = no haze).
  _col(col) { return this.fd ? fogged(col, this.fd) : col; },
  _circle(x, y, r, col) { const c = this.ctx; c.fillStyle = this._col(col); c.beginPath(); c.arc(x, y, r, 0, Math.PI * 2); c.fill(); },
  _ellipse(x, y, rx, ry, col, rot = 0) { const c = this.ctx; c.fillStyle = this._col(col); c.beginPath(); c.ellipse(x, y, Math.abs(rx), Math.abs(ry), rot, 0, Math.PI * 2); c.fill(); },
  _rrect(x, y, w, h, r, col) { const c = this.ctx; c.fillStyle = this._col(col); c.beginPath(); c.roundRect(x, y, w, h, r); c.fill(); },
  _leaf(x, y, len, ang, col) {
    const c = this.ctx;
    c.save(); c.translate(x, y); c.rotate(ang);
    c.fillStyle = this._col(col); c.beginPath(); c.moveTo(0, 0);
    c.quadraticCurveTo(len * 0.5, -len * 0.28, len, 0); c.quadraticCurveTo(len * 0.5, len * 0.28, 0, 0); c.fill();
    c.restore();
  },
  _star(x, y, r, col) {
    const c = this.ctx;
    c.fillStyle = col; c.beginPath();
    for (let i = 0; i < 10; i++) { const a = (i * Math.PI) / 5 - Math.PI / 2, rr = i % 2 ? r * 0.45 : r; c.lineTo(x + Math.cos(a) * rr, y + Math.sin(a) * rr); }
    c.fill();
  },

  // Sky glow, canopy roof and the two jungle walls, all fading into haze down the path.
  _drawPlanes() {
    const c = this.ctx, C = this.cam, { W, H } = C;
    c.fillStyle = `rgb(${HAZE.join(',')})`;
    c.fillRect(-W, -H, W * 3, H * 3);
    // Canopy roof, with patches of sky showing through.
    c.fillStyle = this._fogGrad(C.hy, -(ROOF - C.y) * C.f, -H * 0.1, false, '#1f4f25');
    c.fillRect(-W, -H, W * 3, C.hy + H);
    const i0 = Math.floor((C.z + NEAR) / SLOT), i1 = Math.floor((C.z + DRAW) / SLOT);
    for (let i = i1; i >= i0; i--) {
      if (hash(i, 61) < 0.45) continue;
      const z = i * SLOT + hash(i, 62) * SLOT, x = (hash(i, 63) - 0.5) * WALL * 1.4, r = 60 + hash(i, 64) * 90;
      const pts = [];
      for (let k = 0; k < 14; k++) { const a = (k / 14) * Math.PI * 2; pts.push([x + Math.cos(a) * r * 1.3, ROOF, z + Math.sin(a) * r]); }
      this._poly(pts, fogged('#e9f6c6', z - C.z));
    }
    // Ground below the horizon.
    c.fillStyle = this._fogGrad(C.hy, C.y * C.f, H * 1.1, false, '#3f8a35');
    c.fillRect(-W, C.hy, W * 3, H * 2);
    // Walls.
    for (const side of [-1, 1]) {
      const K = (side * WALL - C.x) * C.f;
      c.fillStyle = this._fogGrad(C.vx, K, side < 0 ? -W * 0.1 : W * 1.1, true, '#2c6630');
      this._poly([[side * WALL, 0, C.z], [side * WALL, 0, C.z + DRAW], [side * WALL, ROOF, C.z + DRAW], [side * WALL, ROOF, C.z]], c.fillStyle);
    }
    // Light at the end of the path.
    const far = this._proj(0, ROOF * 0.45, C.z + DRAW);
    const g = c.createRadialGradient(far.x, far.y, 0, far.x, far.y, H * 0.45);
    g.addColorStop(0, 'rgba(255,252,215,0.85)');
    g.addColorStop(0.35, 'rgba(240,248,200,0.35)');
    g.addColorStop(1, 'rgba(240,248,200,0)');
    c.fillStyle = g;
    c.fillRect(0, 0, W, H);
  },

  _drawGround() {
    const C = this.cam, R = this.R, zFar = C.z + DRAW;
    const c = this.ctx;
    // Dirt path.
    c.save();
    const pathFill = this._fogGrad(C.hy, C.y * C.f, C.H * 1.1, false, '#c9965a');
    this._groundQuad(-PATH, PATH, C.z, zFar, pathFill);
    c.restore();
    // Stripes, pebbles and sun spots at fixed places on the path, so running forward feels like moving.
    const B = 90;
    for (let k = Math.floor((C.z + NEAR) / B); k * B < zFar; k++) {
      const z = k * B, d = z - C.z;
      if (k % 2 === 0) this._groundQuad(-PATH, PATH, z, z + B / 2, fogged('#bb8a50', d));
      if (hash(k, 70) > 0.35) this._groundEllipse((hash(k, 71) - 0.5) * PATH * 1.6, z + hash(k, 72) * B, 9, 5, fogged('#8c6236', d), 8);
      if (hash(k, 73) > 0.5) this._groundEllipse((hash(k, 74) - 0.5) * PATH * 1.6, z + hash(k, 75) * B, 7, 4, fogged('#efe0c0', d), 8);
      if (hash(k, 76) > 0.7) {
        c.globalAlpha = 0.22;
        this._groundEllipse((hash(k, 77) - 0.5) * PATH * 1.4, z + hash(k, 78) * B, 40 + hash(k, 79) * 50, 30, '#fff7c2', 14);
        c.globalAlpha = 1;
      }
    }
    // Grassy edges of the path.
    for (const side of [-1, 1]) this._groundQuad(side * PATH - 14, side * PATH + 14, C.z, zFar, fogged('#5f9e3e', 600));
    // Start line and finish line.
    this._groundQuad(-PATH, PATH, 0, 14, 'rgba(255,255,255,0.85)');
    if (R.L - C.z < DRAW) {
      const n = 10, cw = (PATH * 2) / n;
      for (let r = 0; r < 2; r++) for (let k = 0; k < n; k++) {
        this._groundQuad(-PATH + k * cw, -PATH + (k + 1) * cw, R.L + r * 22, R.L + (r + 1) * 22, fogged((r + k) % 2 ? '#222222' : '#ffffff', R.L - C.z));
      }
    }
    // Mud puddles lie flat on the path.
    for (const o of R.obs) {
      if (o.type !== 'mud') continue;
      const zc = o.x + o.w / 2, d = zc - C.z;
      if (d > DRAW || zc + o.w < C.z) continue;
      this._groundEllipse(0, zc, PATH + 10, o.w / 2 + 12, fogged('#8a5a2e', d), 28);
      this._groundEllipse(0, zc, PATH - 6, o.w / 2, fogged('#5c3a1c', d), 28);
      this._groundEllipse(-40, zc - o.w * 0.12, PATH * 0.45, o.w * 0.12, 'rgba(255,255,255,0.16)', 16);
      for (let b = 0; b < 4; b++) {
        const ph = (this.time * 0.8 + b * 0.27) % 1;
        if (ph > 0.5) continue;
        const p = this._proj(-110 + b * 75, 0, zc + (b % 2 ? 20 : -25));
        if (!p) continue;
        c.strokeStyle = fogged('#2e1a08', d); c.lineWidth = 3 * p.s;
        c.beginPath(); c.arc(p.x, p.y, (3 + ph * 12) * p.s, Math.PI, 0); c.stroke();
      }
    }
  },

  // Everything standing up, sorted far to near.
  _drawThings() {
    const C = this.cam, R = this.R, list = [];
    const zMin = C.z + NEAR, zMax = C.z + DRAW;
    const i0 = Math.floor(zMin / SLOT) - 1, i1 = Math.floor(zMax / SLOT);
    for (let i = i0; i <= i1; i++) {
      for (const side of [-1, 1]) {
        const s = side > 0 ? 0 : 50;
        list.push({ x: side * (WALL - 30 - hash(i, s + 1) * 70), z: i * SLOT + hash(i, s + 2) * SLOT, fn: this._bush, k: (i + 1000) * 2 + s, side });
        list.push({ x: side * (WALL - 60), y: ROOF, z: i * SLOT + hash(i, s + 3) * SLOT, fn: this._canopy, k: (i + 1000) * 2 + s, side });
        if (hash(i, s + 4) < 0.45) list.push({ x: side * (PATH + 130 + hash(i, s + 5) * 230), z: i * SLOT + hash(i, s + 6) * SLOT, fn: this._tree, k: (i + 1000) * 2 + s, side });
        list.push({ x: side * (PATH + 40 + hash(i, s + 7) * 50), z: i * SLOT + hash(i, s + 8) * SLOT, fn: this._fern, k: (i + 1000) * 2 + s, side });
        if (hash(i, s + 9) < 0.5) list.push({ x: side * (PATH + 8), z: i * SLOT + hash(i, s + 10) * SLOT, fn: this._tuft, k: (i + 1000) * 2 + s, side });
      }
      if (hash(i, 40) < 0.3) list.push({ x: (hash(i, 41) - 0.5) * 2 * (PATH + 160), y: ROOF, z: i * SLOT + hash(i, 42) * SLOT, fn: this._vine, k: i });
    }
    for (const o of R.obs) {
      if (o.type === 'mud') continue;
      const kt = o.hit ? o.kt : 0;
      if (kt > 1.2) continue;
      list.push({ x: o.side * (1 - (1 - Math.min(kt, 0.6) / 0.6) ** 2) * (o.type === 'croc' ? 320 : 480), z: o.x + o.w / 2, fn: this._obstacle, o });
    }
    for (const b of R.bananas) if (!b.got) list.push({ x: LANE, y: b.y, z: b.x, fn: this._banana, b });
    list.push({ x: FROG_X, z: this.F.x, fn: this._frog });
    list.push({ x: 0, z: R.L, fn: this._finishArch });
    list.sort((a, b) => b.z - a.z);
    const c = this.ctx;
    for (const it of list) {
      if (it.z > zMax || it.z < zMin) continue;
      const p = this._proj(it.x, it.y || 0, it.z);
      if (!p) continue;
      if (p.x < -C.W * 3 || p.x > C.W * 4) continue;
      c.save();
      c.translate(p.x, p.y);
      c.scale(p.s, p.s);
      c.globalAlpha = clamp((DRAW - p.d) / 500, 0, 1);
      this.fd = p.d;
      it.fn.call(this, it, p);
      c.restore();
    }
    this.fd = 0;
  },

  // ----- scenery (billboards in world units, origin on the ground, y up is negative) -----
  _bush(it) {
    const k = it.k, r = 90 + hash(k, 1) * 80;
    const cols = ['#24592a', '#2d6b31', '#357a37'];
    this._circle(0, -r * 0.6, r, cols[k % 3]);
    this._circle(-it.side * r * 0.7, -r * 0.4, r * 0.75, cols[(k + 1) % 3]);
    this._circle(-it.side * r * 0.2, -r * 1.3, r * 0.7, cols[(k + 2) % 3]);
    if (hash(k, 2) > 0.65) { this._circle(-it.side * r * 0.6, -r * 0.9, 11, '#ff7aa8'); this._circle(-it.side * r * 0.3, -r * 0.5, 11, '#ffd23f'); }
  },
  _canopy(it) {
    const k = it.k, r = 120 + hash(k, 11) * 90;
    this._circle(0, 0, r, k % 2 ? '#1d4a22' : '#245627');
    this._circle(-it.side * r * 0.8, r * 0.2, r * 0.6, '#2b6430');
    for (let j = 0; j < 4; j++) this._leaf(-it.side * (r * 0.4 + j * 30), r * 0.5, 70, Math.PI / 2 + (j - 1.5) * 0.35, '#2f6e33');
  },
  _tree(it) {
    const k = it.k, w = 44 + hash(k, 20) * 36, h = ROOF + 40;
    this._rrect(-w / 2, -h, w, h, 12, '#6b4a2b');
    this._rrect(-w / 2 + w * 0.15, -h, w * 0.22, h, 6, '#7d5a37');
    const c = this.ctx;
    c.strokeStyle = this._col('#4f341c'); c.lineWidth = 4;
    for (let j = 1; j < 7; j++) { const y = -j * 85 - hash(k, j) * 30; c.beginPath(); c.moveTo(-w / 2 + 5, y); c.lineTo(w / 2 - 6, y + 8); c.stroke(); }
    // Root flare.
    c.fillStyle = this._col('#5e3f22');
    c.beginPath(); c.moveTo(-w / 2 - 34, 0); c.quadraticCurveTo(-w / 2, -10, -w / 2, -70); c.lineTo(w / 2, -70); c.quadraticCurveTo(w / 2, -10, w / 2 + 34, 0); c.fill();
    for (let j = 0; j < 2; j++) {
      const y = -ROOF * (0.45 + 0.25 * j) - hash(k, 30 + j) * 60;
      this._leaf(0, y, 110, -0.5 - hash(k, 32 + j) * 0.5, '#3f8a43');
      this._leaf(0, y + 14, 100, Math.PI + 0.5 + hash(k, 34 + j) * 0.4, '#357a3a');
    }
  },
  _fern(it) {
    const k = it.k, h = 70 + hash(k, 40) * 60;
    const sway = Math.sin(this.time * 1.5 + k) * 0.05;
    for (let j = -3; j <= 3; j++) this._leaf(0, 0, h, -Math.PI / 2 + j * 0.34 + sway, (j + k) % 2 ? '#2f7a33' : '#3d9040');
    if (hash(k, 41) > 0.7) { this._circle(-15, -h * 0.55, 9, '#ff8fb8'); this._circle(14, -h * 0.7, 9, '#ffe066'); this._circle(0, -h * 0.85, 8, '#c58bff'); }
  },
  _tuft(it) {
    const c = this.ctx;
    c.fillStyle = this._col('#4f9a3c');
    for (let j = 0; j < 5; j++) {
      const x = -24 + j * 12;
      c.beginPath(); c.moveTo(x - 5, 0); c.lineTo(x + Math.sin(this.time * 2 + j) * 3, -22 - (j % 2) * 10); c.lineTo(x + 5, 0); c.fill();
    }
  },
  _vine(it) {
    const k = it.k, len = 160 + hash(k, 50) * 120;
    const sw = Math.sin(this.time * 0.9 + k) * 18;
    const c = this.ctx;
    c.strokeStyle = this._col('#3d7a2f'); c.lineWidth = 7;
    c.beginPath(); c.moveTo(0, 0); c.quadraticCurveTo(sw * 1.5, len / 2, sw, len); c.stroke();
    for (let j = 1; j < 6; j++) this._leaf(sw * (j / 6), (len * j) / 6, 34, j % 2 ? 0.6 : Math.PI - 0.6, '#4f9a3c');
  },

  // ----- race things -----
  _obstacle(it) {
    const o = it.o, c = this.ctx, kt = o.hit ? o.kt : 0;
    c.globalAlpha *= clamp(1 - (kt - 0.5) / 0.6, 0, 1);
    if (this.helpO === o) {
      // While the helper waits, the obstacle glows so it's clear what to jump.
      c.save(); c.globalAlpha *= 0.3 + 0.2 * Math.sin(this.time * 8);
      this._ellipse(0, -o.h * 0.5, o.type === 'croc' ? 280 : 200, o.h * 0.8 + 14, '#fff27a');
      c.restore();
    }
    // Shadow.
    this._ellipse(0, 0, o.type === 'croc' ? 240 : 200, 12, 'rgba(40,25,10,0.25)');
    if (o.type === 'hurdle') {
      // Bamboo hurdle; topples over sideways when bumped.
      if (kt) { c.translate(-o.side * 120, 0); c.rotate(o.side * Math.min(kt / 0.35, 1) * 1.45); c.translate(o.side * 120, 0); }
      for (const x of [-125, 115]) {
        this._rrect(x, -o.h, 12, o.h, 4, '#b5c93a');
        c.strokeStyle = this._col('#7d8f22'); c.lineWidth = 2.5;
        for (const y of [-22, -46]) { c.beginPath(); c.moveTo(x, y); c.lineTo(x + 12, y); c.stroke(); }
        this._rrect(x - 8, -4, 28, 8, 4, '#7d8f22');
      }
      this._rrect(-140, -o.h - 6, 280, 18, 9, '#e9d35b');
      c.fillStyle = this._col('#e24a3b');
      for (let x = -130; x < 130; x += 32) c.fillRect(x, -o.h - 6, 14, 18);
      this._rrect(-132, -o.h - 4, 264, 4, 2, 'rgba(255,255,255,0.35)');
    } else if (o.type === 'log') {
      // A fat log lying across the path; rolls off to the side when bumped.
      const r = o.h / 2;
      c.save();
      const g = c.createLinearGradient(0, -o.h, 0, 0);
      g.addColorStop(0, this._col('#a46a35')); g.addColorStop(0.45, this._col('#8d5a2b')); g.addColorStop(1, this._col('#5c3818'));
      c.fillStyle = g; c.beginPath(); c.roundRect(-250, -o.h, 500, o.h, r); c.fill();
      c.restore();
      c.strokeStyle = this._col('#6e4420'); c.lineWidth = 3;
      const roll = kt * 120;
      for (let j = 0; j < 9; j++) {
        const x = -230 + ((j * 57 + roll) % 470);
        c.beginPath(); c.moveTo(x, -o.h + 8); c.quadraticCurveTo(x + 10, -r, x + 2, -6); c.stroke();
      }
      // Cut end on the near side, with rings.
      const ex = o.side < 0 ? -250 : 250;
      this._ellipse(ex, -r, 12, r, '#e2b77a');
      c.strokeStyle = this._col('#b98550'); c.lineWidth = 2;
      c.beginPath(); c.ellipse(ex, -r, 7, r * 0.6, 0, 0, Math.PI * 2); c.stroke();
      if (!kt) { this._ellipse(-60, -o.h + 2, 46, 8, '#5aa043'); this._ellipse(90, -o.h + 1, 30, 6, '#5aa043'); }
    } else if (o.type === 'rock') {
      // A mossy boulder across the path; wobbles and slides away when bumped.
      const wob = kt ? Math.sin(kt * 30) * Math.max(0, 0.3 - kt) * 0.4 : 0;
      c.rotate(wob);
      const h = o.h;
      c.fillStyle = this._col('#868e91'); c.beginPath();
      c.moveTo(-185, 0); c.quadraticCurveTo(-200, -h * 0.75, -120, -h * 0.95);
      c.quadraticCurveTo(-60, -h * 1.25, 10, -h); c.quadraticCurveTo(80, -h * 1.15, 140, -h * 0.85);
      c.quadraticCurveTo(200, -h * 0.5, 185, 0); c.closePath(); c.fill();
      this._ellipse(-100, -h * 0.7, 34, 12, '#aab3b6', -0.3);
      this._ellipse(70, -h * 0.75, 26, 9, '#aab3b6', 0.2);
      this._ellipse(20, -h * 0.3, 30, 9, '#737a7d', 0.1);
      this._ellipse(-60, -h * 1.02, 50, 9, '#5aa043');
      this._ellipse(90, -h * 0.9, 34, 7, '#5aa043');
    } else if (o.type === 'croc') {
      this._croc(o, kt);
    }
  },
  _croc(o, kt) {
    // A sleepy crocodile lying across the path, head on one side. Bump it and it wakes up and scuttles off.
    const c = this.ctx, h = o.h, f = o.side;
    const awake = kt > 0;
    c.scale(f * 0.75, 1); // head faces the side it will run off to; squeezed to stay on the path
    c.fillStyle = this._col('#4f7a30');
    c.beginPath(); c.moveTo(-120, -h + 6); c.quadraticCurveTo(-230, -10, -260, -2); c.lineTo(-120, 0); c.fill(); // tail
    this._rrect(-140, -h, 250, h, 18, '#5d8a3a');
    c.fillStyle = this._col('#4f7a30');
    for (let x = -130; x < 90; x += 22) { c.beginPath(); c.moveTo(x, -h + 2); c.lineTo(x + 10, -h - 12); c.lineTo(x + 20, -h + 2); c.fill(); }
    const step = awake ? Math.sin(kt * 30) * 6 : 0;
    for (const x of [-100, 60]) this._ellipse(x + step, -2, 20, 7, '#4f7a30');
    // Head and snout.
    this._rrect(90, -h + 4, 70, h - 4, 14, '#5d8a3a');
    const jaw = awake ? Math.min(1, kt * 4) * 0.35 : 0;
    this._rrect(150, -14, 100, 14, 7, '#5d8a3a');
    c.save(); c.translate(150, -h + 12); c.rotate(-jaw);
    this._rrect(0, -4, 104, 18, 9, '#6a9a43');
    c.fillStyle = this._col('#ffffff');
    for (let x = 10; x < 96; x += 12) { c.beginPath(); c.moveTo(x, 14); c.lineTo(x + 5, 21); c.lineTo(x + 10, 14); c.fill(); }
    this._circle(94, 0, 3.5, '#2d4a1b');
    c.restore();
    this._circle(130, -h + 2, 15, '#5d8a3a');
    if (awake) { this._circle(130, -h + 1, 9, '#ffffff'); this._circle(133, -h + 1, 4.5, '#222222'); }
    else {
      c.strokeStyle = this._col('#2d4a1b'); c.lineWidth = 3.5;
      c.beginPath(); c.arc(130, -h, 8, 0.2, Math.PI - 0.2); c.stroke();
      c.save(); c.scale(f / 0.75, 1);
      c.fillStyle = 'rgba(255,255,255,.9)'; c.font = 'bold 30px ui-rounded, "SF Pro Rounded", system-ui, sans-serif';
      for (let z = 0; z < 3; z++) {
        const ph = (this.time * 0.5 + z / 3) % 1;
        c.globalAlpha = (1 - ph) * c.globalAlpha; c.fillText('z', f * (120 + ph * 50) * 0.75 - 8, -h - 20 - ph * 70);
      }
      c.restore();
    }
  },
  _banana(it) {
    const c = this.ctx;
    const pulse = 0.25 + 0.1 * Math.sin(this.time * 5 + it.z * 0.01);
    c.save(); c.globalAlpha *= pulse;
    this._circle(0, 0, 22, '#fff59a');
    c.restore();
    this._drawBanana(0, 0, 1.1, it.z);
  },
  _drawBanana(x, y, s = 1, seed = x) {
    const c = this.ctx;
    c.save(); c.translate(x, y + Math.sin(this.time * 4 + seed * 0.05) * 3); c.scale(s, s); c.rotate(-0.3 + Math.sin(this.time * 2 + seed) * 0.2);
    c.lineCap = 'round';
    for (const [col, w] of [['#b07f00', 12], ['#ffd84d', 8]]) {
      c.strokeStyle = this._col(col); c.lineWidth = w;
      c.beginPath(); c.moveTo(-14, -8); c.quadraticCurveTo(-10, 14, 16, 8); c.stroke();
    }
    c.strokeStyle = 'rgba(255,255,255,.5)'; c.lineWidth = 2.5;
    c.beginPath(); c.moveTo(-11, -4); c.quadraticCurveTo(-8, 8, 6, 7); c.stroke();
    this._circle(-14, -9, 2.8, '#6b4a12'); this._circle(16.5, 8, 2.3, '#6b4a12');
    c.restore();
  },
  // The frog, seen from behind as it hops down its lane.
  _frog() {
    const c = this.ctx;
    const hop = Math.abs(Math.sin(this.F.hop * Math.PI));
    this._ellipse(0, 0, 55 * (1 - hop * 0.4), 12, 'rgba(20,50,20,0.25)');
    c.translate(0, -hop * 55);
    const g = '#43a047', gD = '#2e7d32';
    if (hop > 0.25) {
      for (const s of [-1, 1]) { this._ellipse(s * 30, 4, 15, 30, gD, s * 0.3); this._ellipse(s * 38, 34, 20, 8, gD); }
    } else {
      for (const s of [-1, 1]) { this._ellipse(s * 40, -18, 28, 20, gD); this._ellipse(s * 56, -3, 22, 7, gD); }
    }
    this._ellipse(0, -42, 50, 40, g);
    this._ellipse(-16, -52, 9, 7, gD); this._ellipse(18, -36, 7, 5, gD); this._ellipse(4, -64, 6, 4, gD);
    // Little arms on the ground in front, peeking out.
    for (const s of [-1, 1]) this._ellipse(s * 44, -10, 10, 14, g);
    // Eye bumps on top, looking back over its shoulder at you.
    for (const s of [-1, 1]) {
      this._circle(s * 24, -80, 17, g);
      this._circle(s * 24, -83, 11, '#ffffff');
      this._circle(s * 22, -84, 5.5, '#222222');
    }
  },
  _finishArch() {
    const c = this.ctx, X = PATH + 50, top = 420, bh = 80;
    for (const s of [-1, 1]) {
      this._rrect(s * X - 9, -top, 18, top, 6, '#a3c94a');
      c.strokeStyle = this._col('#7d8f22'); c.lineWidth = 3;
      for (let y = -top + 40; y < 0; y += 46) { c.beginPath(); c.moveTo(s * X - 9, y); c.lineTo(s * X + 9, y); c.stroke(); }
      this._circle(s * X, -top - 10, 16, '#ffd23f');
    }
    const n = 14, cw = (X * 2) / n;
    for (let r = 0; r < 3; r++) for (let k = 0; k < n; k++) {
      const wave = Math.sin(this.time * 5 - k * 0.6) * 5;
      c.fillStyle = this._col((r + k) % 2 ? '#222222' : '#ffffff');
      c.fillRect(-X + k * cw, -top + 6 + (r * bh) / 3 + wave, cw + 0.8, bh / 3 + 0.8);
    }
    // Balloons.
    const cols = ['#ff6b8b', '#ffd23f', '#4fc3f7', '#7cdb5a'];
    for (let j = 0; j < 4; j++) {
      const s = j < 2 ? -1 : 1, bx = s * (X + 30 + (j % 2) * 36), by = -top - 40 - (j % 2) * 30 + Math.sin(this.time * 2 + j) * 6;
      c.strokeStyle = this._col('#ffffff'); c.lineWidth = 2;
      c.beginPath(); c.moveTo(s * X, -top + 10); c.lineTo(bx, by + 30); c.stroke();
      this._ellipse(bx, by, 24, 30, cols[j]);
      this._ellipse(bx - 8, by - 10, 6, 9, 'rgba(255,255,255,0.45)');
    }
  },

  // Screen-space dust, mud on the lens, sparkles, and bananas flying to the counter.
  _drawScreenFx() {
    const c = this.ctx, { W, H } = this;
    for (const s of this.splats) {
      c.globalAlpha = clamp(1 - (s.t - 0.6) / (s.life - 0.6), 0, 1) * 0.85;
      this._circle(s.x, s.y + s.t * H * 0.03, s.r, '#5c3a1c');
      for (let k = 0; k < 5; k++) { const a = s.seed + k * 1.3; this._circle(s.x + Math.cos(a) * s.r * 1.2, s.y + Math.sin(a) * s.r * 1.1 + s.t * H * 0.03, s.r * 0.35, '#6d4424'); }
      this._circle(s.x - s.r * 0.3, s.y - s.r * 0.35, s.r * 0.25, 'rgba(255,255,255,0.25)');
    }
    for (const p of this.parts) {
      c.globalAlpha = Math.max(0, 1 - p.t / p.life);
      if (p.star) this._star(p.x, p.y, p.r * 1.6, p.col); else this._circle(p.x, p.y, p.r, p.col);
    }
    c.globalAlpha = 1;
    const tx = 36 * this.SC, ty = 34 * this.SC;
    for (const f of this.flyers) {
      const k = clamp(f.t / 0.55, 0, 1), e = k * k;
      const x = f.x + (tx - f.x) * e, y = f.y + (ty - f.y) * e - Math.sin(k * Math.PI) * H * 0.12;
      this._drawBanana(x, y, this.SC * (2.4 - 1.2 * k), 0);
    }
  },

  // Your own monkey arms at the bottom of the view: pumping while running, flung up and out in a jump.
  _drawArms() {
    const c = this.ctx, { W, H } = this, P = this.P, A = this.arm, u = H / 100;
    const running = this.phase === 'run' || (this.phase === 'finish' && this.R.fin < 1.3);
    let lx, ly, rx, ry;
    if (P.stumble > 0) {
      lx = -38 + Math.sin(this.time * 31) * 6; ly = 78 + Math.cos(this.time * 27) * 6;
      rx = 38 + Math.cos(this.time * 29) * 6; ry = 78 + Math.sin(this.time * 33) * 6;
    } else if (!P.ground) {
      lx = -46; ly = 70; rx = 46; ry = 70;
    } else if (running) {
      const sw = Math.sin(P.phase);
      lx = -30; ly = 92 - sw * 8; rx = 30; ry = 92 + sw * 8;
    } else {
      lx = -30; ly = 104; rx = 30; ry = 104;
    }
    const k = this.phase === 'ready' || !this.lastArm ? 1 : clamp((this.time - this.lastArm) * 14, 0, 1);
    this.lastArm = this.time;
    A.lx += (lx - A.lx) * k; A.ly += (ly - A.ly) * k; A.rx += (rx - A.rx) * k; A.ry += (ry - A.ry) * k;
    const fur = '#7a4a24', skin = '#f0c99a';
    c.lineCap = 'round';
    for (const [hx, hy, s] of [[A.lx, A.ly, -1], [A.rx, A.ry, 1]]) {
      const x = W / 2 + hx * u, y = hy * u, sx = W / 2 + s * 26 * u, sy = 118 * u;
      c.strokeStyle = '#5b3519'; c.lineWidth = 11 * u;
      c.beginPath(); c.moveTo(sx, sy); c.quadraticCurveTo(sx + s * 6 * u, (sy + y) / 2 + 6 * u, x, y); c.stroke();
      c.strokeStyle = fur; c.lineWidth = 8.5 * u;
      c.beginPath(); c.moveTo(sx, sy); c.quadraticCurveTo(sx + s * 6 * u, (sy + y) / 2 + 6 * u, x, y); c.stroke();
      this._ellipse(x, y - 2 * u, 5.5 * u, 5 * u, skin);
      for (let f = 0; f < 3; f++) this._ellipse(x - s * (3 - f * 2.4) * u, y - 7 * u, 1.6 * u, 2.6 * u, skin);
      this._ellipse(x + s * 5 * u, y - 1 * u, 1.8 * u, 2.6 * u, skin, s * 0.6);
    }
  },

  // While the helper holds the race: a bouncing "JUMP!" with arrows pointing up.
  _drawHelp() {
    if (!this.helpOn) return;
    const c = this.ctx;
    const x = this.VW / 2, y = this.VH * 0.26 - Math.abs(Math.sin(this.time * 5)) * 18;
    c.save();
    c.fillStyle = '#ffe066'; c.strokeStyle = '#2e6b1f'; c.lineWidth = 6; c.lineJoin = 'round';
    for (const dx of [-125, 125]) {
      c.beginPath();
      c.moveTo(x + dx, y - 34); c.lineTo(x + dx + 22, y - 8); c.lineTo(x + dx + 9, y - 8); c.lineTo(x + dx + 9, y + 20);
      c.lineTo(x + dx - 9, y + 20); c.lineTo(x + dx - 9, y - 8); c.lineTo(x + dx - 22, y - 8); c.closePath();
      c.stroke(); c.fill();
    }
    c.font = '800 52px ui-rounded, "SF Pro Rounded", system-ui, sans-serif';
    c.textAlign = 'center'; c.textBaseline = 'middle';
    c.lineWidth = 10; c.strokeText('JUMP!', x, y - 4);
    c.fillText('JUMP!', x, y - 4);
    c.restore();
  },

  _drawHUD() {
    const c = this.ctx, { VW, R, P, F } = this;
    this._drawBanana(36, 34, 1.15);
    c.font = '800 34px ui-rounded, "SF Pro Rounded", system-ui, sans-serif';
    c.textAlign = 'left'; c.textBaseline = 'middle';
    c.lineWidth = 6; c.strokeStyle = '#3b2a1a'; c.strokeText(R.got, 62, 36);
    c.fillStyle = '#fff'; c.fillText(R.got, 62, 36);
    // Race progress: monkey and frog heading for the flag. Leaves room for the prompt below it.
    const bw = Math.min(VW * 0.4, 420), bx = (VW - bw) / 2, by = 18;
    this._rrect(bx - 4, by - 4, bw + 8, 22, 11, 'rgba(0,0,0,.25)');
    this._rrect(bx, by, bw, 14, 7, 'rgba(255,255,255,.5)');
    const pp = clamp(P.x / R.L, 0, 1), fp = clamp(F.x / R.L, 0, 1);
    this._rrect(bx, by, Math.max(14, bw * pp), 14, 7, '#ffd23f');
    c.fillStyle = '#fff'; c.fillRect(bx + bw + 8, by - 12, 3, 32);
    for (let r = 0; r < 3; r++) for (let k = 0; k < 4; k++) { c.fillStyle = (r + k) % 2 ? '#222' : '#fff'; c.fillRect(bx + bw + 11 + k * 5, by - 12 + r * 5, 5, 5); }
    const fx = bx + bw * fp, mx = bx + bw * pp;
    this._circle(fx, by + 7, 10, '#43a047'); this._circle(fx - 4, by + 1, 4, '#fff'); this._circle(fx + 4, by + 1, 4, '#fff');
    this._circle(fx - 4, by + 1, 2, '#222'); this._circle(fx + 4, by + 1, 2, '#222');
    this._circle(mx, by + 7, 12, '#7a4a24'); this._ellipse(mx + 2, by + 10, 7, 6, '#f0c99a');
    this._circle(mx - 1, by + 4, 1.8, '#2a1608'); this._circle(mx + 5, by + 4, 1.8, '#2a1608');
    if (this.phase === 'run' && this.time - this.goT < 0.8) {
      const k = this.time - this.goT;
      c.save(); c.globalAlpha = Math.max(0, 1 - k / 0.8);
      c.translate(VW / 2, this.VH * 0.32); c.scale(1 + k * 0.5, 1 + k * 0.5);
      c.font = '800 150px ui-rounded, "SF Pro Rounded", system-ui, sans-serif';
      c.textAlign = 'center';
      c.lineWidth = 16; c.strokeStyle = '#2e6b1f'; c.strokeText('GO!', 0, 0);
      c.fillStyle = '#ffe066'; c.fillText('GO!', 0, 0);
      c.restore();
    }
  },
};
