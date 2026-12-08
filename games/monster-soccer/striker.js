// Monster Soccer, Striker mode (Far distance only: it needs your feet).
// You stand on the penalty spot facing an empty goal with numbered targets in the net. The voice
// calls one ("Kick it at number three!"); step left or right to line up, then kick. The shot goes
// wherever your feet are from side to side (height doesn't matter): one body-width of side step
// moves you one target along. A kick is one foot rising quickly while the other stays down.
// No-fail: each call stays until its target is hit. A wrong target just says its own number and
// which way to step. A hit target pops, and the numbers shuffle before the next call.
// Little kids: three big targets (1–3), every kick snaps into the target in front of you, and
// the called one glows from the start. Normal: five smaller targets (1–5), a near miss bends in,
// the glow comes after two wrong kicks, and the last third of the calls count on ("one more than two").
import { say } from '../../engine/voice.js';
import { numberWord } from '../../engine/voice-key.js';
import { saveResult, topScores } from '../../engine/storage.js';
import { drawGameSprite } from '../../engine/game-sprites.js';
import { clamp, LIMBS, oval, text, drawFrontStadium, drawFrontGoal, drawFrontPosts } from './stadium.js';

export const STRIKER_ID = 'monster-soccer-striker';

const MODES = {
  kid: { calls: 8, slots: 3, r: 92, spacing: 230, lift: 0.08, quick: 0.8, assist: 999, glowAfter: 0, countOn: false },
  normal: { calls: 10, slots: 5, r: 54, spacing: 140, lift: 0.15, quick: 0.55, assist: 8, glowAfter: 2, countOn: true },
};
const TY = 300; // the targets' row, inside the goal
const FEET_Y = 628; // where your figure stands, at the bottom of the screen
const BALL_R = 20;
const FIG_SW = 46; // your figure's shoulder width on screen
const SLOT_COLORS = ['#e2534b', '#2f8fe0', '#f2b632', '#24a866', '#a36be0'];
const PRAISE = ['Great kick!', 'Super shot!', 'You found it!', 'What a goal!'];
const pick = (list) => list[Math.floor(Math.random() * list.length)];
const shuffle = (a) => { for (let i = a.length - 1; i > 0; i--) { const j = Math.floor(Math.random() * (i + 1)); [a[i], a[j]] = [a[j], a[i]]; } return a; };

// ---------- sound: a kick thump, a soft boing for a wrong number, a crowd cheer for a goal ----------
let AC = null;
function ctx() {
  if (!AC) { try { AC = new (window.AudioContext || window.webkitAudioContext)(); } catch { return null; } }
  if (AC.state === 'suspended') AC.resume();
  return AC;
}
function tone(f, d, { type = 'sine', vol = 0.12, slide = 0, at = 0 } = {}) {
  const a = ctx(); if (!a) return;
  const t = a.currentTime + at, o = a.createOscillator(), g = a.createGain();
  o.type = type; o.frequency.setValueAtTime(f, t);
  if (slide) o.frequency.exponentialRampToValueAtTime(slide, t + d);
  g.gain.setValueAtTime(0.0001, t); g.gain.exponentialRampToValueAtTime(vol, t + 0.01);
  g.gain.exponentialRampToValueAtTime(0.0001, t + d);
  o.connect(g).connect(a.destination); o.start(t); o.stop(t + d + 0.02);
}
function cheer() {
  const a = ctx(); if (!a) return;
  const len = 1.8, buf = a.createBuffer(1, Math.floor(a.sampleRate * len), a.sampleRate), d = buf.getChannelData(0);
  for (let i = 0; i < d.length; i++) d[i] = (Math.random() * 2 - 1) * (1 + 0.35 * Math.sin(i / a.sampleRate * 31));
  const src = a.createBufferSource(), bp = a.createBiquadFilter(), g = a.createGain(), t = a.currentTime;
  src.buffer = buf; bp.type = 'bandpass'; bp.frequency.value = 1300; bp.Q.value = 0.7;
  g.gain.setValueAtTime(0.0001, t); g.gain.exponentialRampToValueAtTime(0.16, t + 0.25);
  g.gain.exponentialRampToValueAtTime(0.0001, t + len);
  src.connect(bp).connect(g).connect(a.destination); src.start(t);
}
const sfx = {
  kick: () => tone(150, 0.12, { type: 'triangle', slide: 60, vol: 0.2 }),
  goal: () => { cheer(); [523, 659, 784].forEach((f, i) => tone(f, 0.25, { type: 'triangle', vol: 0.08, at: i * 0.09 })); },
  boing: () => tone(330, 0.3, { type: 'sine', slide: 220, vol: 0.09 }),
};

