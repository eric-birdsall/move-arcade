// Jungle Run: a hurdles-style race through the jungle against a frog. The monkey runs by itself;
// jump with your whole body (signals 'jump' event) to jump the logs, bamboo hurdles, rocks, mud and
// a sleepy crocodile. Space / up arrow / a tap also jump. No-fail: bumping an obstacle knocks it over
// and slows you down; the frog only wins after several trips near the end.
// Little-kids mode: slower, and the game pauses before every obstacle until you jump.
// Normal mode: only the first three obstacles of race 1 wait for you. Each won race is a bit faster.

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
const hash = (i, s = 0) => { const x = Math.sin(i * 127.1 + s * 311.7) * 43758.5453; return x - Math.floor(x); };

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
    const R = { lv, speed, obs: [], bananas: [], L: 0, got: 0, trips: 0, streak: 0, winner: null, helped: 0, said: {}, fin: 0, frogRel: -60 };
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
      R.obs.push({ type, x, w: T.w, h: T.h, hit: false, passed: false, kt: 0 });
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
    this.F = { x: -60, hop: 0 };
    this.parts = [];
    this.confetti = [];
    this.timeScale = 1;
    this.helpOn = false;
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
      this.camX = P.x - this.PX;
      return;
    }
    if (this.phase === 'results') { this._updateParts(dt, dt); return; }

    // Helper: slow time, then stop, before an obstacle until the player jumps.
    let target = 1;
    this.helpOn = false;
    const helping = this.kid || (R.lv === 1 && R.helped < 3);
    if (this.phase === 'run' && helping) {
      const o = R.obs.find((q) => !q.passed && !q.hit);
      if (o && o.type !== 'mud') {
        const d = o.x - (P.x + 16);
        if (P.ground && P.stumble <= 0 && d > 0 && d < R.speed * 0.3) {
          target = d < R.speed * 0.2 ? 0 : 0.05;
          this.helpOn = true;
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
      P.vy = JV; P.ground = false; P.buf = 0; sfx.jump(); this._dust(P.x, 6);
    }
    if (!P.ground) {
      P.vy -= G * sdt; P.y += P.vy * sdt;
      if (P.y <= 0) { P.y = 0; P.vy = 0; P.ground = true; P.squash = 1; sfx.land(); this._dust(P.x, 4); }
    }
    P.squash = Math.max(0, P.squash - sdt * 5);
    if (this.phase === 'finish' && R.winner === 'you' && P.ground && R.fin > 1.3 && R.fin < 3) { P.vy = 620; P.ground = false; }

    const GY = this.GY;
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
          for (let i = 0; i < 16; i++) this.parts.push({ x: P.x + rnd(-10, 30), y: GY - 4, vx: rnd(-60, 200), vy: rnd(-320, -120), life: rnd(0.4, 0.7), t: 0, r: rnd(3, 6), col: '#6d4424', g: 900 });
          this._say('Splish splash! Muddy feet!', 3);
        }
      } else if (P.y < o.h - 10) {
        o.hit = true; R.streak = 0; R.trips++; P.pace = 0.2; P.stumble = 0.45; sfx.bonk(); this._dust(P.x + 10, 10);
        this._say(pick(OOPS), 3);
      }
    }
    for (const b of R.bananas) {
      if (b.got) continue;
      if (Math.abs(b.x - P.x) < 36 && Math.abs(b.y - (P.y + 38)) < 50) {
        b.got = true; R.got++; sfx.banana(); this._sparkle(b.x, GY - b.y);
      }
    }

    // Frog: steady hops, a bit slower than a clean run, kept near the monkey so the race stays close.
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
    this.camX = P.x - this.PX;
    this._updateParts(sdt, dt);
  },

  _layout(W, H) {
    // Virtual units: at least 760 wide and 540 tall, scaled to the screen.
    this.SC = Math.min(H / 540, W / 760);
    this.VW = W / this.SC;
    this.VH = H / this.SC;
    this.GY = this.VH - 95;
    this.PX = Math.round(this.VW * 0.3);
  },

  _dust(x, n, col = '#d8b27a') {
    for (let i = 0; i < n; i++) this.parts.push({ x: x + rnd(-10, 10), y: this.GY - rnd(0, 6), vx: rnd(-120, 40), vy: rnd(-140, -30), life: rnd(0.3, 0.6), t: 0, r: rnd(3, 7), col, g: 300 });
  },
  _sparkle(x, y) {
    for (let i = 0; i < 8; i++) {
      const a = (i / 8) * Math.PI * 2;
      this.parts.push({ x, y, vx: Math.cos(a) * 160, vy: Math.sin(a) * 160, life: 0.4, t: 0, r: 4, col: '#fff3a0', g: 0, star: true });
    }
  },
  _burstConfetti() {
    const cols = ['#ff6b8b', '#ffd23f', '#7cdb5a', '#4fc3f7', '#ff9f43', '#c58bff'];
    for (let i = 0; i < 90; i++) this.confetti.push({ x: rnd(0, this.VW), y: rnd(-this.VH * 0.6, -10), vy: rnd(90, 190), vx: rnd(-30, 30), rot: rnd(0, 6), vr: rnd(-4, 4), col: pick(cols), s: rnd(6, 12), leaf: Math.random() < 0.4 });
  },
  _updateParts(sdt, dt) {
    for (const p of this.parts) { p.t += sdt; p.x += p.vx * sdt; p.y += p.vy * sdt; p.vy += p.g * sdt; }
    this.parts = this.parts.filter((p) => p.t < p.life);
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

  // ---------- drawing ----------
  render(ctx, input) {
    if (!this.R) return;
    this._layout(input.W, input.H);
    this.ctx = ctx;
    ctx.save();
    ctx.scale(this.SC, this.SC);
    this._drawBackground();
    this._drawGround();
    this._drawStartFinish();
    this._drawFrog(this.F.x - this.camX, this.GY - 36);
    for (const o of this.R.obs) this._drawObstacle(o);
    for (const b of this.R.bananas) {
      if (b.got) continue;
      const sx = b.x - this.camX;
      if (sx > -30 && sx < this.VW + 30) this._drawBanana(sx, this.GY - b.y);
    }
    this._drawMonkey(this.PX, this.GY - this.P.y + 4);
    for (const p of this.parts) {
      ctx.globalAlpha = Math.max(0, 1 - p.t / p.life);
      if (p.star) this._star(p.x - this.camX, p.y, p.r * 1.6, p.col); else this._circle(p.x - this.camX, p.y, p.r, p.col);
    }
    ctx.globalAlpha = 1;
    this._drawFinishFront();
    this._drawForeground();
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

  _layer(par, seg, fn) {
    const off = this.camX * par;
    const i0 = Math.floor(off / seg) - 2, i1 = Math.floor((off + this.VW) / seg) + 2;
    for (let i = i0; i <= i1; i++) fn(i * seg - off, i);
  },
  _circle(x, y, r, col) { const c = this.ctx; c.fillStyle = col; c.beginPath(); c.arc(x, y, r, 0, Math.PI * 2); c.fill(); },
  _ellipse(x, y, rx, ry, col, rot = 0) { const c = this.ctx; c.fillStyle = col; c.beginPath(); c.ellipse(x, y, rx, ry, rot, 0, Math.PI * 2); c.fill(); },
  _rrect(x, y, w, h, r, col) { const c = this.ctx; c.fillStyle = col; c.beginPath(); c.roundRect(x, y, w, h, r); c.fill(); },
  _leaf(x, y, len, ang, col) {
    const c = this.ctx;
    c.save(); c.translate(x, y); c.rotate(ang);
    c.fillStyle = col; c.beginPath(); c.moveTo(0, 0);
    c.quadraticCurveTo(len * 0.5, -len * 0.28, len, 0); c.quadraticCurveTo(len * 0.5, len * 0.28, 0, 0); c.fill();
    c.restore();
  },
  _star(x, y, r, col) {
    const c = this.ctx;
    c.fillStyle = col; c.beginPath();
    for (let i = 0; i < 10; i++) { const a = (i * Math.PI) / 5 - Math.PI / 2, rr = i % 2 ? r * 0.45 : r; c.lineTo(x + Math.cos(a) * rr, y + Math.sin(a) * rr); }
    c.fill();
  },

  _drawBackground() {
    const c = this.ctx, { VW, GY, time } = this;
    const sky = c.createLinearGradient(0, 0, 0, GY);
    sky.addColorStop(0, '#9fdcc8'); sky.addColorStop(0.6, '#d6f0b2'); sky.addColorStop(1, '#eef6c4');
    c.fillStyle = sky; c.fillRect(0, 0, VW, GY);
    c.save(); c.globalAlpha = 0.13; c.fillStyle = '#fffbe0';
    this._layer(0.05, 380, (x, i) => {
      if (hash(i, 9) < 0.5) return;
      c.beginPath(); c.moveTo(x, 0); c.lineTo(x + 70, 0); c.lineTo(x + 220, GY); c.lineTo(x + 120, GY); c.fill();
    });
    c.restore();
    this._layer(0.12, 70, (x, i) => this._circle(x, GY - 150 - hash(i) * 80, 55 + hash(i, 1) * 40, '#7fb87a'));
    c.fillStyle = '#7fb87a'; c.fillRect(0, GY - 150, VW, 150);
    this._layer(0.22, 90, (x, i) => this._circle(x, GY - 95 - hash(i, 2) * 60, 50 + hash(i, 3) * 35, '#5d9d5e'));
    c.fillStyle = '#5d9d5e'; c.fillRect(0, GY - 95, VW, 95);
    this._layer(0.45, 240, (x, i) => {
      if (hash(i, 4) < 0.3) return;
      const tw = 26 + hash(i, 5) * 26, tx = x + hash(i, 6) * 120;
      this._rrect(tx, -20, tw, GY - 30, 8, '#6b4a2b');
      c.fillStyle = 'rgba(255,255,255,.08)'; c.fillRect(tx + 5, -20, tw * 0.25, GY - 30);
      c.strokeStyle = 'rgba(40,25,10,.3)'; c.lineWidth = 2;
      for (let k = 1; k < 6; k++) { const y = ((GY - 40) * k) / 6 + hash(i, k) * 30; c.beginPath(); c.moveTo(tx + 4, y); c.lineTo(tx + tw - 6, y + 6); c.stroke(); }
      for (let k = 0; k < 2; k++) {
        const ly = GY * (0.25 + 0.3 * k) + hash(i, 10 + k) * 60;
        this._leaf(tx + tw / 2, ly, 60, -0.5 - hash(i, 12 + k) * 0.5, '#3f8a43');
        this._leaf(tx + tw / 2, ly + 10, 54, Math.PI + 0.5 + hash(i, 14 + k) * 0.4, '#357a3a');
      }
    });
    this._layer(0.6, 110, (x, i) => {
      const len = 60 + hash(i, 20) * (GY * 0.45);
      if (hash(i, 21) <= 0.45) return;
      c.strokeStyle = '#3d7a2f'; c.lineWidth = 4; c.beginPath(); c.moveTo(x, 0);
      c.quadraticCurveTo(x + 30 * Math.sin(time * 0.8 + i), len / 2, x + 8 * Math.sin(time + i), len); c.stroke();
      for (let k = 1; k < 5; k++) this._leaf(x + 6 * Math.sin(time * 0.8 + i) * (k / 5), (len * k) / 5, 18, k % 2 ? 0.6 : Math.PI - 0.6, '#4f9a3c');
    });
    this._layer(0.6, 80, (x, i) => {
      this._circle(x, -10, 40 + hash(i, 22) * 34, '#2f6d34');
      this._circle(x + 30, 10 + hash(i, 23) * 14, 26 + hash(i, 24) * 16, '#3c8040');
    });
    this._layer(0.75, 120, (x, i) => {
      const r = 34 + hash(i, 30) * 26;
      this._circle(x, GY - 46, r, hash(i, 31) > 0.5 ? '#2e7d32' : '#388e3c');
      this._circle(x + r * 0.7, GY - 46, r * 0.7, '#43a047');
      if (hash(i, 32) > 0.6) { this._circle(x - 8, GY - 46 - r * 0.6, 5, '#ff7aa8'); this._circle(x + 14, GY - 46 - r * 0.4, 5, '#ffd23f'); }
    });
  },

  _drawGround() {
    const c = this.ctx, { VW, VH, GY } = this;
    c.fillStyle = '#c9965a'; c.fillRect(0, GY - 52, VW, 40);
    c.fillStyle = '#d6a76a'; c.fillRect(0, GY - 14, VW, 24);
    c.fillStyle = '#8a5a2e'; c.fillRect(0, GY + 10, VW, VH - GY);
    c.fillStyle = '#4c9a3f';
    this._layer(1, 14, (x, i) => { c.beginPath(); c.moveTo(x, GY - 50); c.lineTo(x + 5, GY - 60 - hash(i, 40) * 8); c.lineTo(x + 10, GY - 50); c.fill(); });
    c.fillRect(0, GY - 54, VW, 5);
    this._layer(1, 46, (x) => this._ellipse(x, GY - 13, 9, 3.5, 'rgba(255,245,220,.55)'));
    this._layer(1, 70, (x, i) => {
      this._ellipse(x + hash(i, 41) * 40, GY + 30 + hash(i, 42) * (VH - GY - 40), 8 + hash(i, 43) * 6, 4, '#7a4e26');
      if (hash(i, 44) > 0.7) { c.strokeStyle = '#6e4420'; c.lineWidth = 3; c.beginPath(); c.moveTo(x, GY + 12); c.quadraticCurveTo(x + 10, GY + 40, x + 30, GY + 55); c.stroke(); }
    });
    c.fillStyle = '#5b9b45'; c.fillRect(0, GY + 8, VW, 4);
  },
  _drawForeground() {
    this._layer(1.35, 300, (x, i) => {
      if (hash(i, 50) < 0.5) return;
      const h = 50 + hash(i, 51) * 30, cx = x + hash(i, 52) * 100;
      for (let k = -3; k <= 3; k++) this._leaf(cx, this.VH + 6, h, -Math.PI / 2 + k * 0.32, k % 2 ? '#1f5a2a' : '#2a6b33');
    });
  },

  _drawStartFinish() {
    const c = this.ctx, { GY, VW } = this;
    const s = -this.camX;
    if (s > -60 && s < VW + 60) {
      c.fillStyle = 'rgba(255,255,255,.8)';
      c.beginPath(); c.moveTo(s - 4, GY - 52); c.lineTo(s + 6, GY - 52); c.lineTo(s + 16, GY + 10); c.lineTo(s + 6, GY + 10); c.fill();
    }
    const f = this.R.L - this.camX;
    if (f < -120 || f > VW + 160) return;
    const rows = 8, cell = 62 / rows;
    for (let r = 0; r < rows; r++) for (let k = 0; k < 2; k++) {
      c.fillStyle = (r + k) % 2 ? '#222' : '#fff';
      c.fillRect(f + k * 10 + r * cell * 0.18, GY - 52 + r * cell, 10, cell + 0.5);
    }
    this._pole(f - 6, GY - 50, 150, 0.75);
  },
  _pole(x, base, h, sc) {
    const c = this.ctx;
    c.save(); c.translate(x, base); c.scale(sc, sc);
    this._rrect(-5, -h, 10, h, 4, '#a3c94a');
    c.strokeStyle = '#7d8f22'; c.lineWidth = 2;
    for (let y = -h + 30; y < 0; y += 34) { c.beginPath(); c.moveTo(-5, y); c.lineTo(5, y); c.stroke(); }
    const fw = 90, fh = 56, cols = 6, rows = 4;
    for (let r = 0; r < rows; r++) for (let k = 0; k < cols; k++) {
      const wave = Math.sin(this.time * 6 - k * 0.8) * 5 * (k / cols);
      c.fillStyle = (r + k) % 2 ? '#222' : '#fff';
      c.fillRect(5 + (k * fw) / cols, -h + 4 + (r * fh) / rows + wave, fw / cols + 0.6, fh / rows + 0.6);
    }
    this._circle(0, -h - 4, 8, '#ffd23f');
    c.restore();
  },
  _drawFinishFront() {
    const f = this.R.L - this.camX;
    if (f < -120 || f > this.VW + 160) return;
    this._pole(f + 14, this.GY + 12, 200, 1);
  },

  _drawObstacle(o) {
    const c = this.ctx, { GY, time } = this;
    const sx = o.x - this.camX;
    if (sx < -200 || sx > this.VW + 200) return;
    const k = o.hit ? Math.min(1, o.kt / 0.25) : 0;
    c.save();
    if (o.type === 'hurdle') {
      // Bamboo hurdle; tips over forward when bumped.
      c.translate(sx + o.w, GY); c.rotate(k * 1.35);
      const lx = -o.w;
      this._rrect(lx + 2, -o.h, 8, o.h, 3, '#b5c93a'); this._rrect(-10, -o.h, 8, o.h, 3, '#a3b832');
      c.strokeStyle = '#7d8f22'; c.lineWidth = 2;
      for (const y of [-20, -44]) { c.beginPath(); c.moveTo(lx + 2, y); c.lineTo(lx + 10, y); c.moveTo(-10, y); c.lineTo(-2, y); c.stroke(); }
      this._rrect(lx - 8, -o.h - 4, o.w + 16, 14, 7, '#e9d35b');
      c.fillStyle = '#e24a3b';
      for (let x = lx - 2; x < 8; x += 14) c.fillRect(x, -o.h - 4, 6, 14);
    } else if (o.type === 'log') {
      // A log lying across the path, seen end-on; rolls forward when bumped.
      const roll = o.hit ? Math.min(o.kt, 0.8) * 90 : 0;
      const r = o.h / 2, cx = sx + o.w / 2 + roll, cy = GY - r;
      this._rrect(cx - r - 10, cy - r + 4, 20, o.h - 8, 6, '#6e4420');
      this._circle(cx, cy, r, '#8d5a2b');
      this._circle(cx, cy, r - 6, '#e2b77a');
      c.save(); c.translate(cx, cy); c.rotate(roll / r);
      c.strokeStyle = '#b98550'; c.lineWidth = 2.5;
      for (const rr of [r - 13, r - 19]) { c.beginPath(); c.arc(0, 0, rr, 0.3, Math.PI * 2 - 0.2); c.stroke(); }
      this._circle(0, 0, 3, '#8d5a2b');
      c.restore();
      if (!o.hit) this._ellipse(cx - 4, cy - r + 2, 14, 5, '#5aa043');
    } else if (o.type === 'rock') {
      const wob = o.hit ? Math.sin(o.kt * 30) * Math.max(0, 0.3 - o.kt) * 0.5 : 0;
      c.translate(sx + o.w / 2, GY); c.rotate(wob);
      c.fillStyle = '#868e91'; c.beginPath();
      c.moveTo(-o.w / 2, 0); c.quadraticCurveTo(-o.w / 2 - 4, -o.h * 0.7, -o.w * 0.15, -o.h);
      c.quadraticCurveTo(o.w * 0.3, -o.h - 4, o.w / 2, -o.h * 0.45); c.quadraticCurveTo(o.w / 2 + 6, -o.h * 0.1, o.w / 2, 0); c.fill();
      this._ellipse(-o.w * 0.12, -o.h * 0.7, 12, 7, '#aab3b6', -0.4);
      this._ellipse(o.w * 0.15, -o.h * 0.3, 8, 5, '#737a7d', 0.3);
      this._ellipse(-o.w * 0.05, -o.h + 3, 16, 5, '#5aa043');
    } else if (o.type === 'mud') {
      this._ellipse(sx + o.w / 2, GY - 2, o.w / 2 + 6, 11, '#8a5a2e');
      this._ellipse(sx + o.w / 2, GY - 2, o.w / 2, 8, '#5c3a1c');
      this._ellipse(sx + o.w * 0.35, GY - 5, o.w * 0.18, 2.5, 'rgba(255,255,255,.18)');
      for (let b = 0; b < 3; b++) {
        const ph = (time * 0.8 + b * 0.33) % 1;
        if (ph < 0.5) { c.strokeStyle = 'rgba(40,20,5,.6)'; c.lineWidth = 2; c.beginPath(); c.arc(sx + o.w * (0.25 + b * 0.25), GY - 2, 2 + ph * 8, Math.PI, 0); c.stroke(); }
      }
    } else if (o.type === 'croc') {
      const awake = o.hit && o.kt < 1.6;
      c.translate(sx, GY);
      const w = o.w, h = o.h;
      c.fillStyle = '#4f7a30'; c.beginPath(); c.moveTo(w - 30, -h + 6); c.quadraticCurveTo(w + 40, -8, w + 46, -2); c.lineTo(w - 30, 0); c.fill();
      this._rrect(18, -h, w - 40, h, 16, '#5d8a3a');
      c.fillStyle = '#4f7a30';
      for (let x = 30; x < w - 26; x += 16) { c.beginPath(); c.moveTo(x, -h + 2); c.lineTo(x + 7, -h - 8); c.lineTo(x + 14, -h + 2); c.fill(); }
      this._ellipse(w * 0.45, -4, w * 0.32, 6, '#c9d98a');
      this._ellipse(40, -2, 12, 5, '#4f7a30'); this._ellipse(w - 40, -2, 12, 5, '#4f7a30');
      const jaw = awake ? Math.min(1, o.kt * 4) * 0.35 : 0;
      this._rrect(-10, -h + 6, 46, h - 6, 12, '#5d8a3a');
      c.save(); c.translate(30, -h + 10); c.rotate(-jaw);
      this._rrect(-66, -2, 66, 16, 8, '#6a9a43');
      c.fillStyle = '#fff';
      for (let x = -56; x < -8; x += 10) { c.beginPath(); c.moveTo(x, 14); c.lineTo(x + 4, 19); c.lineTo(x + 8, 14); c.fill(); }
      this._circle(-60, 3, 2.5, '#2d4a1b');
      c.restore();
      this._rrect(-36, -14, 66, 14, 7, '#5d8a3a');
      this._circle(22, -h + 4, 10, '#5d8a3a');
      if (awake) { this._circle(22, -h + 3, 6, '#fff'); this._circle(20, -h + 3, 3, '#222'); }
      else {
        c.strokeStyle = '#2d4a1b'; c.lineWidth = 2.5; c.beginPath(); c.arc(22, -h + 2, 5, 0.2, Math.PI - 0.2); c.stroke();
        c.fillStyle = 'rgba(255,255,255,.9)'; c.font = 'bold 18px ui-rounded, "SF Pro Rounded", system-ui, sans-serif';
        for (let z = 0; z < 3; z++) {
          const ph = (time * 0.5 + z / 3) % 1;
          c.globalAlpha = 1 - ph; c.fillText('z', 30 + ph * 30, -h - 10 - ph * 40); c.globalAlpha = 1;
        }
      }
    }
    c.restore();
  },

  _drawBanana(x, y, s = 1) {
    const c = this.ctx;
    c.save(); c.translate(x, y + Math.sin(this.time * 4 + x * 0.05) * 3); c.scale(s, s); c.rotate(-0.3);
    c.lineCap = 'round';
    for (const [col, w] of [['#b07f00', 12], ['#ffd84d', 8]]) {
      c.strokeStyle = col; c.lineWidth = w;
      c.beginPath(); c.moveTo(-14, -8); c.quadraticCurveTo(-10, 14, 16, 8); c.stroke();
    }
    c.strokeStyle = 'rgba(255,255,255,.5)'; c.lineWidth = 2.5;
    c.beginPath(); c.moveTo(-11, -4); c.quadraticCurveTo(-8, 8, 6, 7); c.stroke();
    this._circle(-14, -9, 2.8, '#6b4a12'); this._circle(16.5, 8, 2.3, '#6b4a12');
    c.restore();
  },

  _limb(x0, y0, a, len, col, w, endCol, endR) {
    const c = this.ctx;
    const x1 = x0 + Math.sin(a) * len, y1 = y0 + Math.cos(a) * len;
    c.strokeStyle = col; c.lineWidth = w; c.lineCap = 'round';
    c.beginPath(); c.moveTo(x0, y0); c.lineTo(x1, y1); c.stroke();
    if (endCol) this._circle(x1, y1, endR, endCol);
  },
  _drawMonkey(x, y) {
    const c = this.ctx, P = this.P;
    const fur = '#7a4a24', furD = '#5b3519', skin = '#f0c99a';
    c.save(); c.translate(x, y);
    this._ellipse(0, this.GY - y + 2, 22 * Math.max(0.4, 1 - P.y / 300), 5, 'rgba(0,0,0,.18)');
    if (P.stumble > 0) {
      const k = 1 - P.stumble / 0.45;
      c.translate(0, -40 - Math.sin(k * Math.PI) * 18); c.rotate(k * Math.PI * 2); c.translate(0, 40);
    }
    c.scale(1 + P.squash * 0.15, 1 - P.squash * 0.15);
    const running = this.phase === 'run' || (this.phase === 'finish' && this.R.fin < 1.3);
    if (P.ground && running) c.translate(0, -Math.abs(Math.sin(P.phase)) * 4);
    const air = !P.ground;
    const la = running ? Math.sin(P.phase) * 0.9 : 0, aa = -la * 0.8;
    c.strokeStyle = fur; c.lineWidth = 6; c.lineCap = 'round';
    c.beginPath(); c.moveTo(-12, -30);
    c.bezierCurveTo(-38, -28, -44, -58, -30, -62); c.bezierCurveTo(-20, -64, -20, -52, -27, -52); c.stroke();
    const footCol = P.mud > 0 ? '#5c3a1c' : skin;
    if (air) { this._limb(-2, -24, 0.9, 22, furD, 8, footCol, 5); this._limb(0, -50, Math.PI - 0.2, 22, furD, 7, skin, 5); }
    else { this._limb(-2, -24, -la, 24, furD, 8, footCol, 5); this._limb(0, -50, -aa, 22, furD, 7, skin, 5); }
    this._ellipse(0, -38, 15, 18, fur);
    this._ellipse(4, -35, 9, 12, skin);
    this._circle(-9, -70, 7, fur); this._circle(-9, -70, 4, skin);
    this._circle(5, -68, 16, fur);
    this._circle(13, -74, 6, fur);
    this._ellipse(10, -63, 11, 10, skin);
    this._ellipse(5, -74, 5, 4.5, skin); this._ellipse(15, -74, 5, 4.5, skin);
    if (P.stumble > 0) {
      c.strokeStyle = '#2a1608'; c.lineWidth = 2;
      for (const ex of [5, 15]) { c.beginPath(); c.moveTo(ex - 2.5, -76); c.lineTo(ex + 2.5, -71); c.moveTo(ex + 2.5, -76); c.lineTo(ex - 2.5, -71); c.stroke(); }
      this._circle(13, -59, 3.5, '#2a1608');
    } else {
      this._circle(6.5, -73.5, 2.4, '#2a1608'); this._circle(16.5, -73.5, 2.4, '#2a1608');
      this._circle(7.3, -74.3, 0.9, '#fff'); this._circle(17.3, -74.3, 0.9, '#fff');
      c.strokeStyle = '#2a1608'; c.lineWidth = 2; c.beginPath(); c.arc(12, -63, 5, 0.2, Math.PI - 0.4); c.stroke();
      this._circle(9, -66, 1.1, '#2a1608'); this._circle(13, -66, 1.1, '#2a1608');
    }
    if (air) { this._limb(2, -24, 1.4, 22, fur, 8, footCol, 5); this._limb(4, -50, Math.PI - 0.7, 22, fur, 7, skin, 5); }
    else { this._limb(2, -24, la, 24, fur, 8, footCol, 5); this._limb(4, -50, aa, 22, fur, 7, skin, 5); }
    c.restore();
  },
  _drawFrog(x, y) {
    const c = this.ctx;
    const hop = Math.abs(Math.sin(this.F.hop * Math.PI));
    c.save();
    this._ellipse(x, y + 2, 18 * (1 - hop * 0.4), 4, 'rgba(0,0,0,.15)');
    c.translate(x, y - hop * 30); c.scale(0.85, 0.85);
    const g = '#43a047', gD = '#2e7d32';
    if (hop > 0.25) { this._limb(-14, -12, -1.9, 26, gD, 8); this._ellipse(-38, -4, 8, 3.5, gD); }
    else { this._ellipse(-12, -8, 13, 9, gD); this._ellipse(-6, -1, 12, 4, gD); }
    this._ellipse(0, -16, 21, 14, g);
    this._ellipse(5, -11, 13, 7, '#c5e1a5');
    this._ellipse(-6, -20, 4, 3, gD); this._ellipse(-14, -14, 3, 2, gD);
    this._limb(12, -8, hop > 0.25 ? 1.2 : 0.3, 10, g, 6);
    this._circle(4, -30, 7, g); this._circle(15, -29, 7, g);
    this._circle(5, -31, 4.5, '#fff'); this._circle(16, -30, 4.5, '#fff');
    this._circle(6, -31, 2.4, '#222'); this._circle(17, -30, 2.4, '#222');
    c.strokeStyle = '#1b5e20'; c.lineWidth = 2; c.beginPath(); c.arc(12, -20, 8, 0.15, Math.PI * 0.7); c.stroke();
    this._ellipse(18, -18, 3, 2, '#f48fb1');
    c.restore();
  },

  // While the helper holds the race: a bouncing "JUMP!" with arrows pointing up over the monkey.
  _drawHelp() {
    if (!this.helpOn) return;
    const c = this.ctx;
    const x = this.PX, y = this.GY - 190 - Math.abs(Math.sin(this.time * 5)) * 18;
    c.save();
    c.fillStyle = '#ffe066'; c.strokeStyle = '#2e6b1f'; c.lineWidth = 6; c.lineJoin = 'round';
    for (const dx of [-105, 105]) {
      c.beginPath();
      c.moveTo(x + dx, y - 34); c.lineTo(x + dx + 22, y - 8); c.lineTo(x + dx + 9, y - 8); c.lineTo(x + dx + 9, y + 20);
      c.lineTo(x + dx - 9, y + 20); c.lineTo(x + dx - 9, y - 8); c.lineTo(x + dx - 22, y - 8); c.closePath();
      c.stroke(); c.fill();
    }
    c.font = '800 44px ui-rounded, "SF Pro Rounded", system-ui, sans-serif';
    c.textAlign = 'center'; c.textBaseline = 'middle';
    c.lineWidth = 9; c.strokeText('JUMP!', x, y - 4);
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
    const pp = Math.max(0, Math.min(1, P.x / R.L)), fp = Math.max(0, Math.min(1, F.x / R.L));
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
      c.translate(VW / 2, this.GY * 0.45); c.scale(1 + k * 0.5, 1 + k * 0.5);
      c.font = '800 150px ui-rounded, "SF Pro Rounded", system-ui, sans-serif';
      c.textAlign = 'center';
      c.lineWidth = 16; c.strokeStyle = '#2e6b1f'; c.strokeText('GO!', 0, 0);
      c.fillStyle = '#ffe066'; c.fillText('GO!', 0, 0);
      c.restore();
    }
  },
};
