// Animal Parade: copy-along exercise. One by one, animals walk on and show you how they move; copy
// them and they cheer and march on. At the end the whole parade marches past together.
//   frog      jump                    (jump events)
//   bear      squat down, stand up    (squat events)
//   crab      walk sideways           (body crosses from one side of the screen to the other)
//   bird      flap your arms          (both hands down by your sides, then up above your shoulders)
//   penguin   waddle side to side     (lean one way, then the other)
//   flamingo  stand on one leg        (hold a knee up; if the camera can't see your legs, arms out like wings)
//   giraffe   reach up tall           (hold both hands above your head)
// No-fail: if a move isn't happening, the animal says "good try" after a while and the parade goes on.
// Little-kids mode: five animals, fewer moves each, shorter holds. Nothing is scored.
// Keys (not in ?sim=1): Space = do the move (hold it for the hold moves). In ?sim=1: M does the same.

import { say } from '../../engine/voice.js';
import { settings } from '../../engine/settings.js';
import { LM } from '../../engine/skeleton.js';

const ANIMALS = {
  frog: { name: 'frog', move: 'jump', say: 'Hop like a frog! Jump, jump, jump!', cue: 'Jump like a frog!', reps: [6, 4], praise: 'Great hopping!' },
  bear: { name: 'bear', move: 'squat', say: 'Stomp like a big bear! Squat down low, then stand up tall!', cue: 'Squat like a bear!', reps: [6, 4], praise: 'Big strong bear!' },
  crab: { name: 'crab', move: 'side', say: 'Walk sideways like a crab! Step over this way, then that way!', cue: 'Walk sideways like a crab!', reps: [6, 4], praise: 'Snappy crab walking!' },
  bird: { name: 'bird', move: 'flap', say: 'Fly like a bird! Flap your arms down, and up high!', cue: 'Flap your wings!', reps: [8, 5], praise: 'You can fly!' },
  penguin: { name: 'penguin', move: 'lean', say: 'Waddle like a penguin! Lean side to side!', cue: 'Waddle side to side!', reps: [8, 6], praise: 'Wiggly waddle!' },
  flamingo: { name: 'flamingo', move: 'kneeUp', say: 'Stand on one leg like a flamingo! Lift one knee up and hold it!', cue: 'Stand on one leg!', hold: [4, 3], praise: 'Super balancing!' },
  giraffe: { name: 'giraffe', move: 'reach', say: 'Stretch up tall like a giraffe! Reach your arms up high and hold!', cue: 'Reach up tall!', hold: [4, 3], praise: 'So tall!' },
};
const ORDER_KID = ['frog', 'bear', 'bird', 'giraffe', 'penguin', 'crab', 'flamingo'];
const ONES = ['zero', 'one', 'two', 'three', 'four', 'five', 'six', 'seven', 'eight', 'nine', 'ten'];
const words = (n) => ONES[n] ?? String(n);
const rnd = (a, b) => a + Math.random() * (b - a);
const pick = (a) => a[Math.floor(Math.random() * a.length)];
const ease = (k) => Math.sin(Math.PI * Math.min(1, Math.max(0, k)));

