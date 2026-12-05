// Shape Gate: walls roll toward you, each with a body-shaped hole cut in it. Make the shape with
// your body before the wall arrives and you pass straight through. Shapes: T, reach up tall, Y,
// star (legs wide), strong arms, one arm up one out, flamingo (one knee up), squat low, side lean,
// and jump-through gates. The hole is drawn around where you stand, so you see yourself through it.
// Matching is by limb direction (engine/poses.js), plus squat / jump / lean signals. Leg checks are
// skipped when the camera can't see your legs. One-sided shapes count on either side.
// No-fail: little kids' walls stop and wait at the gate until you make the shape; in normal mode a
// wall waits a moment, then bumps softly ("boing") and rolls on, with no point.
// Little-kids mode: 8 easy shapes, slower walls, wider tolerance. Normal: 15 gates, walls speed up.
// ?sim=1: M makes the simulated body "match" the current shape (the sim can't do every pose).

import { say } from '../../engine/voice.js';
import { LIMBS, limbAngle } from '../../engine/poses.js';
import { LM } from '../../engine/skeleton.js';
import { qualifies, saveResult, topScores } from '../../engine/storage.js';

const ID = 'shape-gate';
const MODES = {
  normal: { gates: 15, approach: [5.0, 3.2], tol: 32, hold: 0.3, grace: 1.4, wait: false, stars: [8, 12] },
  kid: { gates: 8, approach: [6.5, 6.0], tol: 42, hold: 0.25, grace: 0, wait: true, stars: [0, 0] },
};

// Arm directions in screen terms (0° = screen right, 90° = up), "left" = screen left (mirror view).
// up/fore = upper arm / forearm angle.
const A = (up, fore = up) => ({ up, fore });
const SHAPES = [
  { id: 't', say: 'Arms out wide, like a T!', short: 'Make a T', arms: { left: A(180), right: A(0) }, kid: true },
  { id: 'tall', say: 'Reach up high, really tall!', short: 'Reach up tall', arms: { left: A(95), right: A(85) }, kid: true },
  { id: 'star', say: 'Make a big star! Arms up and out, feet wide apart!', short: 'Big star', arms: { left: A(145), right: A(35) }, legs: 'apart', kid: true },
  { id: 'strong', say: 'Show your strong arms!', short: 'Strong arms', arms: { left: A(180, 90), right: A(0, 90) }, kid: true },
  { id: 'squat', say: 'Squat down low, arms out!', short: 'Squat low', arms: { left: A(180), right: A(0) }, squat: true, kid: true },
  { id: 'jump', say: 'Jump through! Jump up high!', short: 'Jump!', arms: { left: A(110), right: A(70) }, jump: true, kid: true },
  { id: 'flamingo', say: 'Arms out, and lift one knee up, like a flamingo!', short: 'Flamingo', arms: { left: A(180), right: A(0) }, legs: 'kneeUpL', mirror: true, kid: true },
  { id: 'y', say: 'Make a Y! Arms up and out!', short: 'Make a Y', arms: { left: A(130), right: A(50) } },
  { id: 'L', say: 'One arm up high, one arm out to the side!', short: 'One up, one out', arms: { left: A(90), right: A(0) }, mirror: true },
  { id: 'lean', say: 'Lean over to the side, with one arm over your head!', short: 'Side lean', arms: { left: A(70, 20) }, lean: 1, mirror: true },
  { id: 'starJump', say: 'Star jump! Jump with your arms and legs out!', short: 'Star jump', arms: { left: A(145), right: A(35) }, jump: true },
  { id: 'squatUp', say: 'Squat down low, and reach your arms up!', short: 'Squat, arms up', arms: { left: A(95), right: A(85) }, squat: true },
];
const PRAISE = ['Whoosh! You fit!', 'Perfect shape!', 'Through the gate!', 'Wow, great shape!', 'You did it!'];
const ONES = ['zero', 'one', 'two', 'three', 'four', 'five', 'six', 'seven', 'eight', 'nine', 'ten', 'eleven',
  'twelve', 'thirteen', 'fourteen', 'fifteen'];
const words = (n) => ONES[n] ?? String(n);
const pick = (a) => a[Math.floor(Math.random() * a.length)];
const rnd = (a, b) => a + Math.random() * (b - a);
const diff = (a, b) => { const d = Math.abs(a - b) % 360; return d > 180 ? 360 - d : d; };
const flipAng = (a) => (540 - a) % 360; // mirror left/right