export const striker = {
  start(engine, host) {
    this.engine = engine; this.host = host;
    this.reset();
  },
  reset() {
    this.kid = !!this.engine.input?.kidMode;
    this.M = this.kid ? MODES.kid : MODES.normal;
    const M = this.M;
    this.targets = Array.from({ length: M.slots }, (_, i) => ({
      slot: i, x: 500 + (i - (M.slots - 1) / 2) * M.spacing, n: i + 1, color: SLOT_COLORS[i], pop: 0, appear: 1, wobble: 0,
    }));
    this.done = 0; this.firstKick = 0; this.time = 0; this.call = null; this.lastN = 0;
    this.particles = []; this.body = []; this.bulge = null; this.ball = null; this.flash = 0;
    this.lane = Math.floor(M.slots / 2); this.figX = 500; this.aimX = 500; this.bodyW = null;
    this.feet = [{ rest: null, low: 0 }, { rest: null, low: 0 }]; this.armed = false; this.feetGone = 0;
    this.phase = 'intro'; this.clock = 3.2; this.idle = 0;
    this.engine.finish(null);
    this.message = 'Kick the ball at the number I call!';
    say('You are the striker! Kick the ball at the number I call.', { force: true });
  },
  onPause() {
    if (this.phase === 'flight') { this.phase = 'aim'; this.ball = null; }
    this.armed = false;
  },
  onResume() { if (this.call && this.phase !== 'results') say(this._callLine(), { force: true }); },

  // ---------- your body, on screen and as a striker ----------
  _track(input) {
    this.body = [];
    if (!input.player?.present || !input.view?.box) return;
    this.body = (input.player.lm || []).map((p) => {
      const s = input.view.toScreen(p);
      return { x: s.x / input.W * 1000, y: s.y / input.H * 650, v: p.v };
    });
  },
  _seen(i) { return this.body[i]?.v >= 0.5 ? this.body[i] : null; },
  // Where you are across the goal, how big you look, and where your figure stands.
  _place(dt) {
    const ls = this._seen(11), rs = this._seen(12), lh = this._seen(23), rh = this._seen(24);
    if (!ls || !rs) return false;
    const sw = Math.hypot(ls.x - rs.x, ls.y - rs.y);
    const torso = lh && rh ? Math.hypot((ls.x + rs.x - lh.x - rh.x) / 2, (ls.y + rs.y - lh.y - rh.y) / 2) : 0;
    const w = Math.max(sw, torso * 0.8, 10);
    this.bodyW = this.bodyW ? this.bodyW + (w - this.bodyW) * Math.min(1, dt * 3) : w;
    const la = this._seen(27), ra = this._seen(28);
    const feetX = la && ra ? (la.x + ra.x) / 2 : lh && rh ? (lh.x + rh.x) / 2 : (ls.x + rs.x) / 2;
    const M = this.M, mid = (M.slots - 1) / 2;
    const o = (feetX - 500) / this.bodyW; // side steps from the middle, in body-widths
    this.figX += (clamp(500 + o * M.spacing, 165, 835) - this.figX) * Math.min(1, dt * 10);
    // Little kids: the target in front of you, held until you're clearly past the next one.
    const u = clamp(o + mid, 0, M.slots - 1);
    if (Math.abs(u - this.lane) > 0.65) this.lane = clamp(Math.round(u), 0, M.slots - 1);
    this.aimX = this.kid ? this.targets[this.lane].x : this.figX;
    return true;
  },
  // A kick: one ankle rising quickly toward its hip while the other foot stays down. Lift is how
  // much shorter hip-to-ankle got than standing, as a share of standing (so squats and jumps,
  // which move both feet alike, don't count).
  _kick(dt) {
    const M = this.M, lifts = [];
    for (const s of [0, 1]) {
      const a = this._seen(27 + s), hip = this._seen(23 + s), f = this.feet[s];
      if (!a || !hip) { lifts.push(null); continue; }
      const len = a.y - hip.y;
      if (f.rest == null) f.rest = len;
      const lift = len > 0 && f.rest > 0 ? 1 - len / f.rest : 0;
      if (lift < M.lift * 0.4) { f.low = 0; f.rest += (Math.max(len, 1) - f.rest) * Math.min(1, dt * 2); }
      else f.low += dt;
      if (len > f.rest) f.rest = len;
      lifts.push(lift);
    }
    if (lifts.some((l) => l == null)) return null;
    if (lifts.every((l) => l < M.lift * 0.4)) { this.armed = true; return null; }
    if (!this.armed) return null;
    for (const s of [0, 1]) {
      if (lifts[s] >= M.lift && lifts[1 - s] < M.lift * 0.5 && this.feet[s].low <= M.quick) return s;
    }
    return null;
  },

  // ---------- calls ----------
  _callLine() {
    const c = this.call;
    return c.a ? `Kick it at one more than ${numberWord(c.a)}!` : `Kick it at number ${numberWord(c.n)}!`;
  },
  _newCall() {
    const M = this.M;
    const countOn = M.countOn && this.done >= Math.ceil(M.calls * 2 / 3);
    let n;
    do { n = 1 + Math.floor(Math.random() * (countOn ? M.slots - 1 : M.slots)) + (countOn ? 1 : 0); } while (n === this.lastN);
    this.lastN = n;
    this.call = { n, a: countOn ? n - 1 : 0, wrongs: 0 };
    // New numbers, with the called one somewhere you aren't standing, so you have to move.
    const nums = this.targets.map((_, i) => i + 1);
    for (let i = 0; i < 20; i++) {
      shuffle(nums);
      if (nums[this.lane] !== n) break;
    }
    this.targets.forEach((t, i) => { t.n = nums[i]; t.appear = 0; t.pop = 0; t.wobble = 0; });
    this.message = this._callLine();
    say(this.message, { force: true });
    this.phase = 'ready'; this.clock = 0.8; this.idle = 0; this.armed = false;
  },
  _glow(t) { return this.call && t.n === this.call.n && this.call.wrongs >= this.M.glowAfter; },

  _shoot(side) {
    sfx.kick();
    const M = this.M;
    let hit = null;
    if (this.kid) hit = this.targets[this.lane];
    else {
      for (const t of this.targets) if (Math.abs(this.aimX - t.x) <= M.r + M.assist) hit = t;
    }
    const to = hit ? { x: hit.x, y: TY } : { x: this.aimX, y: TY + 35 };
    this.ball = { from: { x: this.figX + (side ? 14 : -14), y: FEET_Y - BALL_R }, to, p: 0, hit };
    this.phase = 'flight'; this.clock = 0.6; this.idle = 0;
  },
  _land() {
    const { hit, to } = this.ball, c = this.call;
    this.bulge = { x: to.x, y: to.y, life: 1 };
    if (hit && hit.n === c.n) {
      this.done++;
      if (c.wrongs === 0) this.firstKick++;
      hit.pop = 1;
      this.particles = Array.from({ length: 36 }, (_, i) => ({ x: hit.x, y: TY, vx: Math.cos(i * 2.4) * (90 + Math.random() * 220),
        vy: -120 - Math.random() * 260, life: 1.4, color: SLOT_COLORS[i % SLOT_COLORS.length] }));
      sfx.goal();
      this.flash = 1.2;
      this.message = 'GOAL!';
      say(`Goal! ${pick(PRAISE)}`, { force: true });
      this.phase = 'goal'; this.clock = 2.2;
    } else if (hit) {
      c.wrongs++;
      hit.wobble = 1;
      sfx.boing();
      const right = this.targets.find((t) => t.n === c.n);
      const dir = right.x < hit.x ? 'left' : 'right';
      const hint = c; // (its own name: tools/voice-lines.mjs writes these sentences out in full)
      const find = c.a && c.wrongs >= 2 ? `One more than ${numberWord(hint.a)} is ${numberWord(hint.n)}!`
        : c.a ? `Find one more than ${numberWord(c.a)}.` : `Find number ${numberWord(c.n)}.`;
      this.message = `That's number ${numberWord(hit.n)}!`;
      say(`That's number ${numberWord(hit.n)}! ${find} Step to your ${dir}!`, { force: true });
      this.phase = 'again'; this.clock = 1.4;
    } else {
      c.wrongs++;
      this.message = 'So close! Kick it again!';
      say(this.message, { force: true });
      this.phase = 'again'; this.clock = 1.2;
    }
    this.ball = null;
  },
  _finish() {
    this.phase = 'results';
    const M = this.M;
    const stars = this.firstKick >= M.calls * 0.8 ? 3 : this.firstKick >= M.calls * 0.5 ? 2 : 1;
    saveResult(STRIKER_ID, { score: this.firstKick, stars, duration: this.time }, this.kid);
    const best = topScores(STRIKER_ID, this.kid)[0]?.score || this.firstKick;
    const first = this.firstKick === 1 ? ' One goal on the first kick!'
      : this.firstKick > 1 ? ` ${numberWord(this.firstKick)} goals on the first kick!` : '';
    this.engine.finish({
      title: 'Super striking!', stars,
      line: `${M.calls} goals · ${this.firstKick} on the first kick · Best: ${best}`,
      say: `Well done! You scored ${numberWord(M.calls)} goals!${first}`,
      again: { onClick: () => this.reset() },
      extra: this.host.switchButtons('striker'),
    });
  },

  update(dt, input) {
    this._track(input);
    if (this.phase === 'results') return;
    this.time += dt; this.flash = Math.max(0, this.flash - dt);
    for (const p of this.particles) { p.x += p.vx * dt; p.y += p.vy * dt; p.vy += 420 * dt; p.life -= dt; }
    this.particles = this.particles.filter((p) => p.life > 0);
    for (const t of this.targets) { t.appear = Math.min(1, t.appear + dt * 3); t.wobble = Math.max(0, t.wobble - dt * 1.5); if (t.pop) t.pop += dt; }
    if (this.bulge && (this.bulge.life -= dt * 1.6) <= 0) this.bulge = null;
    const placed = this._place(dt);
    // Feet out of view: say so (after a moment), rather than leave a kick that never comes.
    const feet = this._seen(27) && this._seen(28);
    this.feetGone = placed && !feet ? this.feetGone + dt : 0;
    if (this.feetGone > 1.5 && this.feetGone - dt <= 1.5) {
      this.message = 'Step back so the camera can see your feet.';
      say(this.message, { force: true });
    }
    const kick = this._kick(dt);
    this.clock -= dt;
    if (this.phase === 'intro' && this.clock <= 0) this._newCall();
    else if (this.phase === 'ready' && this.clock <= 0) { this.phase = 'aim'; }
    else if (this.phase === 'aim') {
      this.idle += dt;
      if (kick != null) this._shoot(kick);
      else if (this.idle > 9) { this.idle = 0; this.message = this._callLine(); say(this.message, { force: true }); }
    } else if (this.phase === 'flight') {
      this.ball.p = clamp(1 - this.clock / 0.6, 0, 1);
      if (this.clock <= 0) this._land();
    } else if (this.phase === 'again' && this.clock <= 0) {
      this.phase = 'aim'; this.idle = 0; this.message = this._callLine();
    } else if (this.phase === 'goal' && this.clock <= 0) {
      if (this.done >= this.M.calls) this._finish();
      else this._newCall();
    }
  },

  // ---------- drawing ----------
  _target(c, t) {
    const R = this.M.r;
    if (t.pop) {
      // Popped: a ring that bursts outward and fades.
      if (t.pop > 0.6) return;
      c.save(); c.globalAlpha = 1 - t.pop / 0.6; c.strokeStyle = t.color; c.lineWidth = 10 * (1 - t.pop);
      c.beginPath(); c.arc(t.x, TY, R * (1 + t.pop * 1.4), 0, Math.PI * 2); c.stroke(); c.restore();
      return;
    }
    const s = 1 - Math.pow(1 - t.appear, 3);
    const glow = this._glow(t) && this.phase !== 'goal';
    c.save(); c.translate(t.x + Math.sin(t.wobble * 30) * 10 * t.wobble, TY); c.scale(s, s);
    if (glow) {
      c.save(); c.globalAlpha = 0.45 + 0.25 * Math.sin(this.time * 6); c.fillStyle = '#ffe39a';
      c.beginPath(); c.arc(0, 0, R * 1.28, 0, Math.PI * 2); c.fill(); c.restore();
    }
    oval(c, 0, 0, R, R, t.color);
    oval(c, 0, 0, R * 0.8, R * 0.8, '#fff8e7');
    oval(c, 0, 0, R * 0.62, R * 0.62, t.color);
    oval(c, 0, 0, R * 0.48, R * 0.48, '#fff8e7');
    c.font = `900 ${Math.round(R * 0.95)}px ui-rounded, system-ui, sans-serif`;
    c.textAlign = 'center'; c.textBaseline = 'middle'; c.fillStyle = '#20324a';
    c.fillText(String(t.n), 0, R * 0.04);
    c.restore();
  },
  _figure(c) {
    if (!this.bodyW) return;
    const la = this._seen(27), ra = this._seen(28), lh = this._seen(23), rh = this._seen(24);
    const ys = [27, 28, 31, 32].map((i) => this._seen(i)?.y).filter((y) => y != null);
    const fx = la && ra ? (la.x + ra.x) / 2 : lh && rh ? (lh.x + rh.x) / 2 : 500;
    const baseY = ys.length ? Math.max(...ys) : (lh?.y ?? 400) + this.bodyW * 2.2;
    const k = FIG_SW / this.bodyW;
    const P = (i) => { const p = this._seen(i); return p && { x: this.figX + (p.x - fx) * k, y: FEET_Y + (p.y - baseY) * k }; };
    c.save(); c.globalAlpha = 0.6; c.strokeStyle = '#b9f1ed'; c.fillStyle = '#b9f1ed'; c.lineWidth = 15; c.lineCap = 'round';
    oval(c, this.figX, FEET_Y + 4, 46, 9, 'rgba(10,40,20,.5)');
    c.fillStyle = '#b9f1ed';
    for (const [a, b] of LIMBS) { const p = P(a), q = P(b); if (!p || !q) continue; c.beginPath(); c.moveTo(p.x, p.y); c.lineTo(q.x, q.y); c.stroke(); }
    const torso = [11, 12, 24, 23].map(P);
    if (torso.every(Boolean)) { c.beginPath(); torso.forEach((p, n) => (n ? c.lineTo(p.x, p.y) : c.moveTo(p.x, p.y))); c.closePath(); c.fill(); }
    const head = P(0); if (head) oval(c, head.x, head.y, 15, 18, '#b9f1ed');
    c.restore();
  },
  // The soccer ball sprite (spinning frames), or a drawn ball until the atlas has loaded.
  _ball(c, x, y, r, spin) {
    c.save(); c.translate(x, y); c.rotate(spin);
    if (drawGameSprite(c, 'soccer-ball', Math.floor(spin * 1.5), -r * 1.24, -r * 1.24, r * 2.48)) { c.restore(); return; }
    oval(c, 0, 0, r, r, '#fff8e7');
    c.fillStyle = '#30343b'; c.beginPath();
    for (let i = 0; i < 5; i++) { const a = i * Math.PI * 2 / 5 - Math.PI / 2; c.lineTo(Math.cos(a) * r * 0.45, Math.sin(a) * r * 0.45); }
    c.closePath(); c.fill();
    c.strokeStyle = '#c9c2b0'; c.lineWidth = 1.5; c.beginPath(); c.arc(0, 0, r * 0.95, 0, Math.PI * 2); c.stroke();
    c.restore();
  },
  render(c, input) {
    const { W, H } = input;
    c.save(); c.scale(W / 1000, H / 650);
    if (!this._bg || this._bg.width !== Math.round(W) || this._bg.height !== Math.round(H)) {
      this._bg = document.createElement('canvas');
      this._bg.width = Math.round(W); this._bg.height = Math.round(H);
      const g = this._bg.getContext('2d'); g.scale(W / 1000, H / 650);
      drawFrontStadium(g); drawFrontGoal(g);
    }
    c.drawImage(this._bg, 0, 0, 1000, 650);
    // The net bulges back where the ball went in.
    if (this.bulge) {
      const b = this.bulge, g = c.createRadialGradient(b.x, b.y, 0, b.x, b.y, 110);
      g.addColorStop(0, `rgba(255,255,255,${0.45 * b.life})`); g.addColorStop(1, 'rgba(255,255,255,0)');
      c.fillStyle = g; c.beginPath(); c.arc(b.x, b.y, 110, 0, Math.PI * 2); c.fill();
    }
    if (this.call) for (const t of this.targets) this._target(c, t);
    drawFrontPosts(c);
    this._figure(c);
    // The ball: at your feet, with a dotted line to where it would go; then flying in.
    const aiming = ['ready', 'aim', 'again'].includes(this.phase) && this.bodyW;
    if (aiming) {
      const bx = this.figX, by = FEET_Y - BALL_R;
      c.save(); c.strokeStyle = 'rgba(255,243,200,.75)'; c.lineWidth = 4; c.setLineDash([4, 14]); c.lineCap = 'round';
      c.beginPath(); c.moveTo(bx, by - BALL_R); c.quadraticCurveTo((bx + this.aimX) / 2, (by + TY) / 2 - 60, this.aimX, TY); c.stroke(); c.restore();
      this._ball(c, bx, by, BALL_R, 0);
    }
    if (this.ball) {
      const { from, to, p } = this.ball;
      const x = from.x + (to.x - from.x) * p, y = from.y + (to.y - from.y) * p - Math.sin(p * Math.PI) * 70;
      this._ball(c, x, y, BALL_R * (1 - 0.45 * p), p * 9);
    }
    for (const p of this.particles) { c.save(); c.globalAlpha = clamp(p.life, 0, 1); c.fillStyle = p.color; c.fillRect(p.x - 4, p.y - 6, 8, 12); c.restore(); }
    text(c, 'STRIKER', 500, 49, 32);
    text(c, `${this.done} / ${this.M.calls} GOALS`, 500, 87, 22, '#b9f1ed');
    text(c, this.message, 500, 133, this.flash > 0 ? 40 : 25, this.flash > 0 ? '#ffe39a' : '#fff7df');
    c.restore();
  },
};
