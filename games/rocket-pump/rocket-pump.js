// Rocket Pump: fly a rocket to a new planet on every trip.
// 1. Pump: fill the fuel tank with jumping jacks. A pump = both hands go from down by your sides
//    to up above your head (in normal mode with feet apart too, when the camera can see your legs).
// 2. Fly: steer by leaning or stepping left and right to catch stars and dodge clouds and space rocks.
//    Fuel burns as you fly, so keep pumping to keep it topped up. An empty tank just slows the rocket.
// 3. Land: squat down to lower the rocket onto the planet, one squat at a time.
// No-fail: bumping a cloud or rock only wobbles the rocket. Little-kids mode: fewer pumps and squats,
// a jump also counts as a pump, fuel lasts longer, fewer obstacles.
// Keys (not in ?sim=1): Space = pump, left/right = steer, down = squat. In ?sim=1: hold L and raise
// the mouse for arms up, J jumps, C squats, left/right arrows step.

import { say } from '../../engine/voice.js';
import { settings } from '../../engine/settings.js';
import { LM } from '../../engine/skeleton.js';

const LEVEL_KEY = 'moveArcade.rocketPump.level';
const MODES = {
  normal: { pumps: 15, squats: 5, drain: 1 / 13, refill: 0.11, trip: 26, rocks: 1, legs: true },
  kid: { pumps: 8, squats: 3, drain: 1 / 22, refill: 0.2, trip: 24, rocks: 0.45, legs: false },
};
const PLANETS = [
  { name: 'the Moon', a: '#e5e7eb', b: '#9ca3af', crater: '#6b7280', ground: '#d1d5db' },
  { name: 'the red planet', a: '#fb923c', b: '#b91c1c', crater: '#7f1d1d', ground: '#ea580c' },
  { name: 'the ringed planet', a: '#fde68a', b: '#d97706', crater: '#92400e', ground: '#fbbf24', ring: true },
  { name: 'the ice planet', a: '#e0f2fe', b: '#38bdf8', crater: '#0369a1', ground: '#bae6fd' },
  { name: 'the purple planet', a: '#e9d5ff', b: '#7c3aed', crater: '#4c1d95', ground: '#c4b5fd', ring: true },
  { name: 'the green planet', a: '#bbf7d0', b: '#16a34a', crater: '#14532d', ground: '#86efac' },
];
const ONES = ['zero', 'one', 'two', 'three', 'four', 'five', 'six', 'seven', 'eight', 'nine', 'ten', 'eleven',
  'twelve', 'thirteen', 'fourteen', 'fifteen', 'sixteen', 'seventeen', 'eighteen', 'nineteen'];
const TENS = ['', '', 'twenty', 'thirty', 'forty', 'fifty', 'sixty', 'seventy', 'eighty', 'ninety'];
const words = (n) => (n < 20 ? ONES[n] : n < 100 ? TENS[Math.floor(n / 10)] + (n % 10 ? '-' + ONES[n % 10] : '') : String(n));
const rnd = (a, b) => a + Math.random() * (b - a);
const pick = (a) => a[Math.floor(Math.random() * a.length)];
const clamp = (v, a, b) => Math.max(a, Math.min(b, v));
const STAR_D = Array.from({ length: 10 }, (_, i) => {
  const a = -Math.PI / 2 + (i * Math.PI) / 5, r = i % 2 ? 0.42 : 1;
  return `${i ? 'L' : 'M'}${(Math.cos(a) * r).toFixed(3)} ${(Math.sin(a) * r).toFixed(3)}`;
}).join('') + 'Z';
const STAR_PATH = new Path2D(STAR_D);