// The other-side version of a one-sided shape.
function mirrored(s) {
  const arms = {};
  for (const [side, a] of Object.entries(s.arms)) arms[side === 'left' ? 'right' : 'left'] = A(flipAng(a.up), flipAng(a.fore));
  return { ...s, arms, lean: s.lean ? -s.lean : s.lean, legs: s.legs === 'kneeUpL' ? 'kneeUpR' : s.legs, flipped: true };
}

const STYLE = `
.sg-results { position: fixed; inset: 0; display: grid; place-items: center; background: rgba(6,10,24,0.55); text-align: center; }
.sg-card { background: rgba(240,246,255,0.97); color: #13203d; border-radius: 36px; padding: 28px 48px; border: 8px solid #a78bfa;
  box-shadow: 0 20px 50px rgba(0,0,0,.4); }
.sg-card h2 { font-size: 52px; margin: 0; }
.sg-count { font-size: min(14vh, 110px); font-weight: 800; line-height: 1.05; }
.sg-stars { display: flex; justify-content: center; gap: 14px; margin: 6px 0; }
.sg-stars svg { width: 72px; height: 72px; fill: #a78bfa; }
.sg-stars .off { opacity: .18; }
.sg-sub { font-size: 26px; color: #4b5a7c; margin-bottom: 18px; }
.sg-sub.best { color: #7c3aed; font-weight: 800; }
.sg-card .ma-menu { display: flex; gap: 18px; justify-content: center; flex-wrap: wrap; }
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
  src.buffer = noiseBuf; f.type = 'bandpass'; f.Q.value = o.q || 1;
  f.frequency.setValueAtTime(o.freq || 800, t);
  if (o.slide) f.frequency.exponentialRampToValueAtTime(o.slide, t + d);
  g.gain.setValueAtTime(0.0001, t); g.gain.exponentialRampToValueAtTime(o.vol || 0.12, t + d * 0.3); g.gain.exponentialRampToValueAtTime(0.0001, t + d);
  src.connect(f); f.connect(g); g.connect(a.destination);
  src.start(t); src.stop(t + d + 0.02);
}
const sfx = {
  whoosh: () => { noise(0.5, { freq: 400, slide: 2400, q: 0.8, vol: 0.18 }); [784, 988, 1319].forEach((f, i) => tone(f, 0.18, { type: 'triangle', vol: 0.08, delay: 0.1 + i * 0.07 })); },
  boing: () => { tone(220, 0.35, { type: 'triangle', slide: 420, vol: 0.14 }); tone(330, 0.3, { type: 'sine', slide: 160, vol: 0.08, delay: 0.12 }); },
  ready: () => tone(660, 0.12, { type: 'triangle', vol: 0.07 }),
  match: () => tone(1047, 0.1, { type: 'triangle', vol: 0.06 }),
  yay: () => [523, 659, 784, 1047, 784, 1047].forEach((f, i) => tone(f, 0.26, { type: 'triangle', vol: 0.11, delay: i * 0.11 })),
};

export const shapeGate = {
  title: 'Shape Gate',
  drawsHands: false,

  start(engine) {
    this.engine = engine;
    if (!document.querySelector('style[data-sg]')) {
      const s = document.createElement('style');
      s.dataset.sg = '';
      s.textContent = STYLE;
      document.head.appendChild(s);
    }
    this.wallCanvas = document.createElement('canvas');
    this.wctx = this.wallCanvas.getContext('2d');
    this._buildUI();
    this._onKey = (e) => {
      if (e.key.toLowerCase() === 'm' && this.engine.sim) this.simMatch = e.type === 'keydown';
      if (e.key === ' ' && e.type === 'keydown' && !this.engine.sim) this.tapJump = this.time;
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

  onPause() { this.engine.ui.prompt(null); },
  onResume() { if (this.gate && this.phase === 'play') this.engine.ui.prompt(this.gate.shape.short, { speak: false }); },

  reset() {
    this.kid = !!this.engine.input?.kidMode;
    this.cfg = this.kid ? MODES.kid : MODES.normal;
    this.time = 0;
    this.phase = 'ready';
    this.readyT = 0;
    this.passed = 0;
    this.count = 0;
    this.gate = null;
    this.gapT = 0;
    this.parts = [];
    this.order = this._order();
    this.anchor = null;
    this.jumpAt = -9;
    this.tapJump = -9;
    this.lastHint = null;
    this.hintSaid = -9;
    this.banner = null; this.bannerT = 0;
    this.shake = 0;
    this.endAt = 0;
    this.resultsEl.classList.add('ma-hidden');
    this.engine.ui.prompt('Make the shape, and go through the wall!', { speak: false });
    say('Here come the walls! Make the same shape as the hole, and go right through!', { force: true });
  },

  // A shuffled run of shapes with no repeats in a row; every gate is different until all have been used.
  _order() {
    const pool = SHAPES.filter((s) => !this.kid || s.kid);
    const out = [];
    while (out.length < this.cfg.gates) {
      const bag = [...pool].sort(() => Math.random() - 0.5);
      if (out.length && bag[0].id === out[out.length - 1].id) bag.push(bag.shift());
      out.push(...bag);
    }
    // Start gentle: a T first, then reach up tall.
    const first = ['t', 'tall'];
    for (let i = 0; i < first.length; i++) {
      const j = out.findIndex((s, k) => k >= i && s.id === first[i]);
      if (j > -1) [out[i], out[j]] = [out[j], out[i]];
    }
    return out.slice(0, this.cfg.gates);
  },

  _newGate() {
    const shape = this.order[this.count];
    const k = this.cfg.gates > 1 ? this.count / (this.cfg.gates - 1) : 0;
    const [slow, fast] = this.cfg.approach;
    this.gate = { shape, z: 1, approach: slow + (fast - slow) * k, state: 'coming', holdT: 0, missT: 0, waitT: 0, fade: 1, match: null, shown: shape };
    this.count++;
    this.lastHint = null;
    this.engine.ui.prompt(shape.short, { speak: false });
    say(shape.say, { force: true });
    sfx.ready();
  },

  // ---------- update ----------
  update(dt, input) {
    this.time += dt;
    const { W, H, signals } = input;
    this.W = W; this.H = H;
    this.bannerT -= dt;
    this.shake = Math.max(0, this.shake - dt);
    if (input.events?.includes('jump')) this.jumpAt = this.time;
    if (this.tapJump > this.jumpAt) this.jumpAt = this.tapJump; // Space also jumps (not in ?sim=1, where J does)
    this._track(input);
    this._updateParts(dt);

    if (this.phase === 'ready') {
      this.readyT += dt;
      if (this.readyT > 4.2) { this.phase = 'play'; this._newGate(); }
      return;
    }
    if (this.phase === 'over') {
      if (this.endAt && this.time > this.endAt) { this.endAt = 0; this._showResults(); }
      return;
    }

    const g = this.gate;
    if (!g) {
      this.gapT -= dt;
      if (this.gapT <= 0) {
        if (this.count >= this.cfg.gates) this._end();
        else this._newGate();
      }
      return;
    }

    // Does the body make the shape (either side, for one-sided shapes)?
    const m = this._match(g.shape, input);
    const mm = g.shape.mirror ? this._match(mirrored(g.shape), input) : null;
    const best = mm && mm.score > m.score ? mm : m;
    g.match = best;
    g.shown = best === mm ? mirrored(g.shape) : g.shape;
    const ok = best.ok || this.simMatch;
    if (ok) { if (g.holdT === 0) sfx.match(); g.holdT += dt; g.missT = 0; }
    else if ((g.missT += dt) > 0.15) g.holdT = 0;
    const isJump = g.shape.jump;
    const fits = isJump ? this.time - this.jumpAt < 0.8 || this.simMatch : g.holdT >= this.cfg.hold;

    if (g.state === 'coming') {
      g.z -= dt / g.approach;
      if (g.z < (isJump ? 0.45 : 0.3) && fits) this._pass();
      else if (g.z <= 0) { g.z = 0; g.state = 'waiting'; }
    } else if (g.state === 'waiting') {
      g.waitT += dt;
      if (fits) this._pass();
      else if (!this.cfg.wait && g.waitT > this.cfg.grace) this._bonk();
    } else if (g.state === 'pass' || g.state === 'bonk') {
      g.z -= dt * (g.state === 'pass' ? 1.6 : 1.0);
      g.fade -= dt * 2.2;
      if (g.fade <= 0) { this.gate = null; this.gapT = this.kid ? 1.2 : 0.7; }
    }

    // Hints for the part that isn't right yet, once the wall is close.
    if ((g.state === 'coming' && g.z < 0.55) || g.state === 'waiting') {
      const hint = isJump ? 'Jump!' : !ok ? best.hint : null;
      if (hint && hint !== this.lastHint && this.time - this.hintSaid > 2.2) {
        this.lastHint = hint;
        this.hintSaid = this.time;
        this.engine.ui.prompt(hint, { speak: false });
        say(hint, { force: true });
      }
      // Little kids waiting a long time: say the whole shape again.
      if (g.state === 'waiting' && this.cfg.wait && g.waitT > 6 && this.time - this.hintSaid > 6) {
        this.hintSaid = this.time;
        say(g.shape.say, { force: true });
      }
    }
  },

  // Follow the player's position: the hole is cut around where they stand.
  _track(input) {
    const p = input.player;
    const m = p?.present ? p.metrics : null;
    const { W, H } = this;
    let target = null;
    if (m?.shoulderMid && input.view?.box) {
      const s = input.view.toScreen(m.shoulderMid);
      const u = (m.shoulderWidth || m.scale) * (W / input.view.box.w);
      target = { x: s.x, y: s.y, u: Math.max(H * 0.08, Math.min(u, H * 0.3)) };
    }
    if (!target) target = this.anchor || { x: W / 2, y: H * 0.38, u: H * 0.16 };
    if (!this.anchor) { this.anchor = { ...target }; return; }
    const k = Math.min(1, input.dt * 6);
    this.anchor.x += (target.x - this.anchor.x) * k;
    this.anchor.u += (target.u - this.anchor.u) * k * 0.5;
    // Height: only follow while standing normally, so squats and jumps don't drag the hole along.
    if (Math.abs(input.signals?.height ?? 0) < 0.15) this.anchor.y += (target.y - this.anchor.y) * k;
  },

  // Check every part of a shape against the body. Returns { ok, score, parts: {name: bool|null}, hint }.
  _match(s, input) {
    const lm = input.player?.present ? input.player.lm : null;
    const sig = input.signals;
    const tol = s.tol ?? this.cfg.tol;
    const parts = {};
    let hint = null;
    const fail = (name, h) => { parts[name] = false; hint = hint || h; };
    if (!lm) return { ok: false, score: 0, parts, hint: 'Step back where the camera can see you!' };

    for (const side of ['left', 'right']) {
      const want = s.arms[side];
      if (!want) continue;
      const up = limbAngle(lm, LIMBS[side + 'UpperArm']), fore = limbAngle(lm, LIMBS[side + 'Forearm']);
      if (up === null || fore === null) { fail(side + 'Arm', 'Keep your arms where the camera can see them!'); continue; }
      const good = diff(up, want.up) <= tol && diff(fore, want.fore) <= tol;
      if (good) parts[side + 'Arm'] = true;
      else fail(side + 'Arm', this._armHint(want));
    }
    const vis = (i) => lm[i] && lm[i].v > 0.5;
    const shoulderW = Math.hypot(lm[LM.leftShoulder].x - lm[LM.rightShoulder].x, lm[LM.leftShoulder].y - lm[LM.rightShoulder].y);
    if (s.legs === 'apart') {
      if (vis(LM.leftAnkle) && vis(LM.rightAnkle)) {
        if (Math.abs(lm[LM.leftAnkle].x - lm[LM.rightAnkle].x) > shoulderW * 1.45) parts.legs = true;
        else fail('legs', 'Feet wide apart!');
      } else parts.legs = null; // can't see the legs: don't ask for them
    }
    if (s.legs === 'kneeUpL' || s.legs === 'kneeUpR') {
      const L = s.legs === 'kneeUpL';
      const hip = lm[L ? LM.leftHip : LM.rightHip], knee = lm[L ? LM.leftKnee : LM.rightKnee];
      const otherHip = lm[L ? LM.rightHip : LM.leftHip], otherKnee = lm[L ? LM.rightKnee : LM.leftKnee];
      if (hip.v > 0.5 && knee.v > 0.5 && otherKnee.v > 0.5) {
        // A raised knee comes up close to hip height; the standing knee stays low.
        const up = (knee.y - hip.y) < shoulderW * 0.75 && (otherKnee.y - otherHip.y) > (knee.y - hip.y) + shoulderW * 0.35;
        if (up) parts.legs = true;
        else fail('legs', 'Lift your knee up high!');
      } else parts.legs = null;
    }
    if (s.squat) {
      if (sig.squatting || sig.height < -0.3) parts.squat = true;
      else fail('squat', 'Squat down low!');
    }
    if (s.lean) {
      if (sig.lean * s.lean > 0.35) parts.lean = true;
      else fail('lean', 'Lean over to the side!');
    }
    const vals = Object.values(parts).filter((v) => v !== null);
    const score = vals.length ? vals.filter(Boolean).length / vals.length : 0;
    return { ok: vals.every(Boolean), score, parts, hint };
  },

  _armHint(want) {
    const u = want.up, f = want.fore;
    if (diff(u, f) > 45) return 'Bend your arms up, strong!';
    if (diff(u, 90) < 25) return 'Reach up high!';
    if (diff(u, 0) < 25 || diff(u, 180) < 25) return 'Arms straight out to the side!';
    return 'Arms up and out!';
  },

  _pass() {
    const g = this.gate;
    g.state = 'pass';
    this.passed++;
    sfx.whoosh();
    const a = this.anchor;
    for (let i = 0; i < 40; i++) {
      const ang = rnd(0, Math.PI * 2), sp = rnd(0.3, 0.9) * this.H;
      this.parts.push({ x: a.x, y: a.y + a.u * 0.6, vx: Math.cos(ang) * sp, vy: Math.sin(ang) * sp, life: rnd(0.5, 1), t: 0, col: pick(['#c4b5fd', '#fde68a', '#a5f3fc', '#fff']), r: rnd(0.006, 0.013) * this.H });
    }
    this.bannerText(this.kid ? words(this.passed) : '+1');
    say(this.kid ? `${pick(PRAISE)} ${words(this.passed)}!` : pick(PRAISE), { force: true });
    this.engine.ui.prompt(null);
  },

  _bonk() {
    const g = this.gate;
    g.state = 'bonk';
    this.shake = 0.5;
    sfx.boing();
    say(pick(['Boing! Nice try!', 'Boing! Next one!', 'Oops, boing! Keep going!']), { force: true });
    this.engine.ui.prompt(null);
  },

  bannerText(t) { this.banner = t; this.bannerT = 1.1; },

  _updateParts(dt) {
    for (const p of this.parts) { p.t += dt; p.x += p.vx * dt; p.y += p.vy * dt; p.vy += this.H * 1.2 * dt; }
    this.parts = this.parts.filter((p) => p.t < p.life);
  },

  _end() {
    this.phase = 'over';
    this.endAt = this.time + 1.8;
    this.engine.ui.prompt(null);
    sfx.yay();
    this.bannerText(this.kid ? 'All done!' : 'Finished!');
    say(this.kid ? `All done! You made ${words(this.passed)} shapes!` : `Finished! You fit through ${words(this.passed)} gates!`, { force: true });
  },

  // ---------- results ----------
  _buildUI() {
    const el = document.createElement('div');
    el.className = 'sg-results ma-hidden';
    el.innerHTML = `
      <div class="sg-card">
        <h2></h2>
        <div class="sg-count"></div>
        <div class="sg-stars"></div>
        <div class="sg-sub"></div>
        <div class="ma-menu">
          <button class="ma-btn ma-primary" data-hover data-say="Play again" data-act="again"><span>Play again</span></button>
          ${this.engine.hasMenu ? '<button class="ma-btn" data-hover data-say="Main menu" data-act="home"><span>Main menu</span></button>' : ''}
        </div>
      </div>`;
    el.querySelector('[data-act="again"]').addEventListener('click', () => this.reset());
    el.querySelector('[data-act="home"]')?.addEventListener('click', () => this.engine.toMenu());
    this.engine.ui.gameLayer.appendChild(el);
    this.resultsEl = el;
  },

  _showResults() {
    const el = this.resultsEl;
    const n = this.passed;
    const [two, three] = this.cfg.stars;
    const stars = this.kid ? 3 : n >= three ? 3 : n >= two ? 2 : 1;
    el.querySelector('h2').textContent = this.kid ? 'All done!' : 'Finished!';
    el.querySelector('.sg-count').textContent = this.kid ? n : `${n} / ${this.cfg.gates}`;
    el.querySelector('.sg-stars').innerHTML = [1, 2, 3].map((i) => `<svg class="${i <= stars ? '' : 'off'}" viewBox="-1 -1 2 2"><path d="${STAR_PATH}"/></svg>`).join('');
    const sub = el.querySelector('.sg-sub');
    if (this.kid) {
      sub.textContent = 'shapes made';
      sub.classList.remove('best');
      say('Three stars! Super shapes!', { force: true });
    } else {
      const best = topScores(ID)[0]?.score ?? 0;
      const newBest = n > best;
      if (qualifies(ID, n)) saveResult(ID, { score: n, stars, duration: 0, icon: 'gate' });
      sub.textContent = newBest ? 'New best!' : `Best: ${best}`;
      sub.classList.toggle('best', newBest);
      if (newBest) say('New best!', { force: true });
    }
    el.classList.remove('ma-hidden');
  },

  // ---------- drawing ----------
  render(ctx, input) {
    const { W, H } = input;
    this.W = W; this.H = H;
    if (!this.anchor) this._track(input);
    const a = this.anchor, t = this.time;

    // A floor path running into the distance.
    const vx = a.x, vy = H * 0.3, fy = H * 0.86;
    ctx.save();
    ctx.globalAlpha = 0.35;
    ctx.strokeStyle = '#a78bfa';
    ctx.lineWidth = 2;
    for (let i = -6; i <= 6; i++) { ctx.beginPath(); ctx.moveTo(vx + i * W * 0.012, vy + H * 0.12); ctx.lineTo(vx + i * W * 0.14, H); ctx.stroke(); }
    const scroll = (t * 0.6) % 1;
    for (let i = 0; i < 8; i++) {
      const k = ((i + scroll) / 8) ** 2, y = vy + H * 0.12 + (H - vy - H * 0.12) * k;
      ctx.globalAlpha = 0.08 + k * 0.3;
      ctx.beginPath(); ctx.moveTo(0, y); ctx.lineTo(W, y); ctx.stroke();
    }
    ctx.restore();
    // Where to stand: a glow on the floor.
    const gl = ctx.createRadialGradient(a.x, fy, 0, a.x, fy, a.u * 1.6);
    gl.addColorStop(0, 'rgba(196,181,253,0.55)');
    gl.addColorStop(1, 'rgba(196,181,253,0)');
    ctx.fillStyle = gl;
    ctx.beginPath(); ctx.ellipse(a.x, fy, a.u * 1.6, a.u * 0.35, 0, 0, Math.PI * 2); ctx.fill();

    const g = this.gate;
    if (g) this._drawWall(ctx, g);

    for (const p of this.parts) {
      ctx.globalAlpha = Math.max(0, 1 - p.t / p.life);
      ctx.fillStyle = p.col;
      ctx.beginPath(); ctx.arc(p.x, p.y, p.r, 0, Math.PI * 2); ctx.fill();
    }
    ctx.globalAlpha = 1;
    this.engine.drawHands(ctx);
    this._drawHud(ctx, W, H);
  },

  // Body-shape geometry in units of shoulder width u, from the shoulder midpoint (x, y).
  _figure(s, x, y, u) {
    const lift = s.squat ? 0.75 : s.jump ? -0.45 : 0;
    const sy = y + lift * u;
    const lean = (s.lean || 0) * 0.32; // radians, tilting the upper body about the hips
    const hip = { x, y: sy + 1.3 * u };
    const rot = (px, py) => {
      const dx = px - hip.x, dy = py - hip.y, c = Math.cos(lean), sn = Math.sin(lean);
      return { x: hip.x + dx * c - dy * sn, y: hip.y + dx * sn + dy * c };
    };
    const sh = { left: rot(x - 0.5 * u, sy), right: rot(x + 0.5 * u, sy) };
    const head = rot(x, sy - 0.78 * u);
    const L = 0.78 * u;
    const dir = (deg) => ({ x: Math.cos((deg * Math.PI) / 180), y: -Math.sin((deg * Math.PI) / 180) });
    const arms = {};
    for (const side of ['left', 'right']) {
      const want = s.arms[side] || A(side === 'left' ? 250 : 290);
      const d1 = dir(want.up), d2 = dir(want.fore);
      const el = { x: sh[side].x + d1.x * L, y: sh[side].y + d1.y * L };
      arms[side] = [sh[side], el, { x: el.x + d2.x * L, y: el.y + d2.y * L }];
    }
    const legs = {};
    for (const side of ['left', 'right']) {
      const sx = side === 'left' ? -1 : 1;
      const h = { x: hip.x + sx * 0.32 * u, y: hip.y };
      let thigh = 270 + sx * 6, shin = 270;
      if (s.legs === 'apart') { thigh = 270 + sx * 22; shin = 270 + sx * 22; }
      if (s.squat) { thigh = 270 + sx * 55; shin = 270 - sx * 10; }
      if (s.jump) { thigh = 270 + sx * (s.legs === 'apart' || s.id === 'starJump' ? 25 : 12); shin = 270 - sx * 15; }
      if ((s.legs === 'kneeUpL' && side === 'left') || (s.legs === 'kneeUpR' && side === 'right')) { thigh = side === 'left' ? 200 : 340; shin = 270; }
      const d1 = dir(thigh), d2 = dir(shin), LL = 0.9 * u;
      const k = { x: h.x + d1.x * LL, y: h.y + d1.y * LL };
      legs[side] = [h, k, { x: k.x + d2.x * LL, y: k.y + d2.y * LL }];
    }
    return { sh, head, hip, arms, legs, u };
  },

  _strokeFigure(ctx, f, width, colorOf = () => null) {
    const line = (pts, col) => {
      if (col) ctx.strokeStyle = col;
      ctx.beginPath();
      ctx.moveTo(pts[0].x, pts[0].y);
      for (const p of pts.slice(1)) ctx.lineTo(p.x, p.y);
      ctx.stroke();
    };
    ctx.lineCap = 'round';
    ctx.lineJoin = 'round';
    ctx.lineWidth = width;
    // Torso
    line([f.sh.left, f.sh.right, { x: f.hip.x + 0.3 * f.u, y: f.hip.y }, { x: f.hip.x - 0.3 * f.u, y: f.hip.y }, f.sh.left], colorOf('torso'));
    ctx.lineWidth = width * 1.25;
    line([{ x: (f.sh.left.x + f.sh.right.x) / 2, y: (f.sh.left.y + f.sh.right.y) / 2 + f.u * 0.3 }, { x: f.hip.x, y: f.hip.y - f.u * 0.3 }], colorOf('torso'));
    ctx.lineWidth = width;
    for (const side of ['left', 'right']) line(f.arms[side], colorOf(side + 'Arm'));
    for (const side of ['left', 'right']) line(f.legs[side], colorOf('legs'));
  },

  _drawWall(ctx, g) {
    const { W, H, anchor: a } = this;
    const wc = this.wallCanvas, w = this.wctx;
    if (wc.width !== W || wc.height !== H) { wc.width = W; wc.height = H; this.brick = null; }
    if (!this.brick) this.brick = this._brickPattern(w);

    // Wall with the body-shaped hole, at full size, centred on the player.
    // The camera framing puts your hips near the bottom of the screen, so the hole is sized to fit
    // the whole body (feet included) on screen, lined up with where you stand.
    const s = g.shown;
    const fu = Math.min(a.u, H * 0.18);
    const fy = Math.min(a.y, H * 0.97 - 3.15 * fu);
    const f = this._figure(s, a.x, fy, fu);
    w.globalCompositeOperation = 'source-over';
    w.clearRect(0, 0, W, H);
    w.fillStyle = this.brick;
    w.fillRect(0, 0, W, H);
    w.globalCompositeOperation = 'destination-out';
    w.strokeStyle = '#000';
    w.fillStyle = '#000';
    this._strokeFigure(w, f, fu * 0.62);
    w.beginPath(); w.arc(f.head.x, f.head.y, fu * 0.55, 0, Math.PI * 2); w.fill();
    w.globalCompositeOperation = 'source-over';

    // Perspective: the wall grows from far away, scaled about the player.
    const z = g.z;
    const sc = z >= 0 ? 1 / (1 + 4 * z) : 1 + -z * 5;
    const sh = this.shake > 0 ? Math.sin(this.time * 60) * this.shake * a.u * 0.25 : 0;
    ctx.save();
    ctx.globalAlpha = Math.max(0, Math.min(1, g.fade)) * (z > 0.85 ? (1 - z) / 0.15 : 1) * 0.86;
    ctx.translate(a.x + sh, fy);
    ctx.scale(sc, sc);
    ctx.translate(-a.x, -fy);
    ctx.drawImage(wc, 0, 0);
    // Wall edge, so it reads as a slab when small.
    ctx.strokeStyle = 'rgba(30,16,60,0.9)';
    ctx.lineWidth = 10 / sc;
    ctx.strokeRect(0, 0, W, H);
    ctx.restore();

    // Guide figure: thin lines inside the hole, green where your body already matches.
    ctx.save();
    ctx.globalAlpha = Math.max(0, Math.min(1, g.fade)) * (z > 0.85 ? (1 - z) / 0.15 : 1);
    ctx.translate(a.x + sh, fy);
    ctx.scale(sc, sc);
    ctx.translate(-a.x, -fy);
    const parts = g.match?.parts || {};
    const col = (name) => {
      if (g.state === 'pass') return '#86efac';
      if (name === 'torso') return 'rgba(255,255,255,0.55)';
      return parts[name] === true ? '#86efac' : parts[name] === false ? '#fde68a' : 'rgba(255,255,255,0.75)';
    };
    ctx.shadowColor = 'rgba(0,0,0,0.5)';
    ctx.shadowBlur = 6;
    this._strokeFigure(ctx, f, Math.max(4, fu * 0.09), col);
    ctx.strokeStyle = col('torso');
    ctx.beginPath(); ctx.arc(f.head.x, f.head.y, fu * 0.33, 0, Math.PI * 2); ctx.stroke();
    // Arrows beside the figure: down for squat gates, up for jump gates.
    if (g.shape.squat) this._label(ctx, f.hip.x + fu * 2.3, f.hip.y, parts.squat ? '#86efac' : '#fde68a', 'down', fu);
    if (g.shape.jump) this._label(ctx, f.hip.x + fu * 2.3, f.hip.y, this.time - this.jumpAt < 0.8 ? '#86efac' : '#fde68a', 'up', fu);
    ctx.restore();

    // Hold ring: shows the shape is being held.
    if (!g.shape.jump && g.holdT > 0 && g.state !== 'pass' && g.z < 0.35) {
      const k = Math.min(1, g.holdT / this.cfg.hold);
      ctx.strokeStyle = '#86efac';
      ctx.lineWidth = Math.max(5, a.u * 0.08);
      ctx.beginPath(); ctx.arc(f.head.x, f.head.y, fu * 0.7, -Math.PI / 2, -Math.PI / 2 + k * Math.PI * 2); ctx.stroke();
    }
  },

  // Chevron arrows: down for squat gates, up for jump gates.
  _label(ctx, x, y, color, way, fu) {
    const u = fu * 0.28, d = way === 'down' ? 1 : -1;
    ctx.strokeStyle = color;
    ctx.lineWidth = Math.max(5, u * 0.35);
    for (let i = 0; i < 2; i++) {
      const yy = y + i * u * 0.9 * d + Math.sin(this.time * 6) * u * 0.25 * d;
      ctx.beginPath(); ctx.moveTo(x - u, yy - u * 0.6 * d); ctx.lineTo(x, yy + u * 0.4 * d); ctx.lineTo(x + u, yy - u * 0.6 * d); ctx.stroke();
    }
  },

  _brickPattern(w) {
    const c = document.createElement('canvas'), bw = 120, bh = 50;
    c.width = bw * 2; c.height = bh * 2;
    const x = c.getContext('2d');
    x.fillStyle = '#4c3a8a';
    x.fillRect(0, 0, c.width, c.height);
    const cols = ['#6d56c1', '#7b63cf', '#6248b3', '#7559c9'];
    let i = 0;
    for (let r = 0; r < 2; r++) {
      for (let k = -1; k < 2; k++) {
        const ox = k * bw + (r % 2 ? bw / 2 : 0);
        x.fillStyle = cols[i++ % cols.length];
        x.fillRect(ox + 4, r * bh + 4, bw - 8, bh - 8);
        x.fillStyle = 'rgba(255,255,255,0.12)';
        x.fillRect(ox + 4, r * bh + 4, bw - 8, 6);
      }
    }
    return w.createPattern(c, 'repeat');
  },

  _drawHud(ctx, W, H) {
    ctx.save();
    ctx.textBaseline = 'top';
    ctx.textAlign = 'left';
    ctx.font = `800 ${H / 13}px ui-rounded, system-ui, sans-serif`;
    ctx.shadowColor = 'rgba(0,0,0,0.6)';
    ctx.shadowBlur = 10;
    // Gates passed, with a little drawn gate icon.
    const bs = H / 14, gx = 28, gy = 22;
    ctx.fillStyle = '#a78bfa';
    ctx.fillRect(gx, gy, bs, bs);
    ctx.fillStyle = '#05070d';
    ctx.beginPath(); ctx.arc(gx + bs / 2, gy + bs * 0.32, bs * 0.13, 0, Math.PI * 2); ctx.fill();
    ctx.fillRect(gx + bs * 0.4, gy + bs * 0.45, bs * 0.2, bs * 0.55);
    ctx.fillStyle = '#fff';
    ctx.fillText(this.kid ? String(this.passed) : `${this.passed} / ${this.cfg.gates}`, gx + bs * 1.3, 20);
    if (this.bannerT > 0 && this.banner) {
      ctx.globalAlpha = Math.min(1, this.bannerT * 2);
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.font = `800 ${H / 7}px ui-rounded, system-ui, sans-serif`;
      ctx.shadowColor = '#a78bfa';
      ctx.shadowBlur = 30;
      ctx.fillText(this.banner, W / 2, H * 0.2);
    }
    ctx.restore();
  },
};