const STYLE = `
.ap-results { position: fixed; inset: 0; display: grid; place-items: center; background: rgba(10,30,10,0.45); text-align: center; }
.ap-card { background: rgba(255,251,235,0.97); color: #2d2410; border-radius: 36px; padding: 28px 48px; border: 8px solid #84cc16;
  box-shadow: 0 20px 50px rgba(0,0,0,.4); }
.ap-card h2 { font-size: 52px; margin: 0; }
.ap-sub { font-size: 30px; color: #5b4a1f; margin: 8px 0 22px; }
.ap-card .ma-menu { display: flex; gap: 18px; justify-content: center; flex-wrap: wrap; }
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
const NOTES = [523, 587, 659, 698, 784, 880, 988, 1047, 1175, 1319];
const sfx = {
  rep: (i) => tone(NOTES[i % NOTES.length], 0.16, { type: 'triangle', vol: 0.11 }),
  tick: () => tone(880, 0.06, { type: 'sine', vol: 0.05 }),
  done: () => [523, 659, 784, 1047].forEach((f, i) => tone(f, 0.22, { type: 'triangle', vol: 0.1, delay: i * 0.09 })),
  march: (i) => tone([392, 523][i % 2], 0.09, { type: 'square', vol: 0.03 }),
  yay: () => [523, 659, 784, 1047, 784, 1047].forEach((f, i) => tone(f, 0.26, { type: 'triangle', vol: 0.11, delay: i * 0.11 })),
};

export const animalParade = {
  title: 'Animal Parade',

  get drawsHands() {
    const s = this.engine?.state;
    return (s === 'running' || s === 'grace') && this.phase !== 'results';
  },

  start(engine) {
    this.engine = engine;
    if (!document.querySelector('style[data-ap]')) {
      const s = document.createElement('style');
      s.dataset.ap = '';
      s.textContent = STYLE;
      document.head.appendChild(s);
    }
    this._buildUI();
    this._onKey = (e) => {
      const k = e.key.toLowerCase();
      const ours = this.engine.sim ? k === 'm' : k === ' ';
      if (!ours || e.target.closest?.('input, select, textarea')) return;
      if (k === ' ') e.preventDefault();
      if (e.type === 'keydown' && !e.repeat) { this.keyRep = true; audio(); }
      this.keyHold = e.type === 'keydown';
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
  onResume() { if (this.phase === 'copy') this.engine.ui.prompt(this.a.cue, { speak: false }); },

  reset() {
    this.kid = !!this.engine.input?.kidMode;
    const all = Object.keys(ANIMALS);
    if (this.kid) this.order = ORDER_KID.slice(0, 5);
    else this.order = ['frog', ...all.filter((k) => k !== 'frog').sort(() => Math.random() - 0.5)];
    this.idx = -1;
    this.done = [];
    this.time = 0;
    this.parts = [];
    this.confetti = [];
    this.keyRep = false;
    this.keyHold = false;
    this.resultsEl.classList.add('ma-hidden');
    this.phase = 'intro';
    this.phaseT = 0;
    this.engine.ui.prompt('Copy the animals!', { speak: false });
    say("It's an animal parade! Copy how each animal moves!", { force: true });
  },

  _next() {
    this.idx++;
    if (this.idx >= this.order.length) {
      this.phase = 'finale';
      this.phaseT = 0;
      this.engine.ui.prompt(null);
      sfx.yay();
      this._confetti();
      say('Hooray! Here comes the whole parade! Wave hello!', { force: true });
      return;
    }
    const id = this.order[this.idx];
    this.id = id;
    this.a = ANIMALS[id];
    const kidI = this.kid ? 1 : 0;
    this.need = this.a.hold ? this.a.hold[kidI] : this.a.reps[kidI];
    this.count = 0;
    this.holdT = 0;
    this.missT = 0;
    this.idleT = 0;
    this.saidT = 0;
    this.moveT = 9; // animation of one move, 0..1; > 1 = idle
    this.moveSign = 1;
    this.demoT = 0;
    this.track = { armed: false, side: 0, leanSide: 0 };
    this.ax = -0.25; // animal x, fraction of W
    this.phase = 'enter';
    this.phaseT = 0;
    this.engine.ui.prompt(this.a.cue, { speak: false });
    say(`Here comes a ${this.a.name}! ${this.a.say}`, { force: true });
  },

  // ---------- body ----------
  // Returns true when the player did one rep this frame (count moves), or whether the pose is held (hold moves).
  _detect(input) {
    const a = this.a, tr = this.track;
    const sig = input.signals;
    const lm = input.player?.present ? input.player.lm : null;
    const key = this.keyRep;
    this.keyRep = false;
    switch (a.move) {
      case 'jump': return key || !!input.events?.includes('jump');
      case 'squat': return key || !!input.events?.includes('squat');
      case 'lean': {
        const s = sig.lean > 0.3 ? 1 : sig.lean < -0.3 ? -1 : 0;
        if (s && s !== tr.leanSide) { const first = tr.leanSide === 0; tr.leanSide = s; if (!first) return true; }
        return key;
      }
      case 'side': {
        const m = input.player?.present ? input.player.metrics : null;
        if (m?.shoulderMid && input.view?.box) {
          const x = input.view.toScreen(m.shoulderMid).x / input.W;
          this.bodyX = x;
          const s = x < 0.42 ? -1 : x > 0.58 ? 1 : 0;
          if (s && s !== tr.side) { const first = tr.side === 0; tr.side = s; if (!first) return true; }
        }
        return key;
      }
      case 'flap': {
        if (lm) {
          const ls = lm[LM.leftShoulder], rs = lm[LM.rightShoulder], lw = lm[LM.leftWrist], rw = lm[LM.rightWrist];
          const sw = Math.hypot(ls.x - rs.x, ls.y - rs.y) || 1;
          if (lw.v > 0.4 && rw.v > 0.4) {
            if (lw.y > ls.y + 0.5 * sw && rw.y > rs.y + 0.5 * sw) tr.armed = true;
            if (tr.armed && lw.y < ls.y - 0.15 * sw && rw.y < rs.y - 0.15 * sw) { tr.armed = false; return true; }
          }
        }
        return key;
      }
      case 'reach': {
        if (this.keyHold) return true;
        if (!lm) return false;
        const n = lm[LM.nose], lw = lm[LM.leftWrist], rw = lm[LM.rightWrist];
        const ls = lm[LM.leftShoulder], rs = lm[LM.rightShoulder];
        const sw = Math.hypot(ls.x - rs.x, ls.y - rs.y) || 1;
        return lw.v > 0.4 && rw.v > 0.4 && lw.y < n.y - 0.2 * sw && rw.y < n.y - 0.2 * sw;
      }
      case 'kneeUp': {
        if (this.keyHold) return true;
        if (!lm) return false;
        const ls = lm[LM.leftShoulder], rs = lm[LM.rightShoulder];
        const sw = Math.hypot(ls.x - rs.x, ls.y - rs.y) || 1;
        const lh = lm[LM.leftHip], rh = lm[LM.rightHip], lk = lm[LM.leftKnee], rk = lm[LM.rightKnee];
        if ([lh, rh, lk, rk].every((p) => p.v > 0.5)) {
          // One knee up near hip height, clearly above the other knee.
          const dl = lk.y - lh.y, dr = rk.y - rh.y;
          return Math.min(dl, dr) < sw * 0.8 && Math.abs(dl - dr) > sw * 0.35;
        }
        // Legs out of view: arms out like wings counts instead.
        const lw = lm[LM.leftWrist], rw = lm[LM.rightWrist];
        return lw.v > 0.4 && rw.v > 0.4 && Math.abs(lw.y - ls.y) < sw * 0.6 && Math.abs(rw.y - rs.y) < sw * 0.6 && Math.abs(lw.x - rw.x) > sw * 2.2;
      }
    }
    return key;
  },

  // ---------- update ----------
  update(dt, input) {
    this.time += dt;
    this.phaseT += dt;
    const { W, H } = input;
    this.W = W; this.H = H;
    this.moveT += dt / 0.6;
    this._updateParts(dt);

    if (this.phase === 'intro') {
      if (this.phaseT > 3.2) this._next();
      return;
    }
    if (this.phase === 'enter') {
      this.ax = Math.min(0.42, this.ax + dt * 0.35);
      if (this.ax >= 0.42 && this.phaseT > 2.5) { this.phase = 'copy'; this.phaseT = 0; this._demo(); }
      return;
    }
    if (this.phase === 'copy') {
      const a = this.a;
      const res = this._detect(input);
      if (a.hold) {
        if (res) {
          this.missT = 0;
          const before = Math.floor(this.holdT);
          this.holdT += dt;
          this.idleT = 0;
          const now = Math.floor(this.holdT);
          if (now > before && now < this.need) { sfx.rep(now); say(words(now), { force: true }); }
        } else if ((this.missT += dt) > 0.35 && this.holdT > 0) {
          this.holdT = Math.max(0, this.holdT - dt * 2);
          this.idleT += dt;
        } else this.idleT += dt;
        if (this.holdT >= this.need) return this._finish(true);
      } else {
        if (res) {
          this.count++;
          this.idleT = 0;
          this.moveSign = -this.moveSign;
          this.moveT = 0;
          this.demoT = 0;
          sfx.rep(this.count);
          this._sparkle();
          if (this.count < this.need && (this.kid || this.count % 2 === 0)) say(words(this.count), { force: true });
          if (this.count >= this.need) return this._finish(true);
        } else this.idleT += dt;
      }
      // Animal shows the move again every few seconds while you're not doing it.
      this.demoT += dt;
      if (!a.hold && this.demoT > 3 && this.moveT > 1) this._demo();
      if (this.idleT > 9 && this.time - this.saidT > 9) { this.saidT = this.time; say(a.say, { force: true }); }
      if (this.phaseT > (this.kid ? 28 : 35) && this.idleT > 6) this._finish(false);
      return;
    }
    if (this.phase === 'cheer') {
      if (this.phaseT > 2) { this.phase = 'exit'; this.phaseT = 0; }
      return;
    }
    if (this.phase === 'exit') {
      this.ax += dt * 0.45;
      if (this.ax > 1.25) this._next();
      return;
    }
    if (this.phase === 'finale') {
      if (Math.floor(this.phaseT * 3) !== Math.floor((this.phaseT - dt) * 3)) sfx.march(Math.floor(this.phaseT * 3));
      for (const c of this.confetti) { c.y += c.vy * dt; c.x += Math.sin(this.time * 2 + c.rot) * 30 * dt; c.rot += dt * 3; }
      if (this.phaseT > 7) this._showResults();
    }
  },

  _demo() {
    this.demoT = 0;
    this.moveT = 0;
    this.moveSign = -this.moveSign;
  },

  _finish(didIt) {
    this.done.push(this.id);
    this.phase = 'cheer';
    this.phaseT = 0;
    this.engine.ui.prompt(null);
    sfx.done();
    for (let i = 0; i < 3; i++) this._sparkle();
    say(didIt ? `${this.a.praise} Bye bye, ${this.a.name}!` : `Good try! Bye bye, ${this.a.name}!`, { force: true });
  },

  _sparkle() {
    const x = this.ax * this.W, y = this.H * 0.55;
    const cols = ['#fde047', '#f472b6', '#4ade80', '#38bdf8', '#fff'];
    for (let i = 0; i < 12; i++) {
      const ang = rnd(0, Math.PI * 2), sp = rnd(0.2, 0.55) * this.H;
      this.parts.push({ x, y, vx: Math.cos(ang) * sp, vy: Math.sin(ang) * sp - this.H * 0.2, t: 0, life: rnd(0.5, 0.9), col: pick(cols), r: rnd(0.006, 0.012) * this.H });
    }
  },

  _updateParts(dt) {
    for (const p of this.parts) { p.t += dt; p.x += p.vx * dt; p.y += p.vy * dt; p.vy += this.H * 1.2 * dt; }
    this.parts = this.parts.filter((p) => p.t < p.life);
  },

  _confetti() {
    const cols = ['#f472b6', '#fde047', '#4ade80', '#38bdf8', '#fb923c', '#c084fc'];
    for (let i = 0; i < 100; i++) this.confetti.push({ x: rnd(0, this.W), y: rnd(-this.H * 0.8, -10), vy: rnd(80, 170), rot: rnd(0, 6), col: pick(cols), s: rnd(6, 12) });
  },

  // ---------- results ----------
  _buildUI() {
    const el = document.createElement('div');
    el.className = 'ap-results ma-hidden';
    el.innerHTML = `
      <div class="ap-card">
        <h2>Parade done!</h2>
        <div class="ap-sub"></div>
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
    if (this.phase === 'results') return;
    this.phase = 'results';
    const n = this.done.length;
    this.resultsEl.querySelector('.ap-sub').textContent = `You moved like ${n} animals!`;
    this.resultsEl.classList.remove('ma-hidden');
    say(`You moved like ${words(n)} animals! What a parade!`, { force: true });
  },

  // ---------- drawing ----------
  render(ctx, input) {
    const { W, H } = input;
    this.W = W; this.H = H;
    const t = this.time, gy = H * 0.8;

    // Meadow
    const sky = ctx.createLinearGradient(0, 0, 0, gy);
    sky.addColorStop(0, '#7dd3fc'); sky.addColorStop(1, '#e0f2fe');
    ctx.fillStyle = sky; ctx.fillRect(0, 0, W, gy);
    ctx.fillStyle = '#fef9c3';
    ctx.beginPath(); ctx.arc(W * 0.88, H * 0.14, H * 0.07, 0, Math.PI * 2); ctx.fill();
    ctx.fillStyle = 'rgba(255,255,255,0.9)';
    for (const [cx, cy, k] of [[0.15, 0.14, 1], [0.55, 0.1, 0.8], [0.75, 0.24, 0.6]]) {
      const x = ((cx + t * 0.008) % 1.2 - 0.1) * W, y = cy * H, r = H * 0.04 * k;
      ctx.beginPath(); ctx.arc(x, y, r, 0, Math.PI * 2); ctx.arc(x + r, y - r * 0.4, r * 1.2, 0, Math.PI * 2); ctx.arc(x + r * 2.2, y, r, 0, Math.PI * 2); ctx.fill();
    }
    ctx.fillStyle = '#86efac';
    ctx.beginPath(); ctx.moveTo(0, gy * 0.82);
    for (let x = 0; x <= W; x += W / 8) ctx.quadraticCurveTo(x + W / 16, gy * 0.72, x + W / 8, gy * 0.82);
    ctx.lineTo(W, gy); ctx.lineTo(0, gy); ctx.fill();
    ctx.fillStyle = '#4ade80'; ctx.fillRect(0, gy, W, H - gy);
    ctx.fillStyle = '#e7c99a'; ctx.fillRect(0, gy + (H - gy) * 0.15, W, (H - gy) * 0.35);
    // Bunting
    const cols = ['#f472b6', '#fde047', '#38bdf8', '#4ade80', '#fb923c'];
    ctx.strokeStyle = '#78350f'; ctx.lineWidth = 2;
    ctx.beginPath(); ctx.moveTo(0, H * 0.04); ctx.quadraticCurveTo(W / 2, H * 0.12, W, H * 0.04); ctx.stroke();
    for (let i = 0; i < 16; i++) {
      const k = (i + 0.5) / 16, x = k * W, y = H * 0.04 + Math.sin(k * Math.PI) * H * 0.04;
      ctx.fillStyle = cols[i % cols.length];
      ctx.beginPath(); ctx.moveTo(x - W * 0.018, y); ctx.lineTo(x + W * 0.018, y); ctx.lineTo(x, y + H * 0.05); ctx.fill();
    }

    const size = H * 0.34;
    if (this.phase === 'finale' || this.phase === 'results') {
      // Everyone marches past together.
      const list = this.done.length ? this.done : this.order;
      list.forEach((id, i) => {
        const x = ((this.phaseT * 0.12 + 1.1 - i * 0.2) % 1.6 - 0.2) * W;
        const step = Math.sin((this.phaseT * 6) + i);
        this._drawAnimal(ctx, id, x, gy + H * 0.04, size * 0.75, { hop: Math.max(0, step) * 0.25, walk: this.phaseT * 6 + i, wave: 1 });
      });
    } else if (this.a && this.phase !== 'intro') {
      const anim = this._anim();
      let x = this.ax * W;
      if (this.id === 'crab') x += (anim.side || 0) * W * 0.08;
      this._drawAnimal(ctx, this.id, x, gy + H * 0.04, size, anim);
      if (this.phase === 'copy' || this.phase === 'cheer') this._drawProgress(ctx, this.ax * W, gy + H * 0.12);
    }

    for (const p of this.parts) {
      ctx.globalAlpha = Math.max(0, 1 - p.t / p.life);
      ctx.fillStyle = p.col;
      ctx.beginPath(); ctx.arc(p.x, p.y, p.r, 0, Math.PI * 2); ctx.fill();
    }
    ctx.globalAlpha = 1;
    for (const c of this.confetti) {
      ctx.save(); ctx.translate(c.x, c.y); ctx.rotate(c.rot); ctx.fillStyle = c.col; ctx.fillRect(-c.s / 2, -c.s / 4, c.s, c.s / 2); ctx.restore();
    }
    this._drawParadeLine(ctx, W, H);
    this._drawSelfView(ctx, input);
  },

  // Animation values for the current animal this frame.
  _anim() {
    const a = this.a, k = this.moveT, e = ease(k), s = this.moveSign;
    const walking = this.phase === 'enter' || this.phase === 'exit';
    const anim = { walk: walking ? this.time * 8 : 0, hop: 0, squash: 0, lean: 0, flap: 0, leg: 0, stretch: 0, side: 0, wave: 0 };
    if (this.phase === 'cheer') { anim.hop = Math.abs(Math.sin(this.phaseT * 7)) * 0.35; anim.wave = 1; return anim; }
    if (walking) { anim.hop = Math.abs(Math.sin(this.time * 8)) * 0.06; return anim; }
    switch (a.move) {
      case 'jump': anim.hop = e; anim.squash = k < 0.15 ? k * 3 : 0; break;
      case 'squat': anim.squash = e; break;
      case 'flap': anim.flap = e; anim.hop = e * 0.15; break;
      case 'lean': anim.lean = s * e; break;
      case 'side': anim.side = (k > 1 ? 1 : (k * 2 - 1)) * s; anim.walk = k < 1 ? this.time * 14 : 0; break;
      case 'kneeUp': anim.leg = 1; anim.lean = Math.sin(this.time * 2) * 0.08; break;
      case 'reach': anim.stretch = 0.5 + 0.5 * Math.min(1, this.holdT * 2 + 0.3 + Math.sin(this.time * 2) * 0.2); break;
    }
    return anim;
  },

  // Dots (count moves) or a filling bar (hold moves) under the animal.
  _drawProgress(ctx, x, y) {
    const H = this.H, r = H * 0.022;
    if (this.a.hold) {
      const w = H * 0.5, k = Math.min(1, this.holdT / this.need);
      ctx.fillStyle = 'rgba(0,0,0,0.25)';
      ctx.beginPath(); ctx.roundRect(x - w / 2, y, w, r * 2, r); ctx.fill();
      ctx.fillStyle = '#fde047';
      ctx.beginPath(); ctx.roundRect(x - w / 2, y, Math.max(r * 2, w * k), r * 2, r); ctx.fill();
      return;
    }
    const n = this.need, gap = r * 2.8;
    for (let i = 0; i < n; i++) {
      const cx = x + (i - (n - 1) / 2) * gap;
      ctx.fillStyle = i < this.count ? '#fde047' : 'rgba(255,255,255,0.7)';
      ctx.strokeStyle = 'rgba(0,0,0,0.25)'; ctx.lineWidth = 3;
      ctx.beginPath(); ctx.arc(cx, y + r, i < this.count ? r * 1.1 : r * 0.85, 0, Math.PI * 2); ctx.fill(); ctx.stroke();
    }
  },

  // Small faces along the top: who has marched, who is still to come.
  _drawParadeLine(ctx, W, H) {
    if (!this.order) return;
    const n = this.order.length, s = H * 0.09, gap = s * 1.15, x0 = 24 + s / 2;
    this.order.forEach((id, i) => {
      const x = x0 + i * gap, y = H * 0.19;
      const doneIt = this.done.includes(id), now = i === this.idx && this.phase !== 'finale' && this.phase !== 'results';
      ctx.fillStyle = now ? 'rgba(253,224,71,0.85)' : 'rgba(255,255,255,0.55)';
      ctx.beginPath(); ctx.arc(x, y, s * 0.55, 0, Math.PI * 2); ctx.fill();
      ctx.globalAlpha = doneIt || now ? 1 : 0.35;
      this._drawAnimal(ctx, id, x, y + s * 0.4, s * 0.75, {});
      ctx.globalAlpha = 1;
    });
  },

  _drawSelfView(ctx, input) {
    const video = this.engine.video;
    if (['off', 'silhouette'].includes(settings.feed) || this.engine.sim || !video || video.readyState < 2 || !input.view?.box) return;
    const { W, H } = input;
    const k = 0.26, w = W * k, h = H * k, x = W - w - 16, y = H - h - 16;
    ctx.save();
    ctx.beginPath(); ctx.roundRect(x, y, w, h, 16); ctx.clip();
    ctx.translate(x, y); ctx.scale(k, k);
    input.view.drawFeed(ctx, video);
    ctx.restore();
    ctx.strokeStyle = 'rgba(255,255,255,0.9)'; ctx.lineWidth = 5;
    ctx.beginPath(); ctx.roundRect(x, y, w, h, 16); ctx.stroke();
  },

  // ---------- animals (drawn in code) ----------
  // (x, y) = ground point under the animal, s = about its height.
  _drawAnimal(ctx, id, x, y, s, a) {
    a = { hop: 0, squash: 0, lean: 0, flap: 0, leg: 0, stretch: 0, walk: 0, wave: 0, ...a };
    ctx.save();
    ctx.translate(x, y - a.hop * s * 0.45);
    // Shadow
    ctx.save(); ctx.translate(0, a.hop * s * 0.45); ctx.fillStyle = 'rgba(0,0,0,0.15)';
    ctx.beginPath(); ctx.ellipse(0, 0, s * 0.35 * (1 - a.hop * 0.4), s * 0.06, 0, 0, Math.PI * 2); ctx.fill(); ctx.restore();
    ctx.rotate(a.lean * 0.35);
    const fn = this['_' + id];
    if (fn) fn.call(this, ctx, s, a);
    ctx.restore();
  },

  _eyes(ctx, x, y, r, gap) {
    for (const d of [-1, 1]) {
      ctx.fillStyle = '#fff'; ctx.beginPath(); ctx.arc(x + d * gap, y, r, 0, Math.PI * 2); ctx.fill();
      ctx.fillStyle = '#1f2937'; ctx.beginPath(); ctx.arc(x + d * gap, y + r * 0.15, r * 0.55, 0, Math.PI * 2); ctx.fill();
      ctx.fillStyle = '#fff'; ctx.beginPath(); ctx.arc(x + d * gap - r * 0.2, y - r * 0.1, r * 0.18, 0, Math.PI * 2); ctx.fill();
    }
  },

  _smile(ctx, x, y, r) {
    ctx.strokeStyle = '#1f2937'; ctx.lineWidth = Math.max(2, r * 0.25); ctx.lineCap = 'round';
    ctx.beginPath(); ctx.arc(x, y - r * 0.5, r, 0.2 * Math.PI, 0.8 * Math.PI); ctx.stroke();
  },

  _frog(ctx, s, a) {
    const sq = 1 - a.squash * 0.25, st = 1 + a.hop * 0.25;
    ctx.scale(1 / sq * 0.95, sq * st);
    // Back legs: tucked, or stretched out in a hop
    ctx.fillStyle = '#16a34a';
    for (const d of [-1, 1]) {
      ctx.beginPath(); ctx.ellipse(d * s * 0.3, -s * (0.12 - a.hop * 0.05), s * 0.2, s * (0.12 + a.hop * 0.1), d * 0.6, 0, Math.PI * 2); ctx.fill();
    }
    ctx.fillStyle = '#22c55e';
    ctx.beginPath(); ctx.ellipse(0, -s * 0.3, s * 0.38, s * 0.3, 0, 0, Math.PI * 2); ctx.fill();
    ctx.fillStyle = '#bbf7d0';
    ctx.beginPath(); ctx.ellipse(0, -s * 0.22, s * 0.24, s * 0.17, 0, 0, Math.PI * 2); ctx.fill();
    ctx.fillStyle = '#22c55e';
    for (const d of [-1, 1]) { ctx.beginPath(); ctx.arc(d * s * 0.18, -s * 0.55, s * 0.13, 0, Math.PI * 2); ctx.fill(); }
    this._eyes(ctx, 0, -s * 0.57, s * 0.09, s * 0.18);
    this._smile(ctx, 0, -s * 0.38, s * 0.14);
    ctx.fillStyle = '#15803d';
    for (const d of [-1, 1]) { ctx.beginPath(); ctx.ellipse(d * s * 0.16, -s * 0.03, s * 0.1, s * 0.04, 0, 0, Math.PI * 2); ctx.fill(); }
  },

  _bear(ctx, s, a) {
    const k = a.squash;
    // Legs shorten as the bear squats
    ctx.fillStyle = '#7c4a1e';
    for (const d of [-1, 1]) { ctx.beginPath(); ctx.roundRect(d * s * 0.16 - s * 0.09, -s * (0.25 - k * 0.12), s * 0.18, s * (0.25 - k * 0.12), s * 0.06); ctx.fill(); }
    ctx.translate(0, k * s * 0.12);
    ctx.fillStyle = '#92582a';
    ctx.beginPath(); ctx.ellipse(0, -s * 0.42, s * (0.3 + k * 0.04), s * 0.25, 0, 0, Math.PI * 2); ctx.fill();
    ctx.fillStyle = '#d6a77a';
    ctx.beginPath(); ctx.ellipse(0, -s * 0.38, s * 0.17, s * 0.15, 0, 0, Math.PI * 2); ctx.fill();
    // Arms out in front when squatting, waving when cheering
    ctx.strokeStyle = '#7c4a1e'; ctx.lineWidth = s * 0.13; ctx.lineCap = 'round';
    for (const d of [-1, 1]) {
      const up = a.wave ? Math.sin(this.time * 10 + d) * 0.3 + 0.9 : k * 0.9;
      ctx.beginPath(); ctx.moveTo(d * s * 0.25, -s * 0.52); ctx.lineTo(d * s * (0.42 + k * 0.05), -s * (0.42 + up * 0.25)); ctx.stroke();
    }
    ctx.fillStyle = '#92582a';
    ctx.beginPath(); ctx.arc(0, -s * 0.78, s * 0.2, 0, Math.PI * 2); ctx.fill();
    for (const d of [-1, 1]) {
      ctx.beginPath(); ctx.arc(d * s * 0.15, -s * 0.94, s * 0.07, 0, Math.PI * 2); ctx.fill();
    }
    ctx.fillStyle = '#d6a77a';
    ctx.beginPath(); ctx.ellipse(0, -s * 0.72, s * 0.09, s * 0.07, 0, 0, Math.PI * 2); ctx.fill();
    ctx.fillStyle = '#1f2937';
    ctx.beginPath(); ctx.ellipse(0, -s * 0.745, s * 0.035, s * 0.025, 0, 0, Math.PI * 2); ctx.fill();
    this._eyes(ctx, 0, -s * 0.83, s * 0.045, s * 0.08);
  },

  _crab(ctx, s, a) {
    ctx.strokeStyle = '#c2410c'; ctx.lineWidth = s * 0.04; ctx.lineCap = 'round';
    for (const d of [-1, 1]) for (let i = 0; i < 3; i++) {
      const wig = Math.sin(a.walk + i * 1.3 + (d > 0 ? 1 : 0)) * s * 0.03;
      ctx.beginPath(); ctx.moveTo(d * s * 0.2, -s * (0.16 + i * 0.04)); ctx.lineTo(d * s * (0.38 + i * 0.03), -s * (0.12 - i * 0.02) + wig); ctx.lineTo(d * s * (0.42 + i * 0.03), wig * 0.5); ctx.stroke();
    }
    ctx.fillStyle = '#f97316';
    ctx.beginPath(); ctx.ellipse(0, -s * 0.22, s * 0.3, s * 0.15, 0, 0, Math.PI * 2); ctx.fill();
    // Eye stalks
    ctx.strokeStyle = '#ea580c'; ctx.lineWidth = s * 0.03;
    for (const d of [-1, 1]) { ctx.beginPath(); ctx.moveTo(d * s * 0.07, -s * 0.33); ctx.lineTo(d * s * 0.09, -s * 0.46); ctx.stroke(); }
    this._eyes(ctx, 0, -s * 0.48, s * 0.055, s * 0.09);
    this._smile(ctx, 0, -s * 0.2, s * 0.07);
    // Claws, snapping
    const snap = Math.abs(Math.sin(this.time * 6)) * 0.4;
    for (const d of [-1, 1]) {
      ctx.strokeStyle = '#ea580c'; ctx.lineWidth = s * 0.05;
      ctx.beginPath(); ctx.moveTo(d * s * 0.25, -s * 0.28); ctx.lineTo(d * s * 0.36, -s * 0.48); ctx.stroke();
      ctx.fillStyle = '#f97316';
      ctx.beginPath(); ctx.arc(d * s * 0.38, -s * 0.56, s * 0.1, -Math.PI / 2 + snap, Math.PI * 1.5 - snap); ctx.lineTo(d * s * 0.38, -s * 0.56); ctx.fill();
    }
  },

  _bird(ctx, s, a) {
    ctx.strokeStyle = '#f59e0b'; ctx.lineWidth = s * 0.03;
    for (const d of [-1, 1]) { ctx.beginPath(); ctx.moveTo(d * s * 0.06, -s * 0.12); ctx.lineTo(d * s * 0.07, 0); ctx.stroke(); }
    // Wings: down at rest, up in a flap
    ctx.fillStyle = '#2563eb';
    for (const d of [-1, 1]) {
      ctx.save(); ctx.translate(d * s * 0.2, -s * 0.4); ctx.rotate(d * (0.5 - a.flap * 1.8 - (a.wave ? Math.abs(Math.sin(this.time * 12)) * 1.2 : 0)));
      ctx.beginPath(); ctx.ellipse(d * s * 0.15, 0, s * 0.2, s * 0.08, 0, 0, Math.PI * 2); ctx.fill(); ctx.restore();
    }
    ctx.fillStyle = '#3b82f6';
    ctx.beginPath(); ctx.ellipse(0, -s * 0.38, s * 0.22, s * 0.26, 0, 0, Math.PI * 2); ctx.fill();
    ctx.fillStyle = '#bfdbfe';
    ctx.beginPath(); ctx.ellipse(0, -s * 0.3, s * 0.13, s * 0.15, 0, 0, Math.PI * 2); ctx.fill();
    this._eyes(ctx, 0, -s * 0.52, s * 0.06, s * 0.08);
    ctx.fillStyle = '#f59e0b';
    ctx.beginPath(); ctx.moveTo(-s * 0.05, -s * 0.45); ctx.lineTo(s * 0.05, -s * 0.45); ctx.lineTo(0, -s * 0.37); ctx.fill();
    ctx.fillStyle = '#1d4ed8';
    ctx.beginPath(); ctx.moveTo(-s * 0.04, -s * 0.64); ctx.lineTo(0, -s * 0.74); ctx.lineTo(s * 0.04, -s * 0.64); ctx.fill();
  },

  _penguin(ctx, s, a) {
    ctx.fillStyle = '#f97316';
    for (const d of [-1, 1]) { ctx.beginPath(); ctx.ellipse(d * s * 0.1, -s * 0.02, s * 0.09, s * 0.035, 0, 0, Math.PI * 2); ctx.fill(); }
    ctx.fillStyle = '#1f2937';
    for (const d of [-1, 1]) {
      ctx.save(); ctx.translate(d * s * 0.2, -s * 0.48); ctx.rotate(d * (0.25 + (a.wave ? Math.abs(Math.sin(this.time * 12)) * 0.8 : Math.abs(a.lean) * 0.4)));
      ctx.beginPath(); ctx.ellipse(0, s * 0.12, s * 0.05, s * 0.16, 0, 0, Math.PI * 2); ctx.fill(); ctx.restore();
    }
    ctx.beginPath(); ctx.ellipse(0, -s * 0.38, s * 0.21, s * 0.36, 0, 0, Math.PI * 2); ctx.fill();
    ctx.fillStyle = '#fff';
    ctx.beginPath(); ctx.ellipse(0, -s * 0.32, s * 0.15, s * 0.28, 0, 0, Math.PI * 2); ctx.fill();
    ctx.beginPath(); ctx.ellipse(0, -s * 0.6, s * 0.13, s * 0.08, 0, 0, Math.PI * 2); ctx.fill();
    this._eyes(ctx, 0, -s * 0.62, s * 0.045, s * 0.065);
    ctx.fillStyle = '#f97316';
    ctx.beginPath(); ctx.moveTo(-s * 0.04, -s * 0.56); ctx.lineTo(s * 0.04, -s * 0.56); ctx.lineTo(0, -s * 0.5); ctx.fill();
  },

  _flamingo(ctx, s, a) {
    // Legs: one straight, one bent up when balancing
    ctx.strokeStyle = '#f472b6'; ctx.lineWidth = s * 0.025; ctx.lineCap = 'round'; ctx.lineJoin = 'round';
    ctx.beginPath(); ctx.moveTo(-s * 0.03, -s * 0.45); ctx.lineTo(-s * 0.03, 0); ctx.stroke();
    ctx.beginPath(); ctx.moveTo(s * 0.03, -s * 0.45);
    if (a.leg) { ctx.lineTo(s * 0.14, -s * 0.3); ctx.lineTo(s * 0.03, -s * 0.2); } else ctx.lineTo(s * 0.03, 0);
    ctx.stroke();
    ctx.fillStyle = '#f9a8d4';
    ctx.beginPath(); ctx.ellipse(0, -s * 0.52, s * 0.18, s * 0.1, -0.1, 0, Math.PI * 2); ctx.fill();
    ctx.fillStyle = '#f472b6';
    ctx.beginPath(); ctx.ellipse(-s * 0.02, -s * 0.53, s * 0.1, s * 0.06, -0.2 - (a.wave ? Math.sin(this.time * 12) * 0.4 : 0), 0, Math.PI * 2); ctx.fill();
    // S-shaped neck and head
    ctx.strokeStyle = '#f9a8d4'; ctx.lineWidth = s * 0.04;
    ctx.beginPath(); ctx.moveTo(s * 0.12, -s * 0.56); ctx.bezierCurveTo(s * 0.26, -s * 0.7, s * 0.02, -s * 0.78, s * 0.1, -s * 0.92); ctx.stroke();
    ctx.fillStyle = '#f9a8d4';
    ctx.beginPath(); ctx.arc(s * 0.12, -s * 0.94, s * 0.06, 0, Math.PI * 2); ctx.fill();
    ctx.fillStyle = '#1f2937';
    ctx.beginPath(); ctx.moveTo(s * 0.16, -s * 0.95); ctx.lineTo(s * 0.25, -s * 0.9); ctx.lineTo(s * 0.17, -s * 0.89); ctx.fill();
    ctx.beginPath(); ctx.arc(s * 0.12, -s * 0.955, s * 0.014, 0, Math.PI * 2); ctx.fill();
  },

  _giraffe(ctx, s, a) {
    const neck = s * (0.35 + a.stretch * 0.25);
    ctx.fillStyle = '#eab308';
    for (const d of [-0.2, -0.08, 0.08, 0.2]) { ctx.fillRect(d * s - s * 0.025, -s * 0.3, s * 0.05, s * 0.3); }
    ctx.beginPath(); ctx.ellipse(0, -s * 0.36, s * 0.26, s * 0.12, 0, 0, Math.PI * 2); ctx.fill();
    ctx.fillRect(s * 0.1, -s * 0.36 - neck, s * 0.09, neck);
    // Spots
    ctx.fillStyle = '#a16207';
    for (const [dx, dy] of [[-0.12, -0.38], [0.02, -0.34], [0.14, -0.4], [-0.02, -0.42]]) { ctx.beginPath(); ctx.arc(dx * s, dy * s, s * 0.035, 0, Math.PI * 2); ctx.fill(); }
    for (let i = 0; i < 3; i++) { ctx.beginPath(); ctx.arc(s * 0.145, -s * 0.42 - (i + 0.5) * neck / 3.5, s * 0.025, 0, Math.PI * 2); ctx.fill(); }
    // Head
    const hy = -s * 0.36 - neck;
    ctx.fillStyle = '#eab308';
    ctx.beginPath(); ctx.ellipse(s * 0.17, hy - s * 0.04, s * 0.1, s * 0.07, 0.2, 0, Math.PI * 2); ctx.fill();
    ctx.strokeStyle = '#a16207'; ctx.lineWidth = s * 0.02;
    for (const d of [0.12, 0.18]) { ctx.beginPath(); ctx.moveTo(s * d, hy - s * 0.09); ctx.lineTo(s * d, hy - s * 0.15); ctx.stroke(); }
    ctx.fillStyle = '#1f2937';
    ctx.beginPath(); ctx.arc(s * 0.19, hy - s * 0.06, s * 0.014, 0, Math.PI * 2); ctx.fill();
    ctx.beginPath(); ctx.arc(s * 0.25, hy - s * 0.03, s * 0.008, 0, Math.PI * 2); ctx.fill();
    // Tail
    ctx.strokeStyle = '#a16207'; ctx.lineWidth = s * 0.015;
    ctx.beginPath(); ctx.moveTo(-s * 0.25, -s * 0.38); ctx.lineTo(-s * 0.3, -s * 0.28 + Math.sin(this.time * 4) * s * 0.02); ctx.stroke();
  },
};