const STYLE = `
.rp-results { position: fixed; inset: 0; display: grid; place-items: center; background: rgba(4,8,30,0.5); text-align: center; }
.rp-card { background: rgba(240,246,255,0.97); color: #0f1c3f; border-radius: 36px; padding: 28px 48px; border: 8px solid #38bdf8;
  box-shadow: 0 20px 50px rgba(0,0,0,.4); }
.rp-card h2 { font-size: 46px; margin: 0 0 8px; }
.rp-got { display: flex; align-items: center; justify-content: center; gap: 16px; font-size: min(14vh, 100px); font-weight: 800; line-height: 1.1; }
.rp-got svg { width: min(11vh, 86px); height: auto; fill: #f59e0b; }
.rp-sub { font-size: 26px; color: #475569; margin: 6px 0 18px; }
.rp-card .ma-menu { display: flex; gap: 18px; justify-content: center; flex-wrap: wrap; }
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
  src.buffer = noiseBuf; f.type = 'lowpass'; f.frequency.setValueAtTime(o.freq || 800, t);
  if (o.slide) f.frequency.exponentialRampToValueAtTime(o.slide, t + d);
  g.gain.setValueAtTime(0.0001, t); g.gain.exponentialRampToValueAtTime(o.vol || 0.12, t + Math.min(0.2, d * 0.3)); g.gain.exponentialRampToValueAtTime(0.0001, t + d);
  src.connect(f); f.connect(g); g.connect(a.destination);
  src.start(t); src.stop(t + d + 0.02);
}
const sfx = {
  pump: (k) => { noise(0.18, { freq: 1500, vol: 0.08 }); tone(220 + k * 500, 0.16, { type: 'triangle', vol: 0.09 }); },
  full: () => [523, 659, 784, 1047].forEach((f, i) => tone(f, 0.2, { type: 'triangle', vol: 0.1, delay: i * 0.09 })),
  blast: () => noise(2.2, { freq: 300, slide: 1800, vol: 0.25 }),
  star: () => { tone(1319, 0.1, { type: 'triangle', vol: 0.09 }); tone(1760, 0.16, { type: 'triangle', vol: 0.08, delay: 0.07 }); },
  bump: () => { tone(180, 0.2, { type: 'triangle', slide: 110, vol: 0.14 }); noise(0.15, { freq: 500, vol: 0.06 }); },
  step: (k) => tone(500 - k * 50, 0.18, { type: 'sine', slide: 300 - k * 30, vol: 0.1 }),
  land: () => { noise(0.4, { freq: 400, vol: 0.12 }); [392, 523, 659, 784, 1047].forEach((f, i) => tone(f, 0.25, { type: 'triangle', vol: 0.1, delay: 0.2 + i * 0.1 })); },
  beep: () => tone(880, 0.15, { type: 'square', vol: 0.04 }),
};

export const rocketPump = {
  title: 'Rocket Pump',

  // Engine hand glows only on the results card and pause screens.
  get drawsHands() {
    const s = this.engine?.state;
    return (s === 'running' || s === 'grace') && this.phase !== 'results';
  },

  start(engine) {
    this.engine = engine;
    if (!document.querySelector('style[data-rp]')) {
      const s = document.createElement('style');
      s.dataset.rp = '';
      s.textContent = STYLE;
      document.head.appendChild(s);
    }
    try { this.level = Math.max(0, parseInt(localStorage.getItem(LEVEL_KEY), 10) || 0); } catch { this.level = 0; }
    this._buildUI();
    this.keys = { left: false, right: false };
    this._onKey = (e) => {
      if (this.engine.sim || e.target.closest?.('input, select, textarea')) return;
      const down = e.type === 'keydown', k = e.key;
      if (k === 'ArrowLeft') this.keys.left = down;
      if (k === 'ArrowRight') this.keys.right = down;
      if (!down || e.repeat) return;
      if (k === ' ') { e.preventDefault(); this.keyPump = true; }
      if (k === 'ArrowDown') this.keySquat = true;
    };
    addEventListener('keydown', this._onKey);
    addEventListener('keyup', this._onKey);
    this._newTrip('first');
  },

  stop() {
    removeEventListener('keydown', this._onKey);
    removeEventListener('keyup', this._onKey);
    this.engine?.ui.prompt(null);
  },

  onPause() { this.engine.ui.prompt(null); },

  _newTrip(opening) {
    this.kid = !!this.engine.input?.kidMode;
    this.cfg = this.kid ? MODES.kid : MODES.normal;
    this.planet = PLANETS[this.level % PLANETS.length];
    this.time = 0;
    this.phase = 'pump';
    this.pumps = 0;
    this.fuel = 0;
    this.armed = false;
    this.pumpAnim = 0;
    this.progress = 0;
    this.stars = 0;
    this.objs = [];
    this.puffs = [];
    this.confetti = [];
    this.bgStars = Array.from({ length: 90 }, () => ({ x: Math.random(), y: Math.random(), r: rnd(0.6, 2), tw: rnd(0, 6) }));
    this.rx = 0.5; // rocket x, 0..1
    this.wob = 0;
    this.spawnT = 1.5;
    this.landSteps = 0;
    this.landY = 0;
    this.phaseT = 0;
    this.lastSay = -9;
    this.keyPump = this.keySquat = false;
    this.resultsEl.classList.add('ma-hidden');
    const lead = opening === 'next' ? `Next trip: ${this.planet.name}! ` : opening === 'again' ? 'Let\'s fly again! ' : `Let's fly to ${this.planet.name}! `;
    this.engine.ui.prompt('Pump your arms to fill the rocket!', { speak: false });
    say(lead + 'Fill the rocket with fuel! Jump and wave your arms up high, then down. Like a jumping jack!', { force: true });
  },

  _say(text, gap = 3) {
    if (this.time - this.lastSay > gap) { this.lastSay = this.time; say(text, { force: true }); }
  },

  // ---------- body ----------
  // A pump: both hands go from low (by your sides) to high (above your head).
  _readPump(input) {
    let pumped = false;
    if (this.keyPump) { pumped = true; this.keyPump = false; }
    if (this.kid && input.events?.includes('jump')) pumped = true;
    const lm = input.player?.present ? input.player.lm : null;
    if (lm) {
      const ls = lm[LM.leftShoulder], rs = lm[LM.rightShoulder], lw = lm[LM.leftWrist], rw = lm[LM.rightWrist];
      const sw = Math.hypot(ls.x - rs.x, ls.y - rs.y) || 1;
      const seen = lw.v > 0.4 && rw.v > 0.4;
      const up = seen && lw.y < ls.y - 0.35 * sw && rw.y < rs.y - 0.35 * sw;
      const low = seen && lw.y > ls.y + 0.55 * sw && rw.y > rs.y + 0.55 * sw;
      // Normal mode: feet apart at the top too, when the camera can see the feet.
      const la = lm[LM.leftAnkle], ra = lm[LM.rightAnkle];
      const feetSeen = la.v > 0.5 && ra.v > 0.5;
      const feetOk = !this.cfg.legs || !feetSeen || Math.abs(la.x - ra.x) > sw * 1.15;
      this.armsUp = up;
      if (low) this.armed = true;
      if (up && this.armed) {
        if (feetOk) { this.armed = false; pumped = true; }
        else this._say('Jump your feet out wide too!', 4);
      }
    }
    return pumped;
  },

  // Steering: lean, or step left / right. Returns -1..1.
  _steer(input) {
    let s = 0;
    const m = input.player?.present ? input.player.metrics : null;
    if (m?.shoulderMid && input.view?.box) {
      const x = input.view.toScreen(m.shoulderMid).x / input.W;
      s = (x - 0.5) / 0.22 + (input.signals?.lean || 0) * 1.2;
    }
    if (this.keys.left) s = -1;
    if (this.keys.right) s = 1;
    return clamp(s, -1, 1);
  },

  // ---------- update ----------
  update(dt, input) {
    this.time += dt;
    this.phaseT += dt;
    const { W, H } = input;
    this.W = W; this.H = H;
    this.pumpAnim = Math.max(0, this.pumpAnim - dt * 3);
    this.wob = Math.max(0, this.wob - dt);
    const pumped = this.phase === 'pump' || this.phase === 'fly' ? this._readPump(input) : false;
    const squat = input.events?.includes('squat') || this.keySquat;
    this.keySquat = false;
    this._updatePuffs(dt);

    if (this.phase === 'pump') {
      if (pumped) {
        this.pumps++;
        this.fuel = Math.min(1, this.pumps / this.cfg.pumps);
        this.pumpAnim = 1;
        sfx.pump(this.fuel);
        this._puff(W * 0.5, H * 0.8, 8, '#ffffff');
        if (this.kid || this.pumps % 5 === 0 || this.pumps === this.cfg.pumps) say(words(this.pumps) + '!', { force: true });
        if (this.pumps === 1) this.engine.ui.prompt(null);
      }
      if (this.pumps >= this.cfg.pumps) {
        this.phase = 'countdown';
        this.phaseT = 0;
        sfx.full();
        this.engine.ui.prompt(null);
        say('Full tank! Three, two, one, blast off!', { force: true });
      } else if (this.phaseT > 6 && this.pumps === 0) {
        this.phaseT = 0;
        this._say('Arms down by your sides, then jump and reach up high!', 5);
        this.engine.ui.prompt('Arms down, then jump and reach up high!', { speak: false });
      }
      return;
    }

    if (this.phase === 'countdown') {
      const n = 3 - Math.floor(this.phaseT / 0.85);
      if (n !== this.lastCount && n > 0) { this.lastCount = n; sfx.beep(); }
      if (this.phaseT > 2.9) {
        this.phase = 'fly';
        this.phaseT = 0;
        sfx.blast();
        this.engine.ui.prompt('Lean or step to steer! Keep pumping for fuel!', { speak: false });
        say('Lean or step to steer. Catch the stars! Keep pumping your arms to keep the fuel up!', { force: true });
      }
      return;
    }

    if (this.phase === 'fly') {
      if (this.phaseT > 6) this.engine.ui.prompt(null);
      if (pumped) {
        this.fuel = Math.min(1, this.fuel + this.cfg.refill);
        this.pumpAnim = 1;
        sfx.pump(this.fuel);
      }
      this.fuel = Math.max(0, this.fuel - this.cfg.drain * dt);
      if (this.fuel <= 0.12) this._say(this.fuel <= 0 ? 'Out of fuel! Pump your arms to go!' : 'Fuel is low! Pump your arms!', 5);
      const speed = this.fuel > 0 ? 1 : 0.3;
      this.speed = speed;
      this.progress = Math.min(1, this.progress + (dt / this.cfg.trip) * speed);
      const target = 0.5 + this._steer(input) * 0.4;
      this.rx += (target - this.rx) * Math.min(1, dt * 4);

      // Spawn stars and things to dodge until the planet comes into view.
      this.spawnT -= dt * speed;
      if (this.spawnT <= 0 && this.progress < 0.9) {
        this.spawnT = rnd(0.7, 1.2);
        const lane = rnd(0.12, 0.88);
        if (Math.random() < 0.3 * this.cfg.rocks + 0.1) {
          this.objs.push({ kind: this.progress < 0.45 ? 'cloud' : 'rock', x: lane, y: -0.15, r: rnd(0.07, 0.1), rot: rnd(0, 6) });
        } else {
          // A short curve of stars to swoop through.
          const dx = rnd(-0.12, 0.12);
          for (let i = 0; i < 3; i++) this.objs.push({ kind: 'star', x: clamp(lane + dx * i, 0.08, 0.92), y: -0.1 - i * 0.12, r: 0.035, rot: 0 });
        }
      }
      const fall = 0.42 * speed * dt; // screen heights per second
      const ry = 0.62, rr = 0.06;
      for (const o of this.objs) {
        o.y += fall;
        o.rot += dt;
        if (o.hit) continue;
        const dx = (o.x - this.rx) * (W / H), dy = o.y - ry;
        if (Math.hypot(dx, dy) < o.r + rr) {
          o.hit = true;
          if (o.kind === 'star') {
            this.stars++;
            sfx.star();
            this._puff(o.x * W, o.y * H, 10, '#fde68a');
          } else {
            this.wob = 0.7;
            sfx.bump();
            this._puff(o.x * W, o.y * H, 8, o.kind === 'cloud' ? '#ffffff' : '#a8a29e');
            this._say(pick(['Bump! Keep going!', 'Whoops! Wobbly!', 'Boing!']), 3);
          }
        }
      }
      this.objs = this.objs.filter((o) => o.y < 1.2 && !(o.hit && o.kind === 'star'));
      // Exhaust
      if (this.fuel > 0 && Math.random() < 0.7) this._puff(this.rx * W, H * (ry + 0.1), 1, 'rgba(255,255,255,0.7)', 0.3);
      if (this.progress >= 1) {
        this.phase = 'land';
        this.phaseT = 0;
        this.engine.ui.prompt('Squat down to land!', { speak: false });
        say(`Here is ${this.planet.name}! Squat down low to land the rocket. Squat, and stand up, again and again!`, { force: true });
      }
      return;
    }

    if (this.phase === 'land') {
      this.rx += (0.5 - this.rx) * Math.min(1, dt * 2);
      if (squat) {
        this.landSteps++;
        sfx.step(this.landSteps);
        this._puff(this.rx * this.W, this.H * (0.5 + this._landY() * 0.3) + this.H * 0.1, 8, '#ffffff');
        const left = this.cfg.squats - this.landSteps;
        if (left > 0) say(left === 1 ? 'One more squat!' : `${words(left)} more!`, { force: true });
      }
      if (this.landSteps >= this.cfg.squats) {
        this.phase = 'landed';
        this.phaseT = 0;
        sfx.land();
        this._confetti();
        this.engine.ui.prompt(null);
        say(`We landed on ${this.planet.name}! You caught ${words(this.stars)} stars!`, { force: true });
      } else if (this.phaseT > 6) {
        this.phaseT = 0;
        this._say('Squat down low, then stand up!', 4);
      }
      return;
    }

    if (this.phase === 'landed') {
      for (const c of this.confetti) { c.y += c.vy * dt; c.x += Math.sin(this.time * 2 + c.rot) * 30 * dt; c.rot += dt * 3; }
      if (this.phaseT > 3) this._showResults();
    }
  },

  _landY() { return this.cfg ? this.landSteps / this.cfg.squats : 0; },

  _puff(x, y, n, col, life = 0.6) {
    for (let i = 0; i < n; i++) this.puffs.push({ x: x + rnd(-8, 8), y, vx: rnd(-60, 60), vy: rnd(40, 160), r: rnd(6, 14), t: 0, life: life * rnd(0.7, 1.3), col });
  },

  _updatePuffs(dt) {
    for (const p of this.puffs) { p.t += dt; p.x += p.vx * dt; p.y += p.vy * dt; p.r += dt * 20; }
    this.puffs = this.puffs.filter((p) => p.t < p.life);
  },

  _confetti() {
    const cols = ['#f472b6', '#fde047', '#4ade80', '#38bdf8', '#fb923c', '#c084fc'];
    for (let i = 0; i < 90; i++) this.confetti.push({ x: rnd(0, this.W), y: rnd(-this.H * 0.6, -10), vy: rnd(90, 190), rot: rnd(0, 6), col: pick(cols), s: rnd(6, 12) });
  },

  // ---------- results ----------
  _buildUI() {
    const el = document.createElement('div');
    el.className = 'rp-results ma-hidden';
    el.innerHTML = `
      <div class="rp-card">
        <h2></h2>
        <div class="rp-got"><svg viewBox="-1 -1 2 2" aria-hidden="true"><path d="${STAR_D}"/></svg><span></span></div>
        <div class="rp-sub">stars caught</div>
        <div class="ma-menu">
          <button class="ma-btn ma-primary" data-hover data-say="Next trip" data-act="next"><span>Next trip</span></button>
          ${this.engine.hasMenu ? '<button class="ma-btn" data-hover data-say="Main menu" data-act="home"><span>Main menu</span></button>' : ''}
        </div>
      </div>`;
    el.querySelector('[data-act="next"]').addEventListener('click', () => this._newTrip('next'));
    el.querySelector('[data-act="home"]')?.addEventListener('click', () => this.engine.toMenu());
    this.engine.ui.gameLayer.appendChild(el);
    this.resultsEl = el;
  },

  _showResults() {
    if (this.phase === 'results') return;
    this.phase = 'results';
    const name = this.planet.name;
    this.resultsEl.querySelector('h2').textContent = `You landed on ${name}!`;
    this.resultsEl.querySelector('.rp-got span').textContent = this.stars;
    this.level++;
    try { localStorage.setItem(LEVEL_KEY, String(this.level)); } catch {}
    this.resultsEl.classList.remove('ma-hidden');
  },

  // ---------- drawing ----------
  render(ctx, input) {
    const { W, H } = input;
    this.W = W; this.H = H;
    const t = this.time;
    const sky = this.phase === 'pump' || this.phase === 'countdown' ? 0 : this.phase === 'fly' ? clamp((this.progress - 0.15) / 0.4, 0, 1) : 1;

    // Sky to space.
    const g = ctx.createLinearGradient(0, 0, 0, H);
    g.addColorStop(0, mix('#5ec4f2', '#060a24', sky));
    g.addColorStop(1, mix('#c7ecfb', '#141a46', sky));
    ctx.fillStyle = g;
    ctx.fillRect(0, 0, W, H);
    if (sky > 0) {
      ctx.fillStyle = '#fff';
      const drift = this.phase === 'fly' ? (t * 0.05 * (this.speed || 1)) % 1 : 0;
      for (const s of this.bgStars) {
        ctx.globalAlpha = sky * (0.5 + 0.5 * Math.sin(t * 2 + s.tw));
        ctx.beginPath(); ctx.arc(s.x * W, ((s.y + drift) % 1) * H, s.r, 0, Math.PI * 2); ctx.fill();
      }
      ctx.globalAlpha = 1;
    }

    if (this.phase === 'pump' || this.phase === 'countdown') this._drawPad(ctx, W, H);
    if (this.phase === 'fly') this._drawFlight(ctx, W, H);
    if (this.phase === 'land' || this.phase === 'landed' || this.phase === 'results') this._drawLanding(ctx, W, H);

    for (const p of this.puffs) {
      ctx.globalAlpha = Math.max(0, 1 - p.t / p.life) * 0.8;
      ctx.fillStyle = p.col;
      ctx.beginPath(); ctx.arc(p.x, p.y, p.r, 0, Math.PI * 2); ctx.fill();
    }
    ctx.globalAlpha = 1;
    for (const c of this.confetti) {
      ctx.save(); ctx.translate(c.x, c.y); ctx.rotate(c.rot); ctx.fillStyle = c.col; ctx.fillRect(-c.s / 2, -c.s / 4, c.s, c.s / 2); ctx.restore();
    }

    if (this.phase === 'countdown') {
      const n = 3 - Math.floor(this.phaseT / 0.85);
      ctx.save();
      ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
      ctx.font = `800 ${H / 3.5}px ui-rounded, system-ui, sans-serif`;
      ctx.fillStyle = '#fff'; ctx.shadowColor = '#0369a1'; ctx.shadowBlur = 30;
      ctx.fillText(n > 0 ? String(n) : 'GO!', W / 2, H * 0.35);
      ctx.restore();
    }
    this._drawHud(ctx, W, H);
    this._drawSelfView(ctx, input);
  },

  _drawPad(ctx, W, H) {
    const t = this.time, gy = H * 0.86;
    // Ground and launch tower
    ctx.fillStyle = '#4ade80';
    ctx.fillRect(0, gy, W, H - gy);
    ctx.fillStyle = '#22c55e';
    for (let x = 0; x < W; x += 60) { ctx.beginPath(); ctx.arc(x + 30, gy, 34, Math.PI, 0); ctx.fill(); }
    ctx.fillStyle = '#64748b';
    ctx.fillRect(W * 0.38, gy - H * 0.03, W * 0.24, H * 0.04);
    ctx.strokeStyle = '#94a3b8'; ctx.lineWidth = 6;
    const tx = W * 0.62;
    ctx.beginPath(); ctx.moveTo(tx, gy - H * 0.03); ctx.lineTo(tx, gy - H * 0.55); ctx.stroke();
    for (let i = 0; i < 7; i++) { const y = gy - H * 0.03 - i * H * 0.075; ctx.beginPath(); ctx.moveTo(tx, y); ctx.lineTo(tx + W * 0.04, y - H * 0.04); ctx.stroke(); }
    // Rocket, shaking a little as it fills; rumbles in the countdown.
    const shake = this.phase === 'countdown' ? Math.sin(t * 70) * H * 0.004 : Math.sin(t * 30) * this.pumpAnim * H * 0.006;
    const size = H * 0.42;
    this._drawRocket(ctx, W * 0.5 + shake, gy - H * 0.03 - size * 0.5, size, this.phase === 'countdown' ? 0.5 + Math.random() * 0.4 : 0);
    // Fuel hose from the tank on the ground
    ctx.strokeStyle = '#f97316'; ctx.lineWidth = 10; ctx.lineCap = 'round';
    ctx.beginPath(); ctx.moveTo(W * 0.24, gy - H * 0.06); ctx.quadraticCurveTo(W * 0.34, gy + H * 0.02, W * 0.46, gy - H * 0.14); ctx.stroke();
    // A fuel blob travelling up the hose on each pump
    if (this.pumpAnim > 0) {
      const k = 1 - this.pumpAnim;
      const x = W * 0.24 + (W * 0.22) * k, y = gy - H * 0.06 + Math.sin(k * Math.PI) * H * 0.05 - H * 0.08 * k;
      ctx.fillStyle = '#fde047';
      ctx.beginPath(); ctx.arc(x, y, 12, 0, Math.PI * 2); ctx.fill();
    }
    // Pump station
    ctx.fillStyle = '#ef4444';
    this._rr(ctx, W * 0.17, gy - H * 0.2, W * 0.08, H * 0.2, 14); ctx.fill();
    ctx.fillStyle = '#fff';
    this._rr(ctx, W * 0.18, gy - H * 0.18, W * 0.06, H * 0.08, 8); ctx.fill();
    ctx.fillStyle = '#fde047';
    const fh = H * 0.07 * this.fuel;
    ctx.fillRect(W * 0.185, gy - H * 0.105 - fh, W * 0.05, fh);
    // Big arrows showing the move: hands up!
    if (this.phase === 'pump') {
      const up = this.armsUp;
      ctx.save();
      ctx.globalAlpha = 0.85;
      ctx.fillStyle = up ? '#4ade80' : '#fff';
      for (const x of [W * 0.82, W * 0.92]) {
        const y = H * 0.42 + (up ? -1 : Math.sin(t * 5)) * H * 0.03;
        ctx.beginPath();
        ctx.moveTo(x, y - H * 0.09); ctx.lineTo(x - W * 0.03, y - H * 0.03); ctx.lineTo(x - W * 0.012, y - H * 0.03);
        ctx.lineTo(x - W * 0.012, y + H * 0.06); ctx.lineTo(x + W * 0.012, y + H * 0.06); ctx.lineTo(x + W * 0.012, y - H * 0.03); ctx.lineTo(x + W * 0.03, y - H * 0.03);
        ctx.closePath(); ctx.fill();
      }
      ctx.restore();
    }
  },

  _drawFlight(ctx, W, H) {
    const t = this.time;
    for (const o of this.objs) {
      const x = o.x * W, y = o.y * H, r = o.r * H;
      if (o.kind === 'star') {
        ctx.save();
        ctx.translate(x, y); ctx.rotate(Math.sin(t * 3 + o.x * 9) * 0.3); ctx.scale(r, r);
        ctx.fillStyle = '#fde047'; ctx.shadowColor = '#fbbf24'; ctx.shadowBlur = 20;
        ctx.fill(STAR_PATH);
        ctx.restore();
      } else if (o.kind === 'cloud') {
        ctx.fillStyle = o.hit ? 'rgba(255,255,255,0.5)' : 'rgba(255,255,255,0.95)';
        for (const [dx, dy, k] of [[-0.6, 0.15, 0.6], [0, -0.1, 0.8], [0.6, 0.15, 0.6], [0, 0.25, 0.6]]) {
          ctx.beginPath(); ctx.arc(x + dx * r, y + dy * r, k * r, 0, Math.PI * 2); ctx.fill();
        }
      } else {
        ctx.save();
        ctx.translate(x, y); ctx.rotate(o.rot * 0.5);
        ctx.globalAlpha = o.hit ? 0.5 : 1;
        ctx.fillStyle = '#78716c';
        ctx.beginPath();
        for (let i = 0; i < 9; i++) { const a = (i / 9) * Math.PI * 2, rr = r * (0.8 + 0.2 * Math.sin(i * 2.7)); ctx.lineTo(Math.cos(a) * rr, Math.sin(a) * rr); }
        ctx.closePath(); ctx.fill();
        ctx.fillStyle = '#57534e';
        ctx.beginPath(); ctx.arc(-r * 0.25, -r * 0.2, r * 0.22, 0, Math.PI * 2); ctx.fill();
        ctx.beginPath(); ctx.arc(r * 0.3, r * 0.25, r * 0.15, 0, Math.PI * 2); ctx.fill();
        ctx.restore();
      }
    }
    // The planet appears at the top as you get close.
    if (this.progress > 0.7) {
      const k = (this.progress - 0.7) / 0.3;
      this._drawPlanet(ctx, W * 0.5, -H * 0.5 + k * H * 0.35, H * (0.2 + k * 0.2));
    }
    const wob = Math.sin(t * 25) * this.wob * 0.25;
    const tilt = (this.rx - 0.5) * 0.6;
    this._drawRocket(ctx, this.rx * W, H * 0.62, H * 0.22, this.fuel > 0 ? 1 : 0.25, tilt + wob);
  },

  _drawLanding(ctx, W, H) {
    const k = this._landY();
    // Planet ground rises to meet the rocket.
    const p = this.planet;
    const gy = H * 0.88;
    const g = ctx.createLinearGradient(0, gy, 0, H);
    g.addColorStop(0, p.ground); g.addColorStop(1, p.b);
    ctx.fillStyle = g;
    ctx.beginPath(); ctx.moveTo(0, gy);
    for (let x = 0; x <= W; x += W / 12) ctx.lineTo(x, gy + Math.sin(x * 0.01) * 10);
    ctx.lineTo(W, H); ctx.lineTo(0, H); ctx.closePath(); ctx.fill();
    ctx.fillStyle = p.crater;
    ctx.globalAlpha = 0.5;
    for (const [cx, cw] of [[0.15, 0.06], [0.78, 0.08], [0.4, 0.04]]) { ctx.beginPath(); ctx.ellipse(cx * W, gy + H * 0.06, cw * W, H * 0.02, 0, 0, Math.PI * 2); ctx.fill(); }
    ctx.globalAlpha = 1;
    // Home planet far away in the sky
    this._drawEarth(ctx, W * 0.85, H * 0.18, H * 0.06);
    const size = H * 0.3;
    const top = H * 0.2, bottom = gy - size * 0.5;
    const y = top + (bottom - top) * k;
    const landed = this.phase !== 'land';
    this._drawRocket(ctx, this.rx * W, y, size, landed ? 0 : 0.45 + Math.sin(this.time * 20) * 0.1, 0);
    if (landed) {
      // Flag
      const fx = this.rx * W + size * 0.45;
      ctx.strokeStyle = '#e5e7eb'; ctx.lineWidth = 5;
      ctx.beginPath(); ctx.moveTo(fx, gy); ctx.lineTo(fx, gy - H * 0.16); ctx.stroke();
      ctx.fillStyle = '#f43f5e';
      const wave = Math.sin(this.time * 5) * 6;
      ctx.beginPath(); ctx.moveTo(fx, gy - H * 0.16); ctx.quadraticCurveTo(fx + 30, gy - H * 0.16 + wave, fx + 60, gy - H * 0.14); ctx.lineTo(fx, gy - H * 0.11); ctx.closePath(); ctx.fill();
    } else {
      // Big "squat" arrows beside the rocket
      ctx.strokeStyle = '#fde047'; ctx.lineWidth = 10; ctx.lineCap = 'round'; ctx.lineJoin = 'round';
      for (const x of [W * 0.2, W * 0.8]) for (let i = 0; i < 2; i++) {
        const yy = H * 0.4 + i * H * 0.07 + Math.sin(this.time * 6) * H * 0.02;
        ctx.beginPath(); ctx.moveTo(x - W * 0.035, yy - H * 0.03); ctx.lineTo(x, yy + H * 0.02); ctx.lineTo(x + W * 0.035, yy - H * 0.03); ctx.stroke();
      }
      // Squats still to do, as dots on the ground
      for (let i = 0; i < this.cfg.squats; i++) {
        ctx.fillStyle = i < this.landSteps ? '#4ade80' : 'rgba(255,255,255,0.35)';
        ctx.beginPath(); ctx.arc(W / 2 + (i - (this.cfg.squats - 1) / 2) * 44, gy + (H - gy) * 0.55, 14, 0, Math.PI * 2); ctx.fill();
      }
    }
  },

  _drawPlanet(ctx, x, y, r) {
    const p = this.planet;
    if (p.ring) { ctx.strokeStyle = 'rgba(253,230,138,0.7)'; ctx.lineWidth = r * 0.12; ctx.beginPath(); ctx.ellipse(x, y, r * 1.7, r * 0.4, -0.2, Math.PI, Math.PI * 2); ctx.stroke(); }
    const g = ctx.createRadialGradient(x - r * 0.4, y - r * 0.4, r * 0.1, x, y, r);
    g.addColorStop(0, p.a); g.addColorStop(1, p.b);
    ctx.fillStyle = g;
    ctx.beginPath(); ctx.arc(x, y, r, 0, Math.PI * 2); ctx.fill();
    ctx.fillStyle = p.crater; ctx.globalAlpha = 0.4;
    for (const [dx, dy, k] of [[-0.3, 0.2, 0.18], [0.35, -0.1, 0.12], [0.1, 0.5, 0.1]]) { ctx.beginPath(); ctx.arc(x + dx * r, y + dy * r, k * r, 0, Math.PI * 2); ctx.fill(); }
    ctx.globalAlpha = 1;
    if (p.ring) { ctx.strokeStyle = 'rgba(253,230,138,0.85)'; ctx.lineWidth = r * 0.12; ctx.beginPath(); ctx.ellipse(x, y, r * 1.7, r * 0.4, -0.2, 0, Math.PI); ctx.stroke(); }
  },

  _drawEarth(ctx, x, y, r) {
    ctx.fillStyle = '#3b82f6';
    ctx.beginPath(); ctx.arc(x, y, r, 0, Math.PI * 2); ctx.fill();
    ctx.fillStyle = '#4ade80';
    ctx.beginPath(); ctx.ellipse(x - r * 0.3, y - r * 0.2, r * 0.35, r * 0.25, 0.5, 0, Math.PI * 2); ctx.fill();
    ctx.beginPath(); ctx.ellipse(x + r * 0.35, y + r * 0.3, r * 0.25, r * 0.2, -0.3, 0, Math.PI * 2); ctx.fill();
  },

  // Rocket centred at (x, y), `size` tall, flame strength 0..1, tilt in radians.
  _drawRocket(ctx, x, y, size, flame, tilt = 0) {
    const s = size;
    ctx.save();
    ctx.translate(x, y);
    ctx.rotate(tilt);
    if (flame > 0) {
      const f = flame * (0.8 + Math.random() * 0.3);
      const g = ctx.createLinearGradient(0, s * 0.35, 0, s * (0.35 + 0.45 * f));
      g.addColorStop(0, '#fff7ae'); g.addColorStop(0.4, '#fb923c'); g.addColorStop(1, 'rgba(239,68,68,0)');
      ctx.fillStyle = g;
      ctx.beginPath(); ctx.moveTo(-s * 0.11, s * 0.33); ctx.quadraticCurveTo(0, s * (0.35 + 0.6 * f), s * 0.11, s * 0.33); ctx.closePath(); ctx.fill();
    }
    // Fins
    ctx.fillStyle = '#ef4444';
    ctx.beginPath(); ctx.moveTo(-s * 0.12, s * 0.05); ctx.lineTo(-s * 0.27, s * 0.38); ctx.lineTo(-s * 0.1, s * 0.3); ctx.closePath(); ctx.fill();
    ctx.beginPath(); ctx.moveTo(s * 0.12, s * 0.05); ctx.lineTo(s * 0.27, s * 0.38); ctx.lineTo(s * 0.1, s * 0.3); ctx.closePath(); ctx.fill();
    // Body
    const g = ctx.createLinearGradient(-s * 0.14, 0, s * 0.14, 0);
    g.addColorStop(0, '#cbd5e1'); g.addColorStop(0.4, '#ffffff'); g.addColorStop(1, '#94a3b8');
    ctx.fillStyle = g;
    ctx.beginPath();
    ctx.moveTo(0, -s * 0.5);
    ctx.bezierCurveTo(s * 0.2, -s * 0.3, s * 0.15, s * 0.2, s * 0.11, s * 0.34);
    ctx.lineTo(-s * 0.11, s * 0.34);
    ctx.bezierCurveTo(-s * 0.15, s * 0.2, -s * 0.2, -s * 0.3, 0, -s * 0.5);
    ctx.fill();
    // Nose cone
    ctx.fillStyle = '#ef4444';
    ctx.beginPath(); ctx.moveTo(0, -s * 0.5); ctx.bezierCurveTo(s * 0.1, -s * 0.42, s * 0.13, -s * 0.36, s * 0.14, -s * 0.3); ctx.lineTo(-s * 0.14, -s * 0.3); ctx.bezierCurveTo(-s * 0.13, -s * 0.36, -s * 0.1, -s * 0.42, 0, -s * 0.5); ctx.fill();
    // Window
    ctx.fillStyle = '#475569';
    ctx.beginPath(); ctx.arc(0, -s * 0.1, s * 0.075, 0, Math.PI * 2); ctx.fill();
    ctx.fillStyle = '#7dd3fc';
    ctx.beginPath(); ctx.arc(0, -s * 0.1, s * 0.058, 0, Math.PI * 2); ctx.fill();
    ctx.fillStyle = 'rgba(255,255,255,0.8)';
    ctx.beginPath(); ctx.arc(-s * 0.02, -s * 0.12, s * 0.018, 0, Math.PI * 2); ctx.fill();
    // Stripe
    ctx.fillStyle = '#38bdf8';
    ctx.fillRect(-s * 0.15, s * 0.1, s * 0.3, s * 0.04);
    ctx.restore();
  },

  _drawHud(ctx, W, H) {
    ctx.save();
    // Stars caught (top left)
    if (this.phase !== 'pump' && this.phase !== 'countdown') {
      const r = H / 30;
      ctx.save(); ctx.translate(28 + r, 26 + r); ctx.scale(r, r); ctx.fillStyle = '#fde047'; ctx.fill(STAR_PATH); ctx.restore();
      ctx.font = `800 ${H / 13}px ui-rounded, system-ui, sans-serif`;
      ctx.fillStyle = '#fff'; ctx.textBaseline = 'top'; ctx.shadowColor = 'rgba(0,0,0,0.5)'; ctx.shadowBlur = 8;
      ctx.fillText(String(this.stars), 28 + r * 2.6, 20);
      ctx.shadowBlur = 0;
    }
    // Fuel gauge (left edge)
    const gx = 28, gw = Math.max(26, W * 0.025), gh = H * 0.45, gy = H * 0.3;
    ctx.fillStyle = 'rgba(15,23,42,0.6)';
    this._rr(ctx, gx - 6, gy - 6, gw + 12, gh + 12, 14); ctx.fill();
    const low = this.fuel < 0.2 && this.phase === 'fly';
    ctx.fillStyle = low ? (Math.sin(this.time * 10) > 0 ? '#f87171' : '#fb923c') : '#fde047';
    const fh = gh * this.fuel;
    this._rr(ctx, gx, gy + gh - fh, gw, Math.max(fh, 1), 8); ctx.fill();
    ctx.fillStyle = '#fff';
    ctx.font = `800 ${H / 30}px ui-rounded, system-ui, sans-serif`;
    ctx.textAlign = 'center'; ctx.textBaseline = 'top';
    ctx.fillText('FUEL', gx + gw / 2, gy + gh + 12);
    if (this.phase === 'pump') {
      ctx.font = `800 ${H / 16}px ui-rounded, system-ui, sans-serif`;
      ctx.fillText(`${this.pumps} / ${this.cfg.pumps}`, W / 2, 22);
    }
    // Trip progress (right edge): from home to the planet.
    if (this.phase === 'fly') {
      const px = W - 46, py0 = H * 0.25, py1 = H * 0.7;
      ctx.strokeStyle = 'rgba(255,255,255,0.4)'; ctx.lineWidth = 6; ctx.setLineDash([8, 10]);
      ctx.beginPath(); ctx.moveTo(px, py1); ctx.lineTo(px, py0); ctx.stroke(); ctx.setLineDash([]);
      this._drawEarth(ctx, px, py1 + 18, 14);
      this._drawPlanet(ctx, px, py0 - 18, 14);
      this._drawRocket(ctx, px, py1 - (py1 - py0) * this.progress, 40, 0, 0);
    }
    ctx.restore();
  },

  // Small mirrored camera picture, bottom right, so players can see their jumping jacks.
  _drawSelfView(ctx, input) {
    const video = this.engine.video;
    if (['off', 'silhouette'].includes(settings.feed) || this.engine.sim || !video || video.readyState < 2 || !input.view?.box) return;
    const { W, H } = input;
    const k = 0.2, w = W * k, h = H * k, x = W - w - 16, y = H - h - 16;
    ctx.save();
    ctx.beginPath(); ctx.roundRect(x, y, w, h, 16); ctx.clip();
    ctx.translate(x, y); ctx.scale(k, k);
    input.view.drawFeed(ctx, video);
    ctx.restore();
    ctx.strokeStyle = this.armsUp ? '#4ade80' : 'rgba(255,255,255,0.85)';
    ctx.lineWidth = 5;
    ctx.beginPath(); ctx.roundRect(x, y, w, h, 16); ctx.stroke();
  },

  _rr(ctx, x, y, w, h, r) {
    ctx.beginPath(); ctx.roundRect(x, y, w, h, r);
  },
};

// Blend two #rrggbb colours.
function mix(a, b, k) {
  const pa = [1, 3, 5].map((i) => parseInt(a.slice(i, i + 2), 16));
  const pb = [1, 3, 5].map((i) => parseInt(b.slice(i, i + 2), 16));
  return `rgb(${pa.map((v, i) => Math.round(v + (pb[i] - v) * k)).join(',')})`;
}
