// Backyard Derby 3D: a home run derby in a three.js backyard (world.js). Bear pitches from the mound;
// you swing your hands (or a soft foam bat) across your body when the ball reaches the ring.
// Timing decides the hit (sense.js, tested by tools/test-backyard-derby-3d.mjs): right on time is a
// home run, a bit off is a fly ball that a fielder catches or a ground ball they scoop up. Early hits
// are pulled the way you swing, late ones go the other way, so the ball can go anywhere in the park.
// The camera chases every hit; home runs can splash into the pool, bounce off the hot-air balloon,
// ring the scoreboard or land in a fan's glove on a roof.
//
// The screen is split. The left panel (at least a third of the width) shows you, head to toe, on a
// painted batter's box; the field panel on the right is the 3D backyard, seen from beside the plate.
// A wooden fence post divides them. The pitch flies in 3D out of the field panel's left edge, then a
// flat ball carries on over the post into the ring on your body; a hit flies back over the post.
//
// Swings are judged on the 1000 × 650 playfield as before: the engine's play box mapped onto it, so
// speeds and sizes in sense.js mean what they always did. Only the drawing maps that playfield into
// the left panel (_panels), with a taller crop of the camera picture so the whole swing fits.

import { say } from '../../engine/voice.js';
import { settings } from '../../engine/settings.js';
import { saveResult, topScores } from '../../engine/storage.js';
import { VirtualSword, drawSword } from '../../engine/sword.js';
import { numberWord } from '../../engine/voice-key.js';
import { MODES, SWINGS, SwingJudge, planPitch, ringSpot, outcome, clamp } from './sense.js';
import { drawRing, drawSwingRow, drawPoseSilhouette, drawBatterBox, drawPost, drawBall, text, burst, stepParticles, drawParticles } from './hud.js';
import { getWorld } from './world.js';

const ID = 'backyard-derby-3d';
// A hit, in seconds: the flight, the landing (or catch) and the camera coming back.
const TIMES = { homer: { fly: 2.6, land: 1.9 }, fly: { fly: 2.3, land: 1.3 }, ground: { fly: 1.6, land: 1.3 } };
const BACK = 1.0;
const INTRO_S = 4.2;
const AWAY_FIRST = 1, AWAY_EVERY = 8;
const HINTS = {
  early: 'Wait for it. Swing when it gets close!',
  late: 'Swing a little sooner!',
  spot: 'Swing right through the ring!',
};
// After a hit that's caught or fielded: well hit, and how to make it a home run.
const OUTS = {
  fly: { early: 'Nice hit! They caught it. Swing a tiny bit later!', late: 'Nice hit! They caught it. Swing a tiny bit sooner!' },
  ground: { early: 'Nice hit! A ground ball. Swing a tiny bit later!', late: 'Nice hit! A ground ball. Swing a tiny bit sooner!' },
};
const BAT = 1.6; // bat length in body units (≈ shoulder widths): a kid's foam bat
// The split screen: the left panel's share of the width (never narrower than LEFT_MIN × the height),
// and its crop of the camera picture in body units (≈ shoulder widths): tall enough for the whole
// swing, with the shoulders CROP_TOP of the way down.
const LEFT_SHARE = 1 / 3, LEFT_MIN = 0.55;
const CROP_H = 7, CROP_TOP = 0.26;
// The pitch: the share of its flight spent in 3D, before the flat ball crosses into your panel.
const IN_3D = 0.72;
const BACK_S = 0.22; // a hit's flat ball flying back over the post
const BALL_K = 1.25; // the flat ball, a bit bigger than its playfield size: you're drawn smaller now

// ---------- sound, made in the browser ----------
let AC = null;
function audio() {
  if (!AC) { try { AC = new (window.AudioContext || window.webkitAudioContext)(); } catch { return null; } }
  if (AC.state === 'suspended') AC.resume();
  return AC;
}
function tone(f, d, { type = 'sine', vol = 0.12, slide = 0, at = 0 } = {}) {
  const a = audio(); if (!a) return;
  const t = a.currentTime + at, o = a.createOscillator(), g = a.createGain();
  o.type = type; o.frequency.setValueAtTime(f, t);
  if (slide) o.frequency.exponentialRampToValueAtTime(slide, t + d);
  g.gain.setValueAtTime(0.0001, t); g.gain.exponentialRampToValueAtTime(vol, t + 0.008);
  g.gain.exponentialRampToValueAtTime(0.0001, t + d);
  o.connect(g).connect(a.destination); o.start(t); o.stop(t + d + 0.02);
}
function noise(len, { type = 'bandpass', freq = 1200, q = 0.7, vol = 0.15, attack = 0.005, at = 0, wobble = 0, sweep = 0 } = {}) {
  const a = audio(); if (!a) return;
  const buf = a.createBuffer(1, Math.floor(a.sampleRate * len), a.sampleRate), d = buf.getChannelData(0);
  for (let i = 0; i < d.length; i++) d[i] = (Math.random() * 2 - 1) * (1 + wobble * Math.sin((i / a.sampleRate) * 31));
  const src = a.createBufferSource(), f = a.createBiquadFilter(), g = a.createGain(), t = a.currentTime + at;
  src.buffer = buf; f.type = type; f.frequency.setValueAtTime(freq, t); f.Q.value = q;
  if (sweep) f.frequency.exponentialRampToValueAtTime(sweep, t + len);
  g.gain.setValueAtTime(0.0001, t); g.gain.exponentialRampToValueAtTime(vol, t + attack);
  g.gain.exponentialRampToValueAtTime(0.0001, t + len);
  src.connect(f).connect(g).connect(a.destination); src.start(t);
}
const sfx = {
  whoosh: () => noise(0.35, { freq: 700, sweep: 2400, vol: 0.05, attack: 0.15 }),
  crack: () => { noise(0.12, { type: 'highpass', freq: 1800, vol: 0.5 }); tone(1100, 0.08, { type: 'triangle', vol: 0.18, slide: 700 }); },
  thud: () => { tone(120, 0.18, { type: 'sine', vol: 0.25, slide: 55 }); noise(0.1, { type: 'lowpass', freq: 500, vol: 0.12 }); },
  cheer: () => { noise(2.4, { freq: 1300, vol: 0.16, attack: 0.3, wobble: 0.35 }); [523, 659, 784, 1047].forEach((f, i) => tone(f, 0.3, { type: 'triangle', vol: 0.07, at: 0.1 + i * 0.1 })); },
  pop: (at = 0) => { noise(0.25, { type: 'lowpass', freq: 900, vol: 0.2, at }); tone(300, 0.2, { vol: 0.05, slide: 120, at }); },
  splash: () => noise(0.7, { type: 'lowpass', freq: 3000, sweep: 400, vol: 0.2, attack: 0.02 }),
  boing: () => tone(260, 0.35, { vol: 0.12, slide: 520 }),
  mitt: () => { noise(0.08, { type: 'lowpass', freq: 700, vol: 0.35 }); tone(180, 0.1, { vol: 0.12, slide: 90 }); },
  ding: () => [880, 1320].forEach((f, i) => tone(f, 0.25, { type: 'square', vol: 0.04, at: i * 0.12 })),
};

export const backyardDerby3d = {
  title: 'Backyard Derby 3D',

  // The bat stands in for the hand glows while batting; the engine draws them on the results card.
  get drawsHands() {
    const s = this.engine?.state;
    return (s === 'running' || s === 'grace') && this.phase !== 'results';
  },
  get wantsMask() { return settings.feed === 'dim' || settings.feed === 'bright'; },

  start(engine) {
    this.engine = engine;
    engine.ui.prompt(null);
    this.world = getWorld();
    this.world.onPop = () => sfx.pop();
    this.swords = { right: new VirtualSword(), left: new VirtualSword() };
    this.lead = 'right';
    this._onKey = (e) => {
      if (!this.engine.sim || e.repeat || e.target.closest?.('input, select, textarea')) return;
      if (e.key === ' ') { e.preventDefault(); this.autoSwing = true; }
    };
    addEventListener('keydown', this._onKey);
    this.reset();
  },

  stop() {
    removeEventListener('keydown', this._onKey);
    this.world?.endHit();
    this.world?.setPitch(null);
    this.engine?.ui.prompt(null);
  },

  reset() {
    this.kid = !!this.engine.input?.kidMode;
    this.m = this.kid ? MODES.kid : MODES.normal;
    this.judge = new SwingJudge(this.m);
    this.results = []; // 'hit' (home run) | 'out' | 'miss' per swing
    this.homers = 0; this.takes = 0;
    this.time = 0; this.phase = 'intro'; this.clock = INTRO_S;
    this.pitch = null; this.ring = null; this.ball = null; this.hr = null; this.back = null;
    this.particles = [];
    this.wave = 0; this.follow = 0; this.away = 0; this.boardFlash = 0;
    this.fanCheer = 0; this.fanHolds = false; this.autoSwing = false;
    this.world.endHit(); this.world.setPitch(null);
    this.message = 'Swing when the ball gets to the ring!';
    this.engine.finish(null);
    say('Hit a home run! Swing your bat when the ball gets to the ring.', { force: true });
  },

  onPause() {
    // Throw the same pitch again after a pause, with a fresh windup.
    if (this.phase === 'pitch' || this.phase === 'windup') {
      this.phase = 'windup'; this.clock = this.m.windup; this.ball = null;
      this.world.setPitch(null);
    }
  },

  // ---------- the player ----------
  // Shoulders and hips on the playfield, for placing the ring. Close (no hips): estimated.
  _body(input) {
    const m = input.player?.metrics;
    if (!input.player?.present || !m?.shouldersOk || !input.view?.box) return null;
    const s = input.view.toScreen(m.shoulderMid);
    const x = (s.x / input.W) * 1000, shoulderY = (s.y / input.H) * 650;
    const unit = (m.scale / input.view.box.h) * 650;
    const hipY = m.hipMid ? (input.view.toScreen(m.hipMid).y / input.H) * 650 : shoulderY + unit * 1.3;
    return { x, shoulderY, hipY };
  },

  // Both forearms make a bat; the lead one is the two-handed grip, else the one swinging hardest.
  _bat(input) {
    if (!input.view?.box) return null;
    const r = this.swords.right.update(input, { hand: 'right', length: BAT });
    const l = this.swords.left.update(input, { hand: 'left', length: BAT });
    if (r.visible && r.twoHanded) this.lead = 'right';
    else if (l.visible && l.twoHanded) this.lead = 'left';
    else {
      const cur = this.swords[this.lead].blade, other = this.swords[this.lead === 'right' ? 'left' : 'right'].blade;
      if (!cur.visible && other.visible) this.lead = this.lead === 'right' ? 'left' : 'right';
      else if (other.visible && other.tipSpeed > cur.tipSpeed * 1.4 + 0.2) this.lead = this.lead === 'right' ? 'left' : 'right';
    }
    const b = this.swords[this.lead].blade;
    if (!b.visible) return { visible: false };
    const X = 1000 / input.W, Y = 650 / input.H;
    return {
      visible: true, hx: b.hx * X, hy: b.hy * Y, tx: b.tx * X, ty: b.ty * Y,
      phx: b.phx * X, phy: b.phy * Y, ptx: b.ptx * X, pty: b.pty * Y,
    };
  },

  // ---------- the round ----------
  _next(input) {
    if (this.results.length >= SWINGS) { this._finish(); return; }
    const body = this._body(input);
    if (!body) { this.phase = 'wait'; this.away = 0; return; }
    this.pitch = planPitch(this.m, this.results.length);
    this.ring = ringSpot(this.pitch.height, { ...body, x: body.x + this.pitch.dx });
    this.phase = 'windup'; this.clock = this.m.windup; this.ball = null;
    if (this.pitch.loopy) say('Here comes a slow one!');
  },

  _release() {
    this.phase = 'pitch';
    this.judge.start(this.time, this.pitch.flight, this.ring);
    // Where the 3D ball leaves the field panel: level with the ring, as big as the flat ball there.
    const P = this.panels;
    const ring = this._toLeft(this.ring.x, this.ring.y);
    this.handR = this.m.ballR * BALL_K * P.ay * 0.85;
    const edge = this.world.edgePoint(1 - (2 * (ring.y - P.F.y)) / P.F.h, this.handR, P.F.h);
    this.hand = { x: P.F.x - this.handR * 1.15, y: ring.y };
    this.from3 = this.world.releasePoint();
    this.to3 = edge.p;
    this.r3 = edge.r;
    this.follow = 1;
    this.ball = { p: 0 };
    sfx.whoosh();
  },

  _hit(contact) {
    const o = outcome(this.m, contact, this.ring, this.m.ring);
    this.takes = 0;
    sfx.crack();
    this.world.setPitch(null);
    this.hr = { o, kind: o.kind, stage: 'fly', u: 0 };
    this.hr.spot = this.world.startHit(o);
    this.phase = 'inplay';
    this.ball = null;
    this.back = { x: contact.x, y: contact.y, t: 0 }; // the flat ball flies back over the post
    burst(this.particles, contact.x, contact.y, { n: 18, speed: 380, colors: ['#fff36b', '#ffffff'], life: 0.5, gravity: 0, size: 5 });
    if (o.kind === 'homer') {
      this.results.push('hit');
      this.homers++;
      this.message = 'HOME RUN!';
      say(this.homers === 1 ? 'Home run!' : `Home run! That's ${numberWord(this.homers)}!`, { force: true });
    } else {
      this.results.push('out');
      this.message = ''; // said when it's caught
    }
  },

  _land() {
    const { kind, spot } = this.hr;
    this.world.land();
    if (kind !== 'homer') {
      sfx.mitt();
      this.message = OUTS[kind][this.hr.o.when];
      say(this.message, { force: true });
      return;
    }
    sfx.cheer();
    if (spot === 'pool') sfx.splash();
    if (spot === 'balloon') sfx.boing();
    if (spot === 'scoreboard') { sfx.ding(); this.boardFlash = TIMES.homer.land + BACK; }
    if (spot === 'fan') { this.fanCheer = TIMES.homer.land + BACK; this.fanHolds = true; }
  },

  _missed(res) {
    this.results.push('miss');
    this.takes = 0;
    sfx.thud();
    this.phase = 'miss'; this.clock = 1.7; this.wave = 1.2;
    this.message = HINTS[res.why] || HINTS.late;
    say(this.message, { force: true });
  },

  _taken() {
    sfx.thud();
    this.takes++;
    this.phase = 'take'; this.clock = 1.2;
    if (this.takes >= 2) {
      this.takes = 0;
      this.message = 'Swing your bat when the ball gets close!';
      say(this.message, { force: true });
    }
  },

  _finish() {
    this.phase = 'results';
    this.world.setPitch(null);
    const n = this.homers;
    const before = topScores(ID, this.kid)[0]?.score ?? 0;
    const stars = n >= 7 ? 3 : n >= 4 ? 2 : 1;
    saveResult(ID, { score: n, stars, duration: this.time }, this.kid);
    const best = Math.max(before, n);
    const newBest = n > 0 && n > before;
    const line = n === 0 ? 'Nice swinging! Try again for a home run!' : n === 1 ? 'You hit one home run!' : `You hit ${numberWord(n)} home runs!`;
    const row = document.createElement('div');
    row.style.cssText = 'display:flex;gap:10px;justify-content:center;margin:6px 0 4px';
    for (const r of this.results) {
      const dot = document.createElement('span');
      dot.style.cssText = r === 'hit'
        ? 'width:34px;height:34px;border-radius:50%;background:radial-gradient(circle at 35% 35%,#fff,#efe6cf);box-shadow:0 0 12px 3px #ffd24a'
        : r === 'out' ? 'width:28px;height:28px;margin:3px;border-radius:50%;background:radial-gradient(circle at 35% 35%,#fff,#efe6cf);opacity:.8'
        : 'width:26px;height:26px;margin:4px;border-radius:50%;background:#efe6cf;opacity:.35';
      row.appendChild(dot);
    }
    this.engine.finish({
      title: n >= 1 ? 'What a derby!' : 'Good swinging!', stars,
      line: `${n === 1 ? '1 home run' : `${n} home runs`} · Best: ${best}`,
      say: newBest ? `${line} New best!` : line,
      body: row,
      again: { label: 'Bat again', say: 'Bat again', onClick: () => this.reset() },
    });
  },

  update(dt, input) {
    this.time += dt;
    this._panels(input);
    const bat = this._bat(input);
    this.bat = bat;
    this.particles = stepParticles(this.particles, dt);
    this.wave = Math.max(0, this.wave - dt);
    this.follow = Math.max(0, this.follow - dt * 2.2);
    this.boardFlash = Math.max(0, this.boardFlash - dt);
    this.fanCheer = Math.max(0, this.fanCheer - dt);
    this._step(dt, input, bat);

    // The 3D world follows along.
    if (this.back && (this.back.t += dt) > BACK_S) this.back = null;
    const hr = this.hr;
    const windup = this.phase === 'windup' ? 1 - Math.max(0, this.clock) / this.m.windup : -1;
    const view = this.phase === 'intro' ? { intro: 1 - this.clock / INTRO_S } : hr ? { stage: hr.stage, u: hr.u } : null;
    if (hr) this.world.hitFrame(hr.stage, hr.u, dt, this.time);
    if (this.phase === 'pitch' && this.ball) this.world.setPitch(this.ball.p / IN_3D, this.from3, this.to3, this.r3, this.pitch.loopy);
    else if (this.phase !== 'inplay') this.world.setPitch(null);
    this.world.setScore(this.homers, this.boardFlash);
    this.world.update(dt, this.time, {
      windup, follow: this.follow, dance: hr?.kind === 'homer' ? 1 : 0, wave: this.wave, fanCheer: this.fanCheer, fanHolds: this.fanHolds,
    }, view);
  },

  _step(dt, input, bat) {
    if (this.phase === 'results') return;

    if (this.phase === 'intro') { if ((this.clock -= dt) <= 0) { this.clock = 0; this._next(input); } return; }

    if (this.phase === 'wait') {
      // Nobody at the plate: Bear waits, and the voice says how to come back.
      if (this._body(input)) { this.message = 'Swing when the ball gets to the ring!'; this._next(input); return; }
      const was = this.away; this.away += dt;
      this.message = 'Step into view to bat!';
      if ((was < AWAY_FIRST && this.away >= AWAY_FIRST) || (was >= AWAY_FIRST && Math.floor((was - AWAY_FIRST) / AWAY_EVERY) < Math.floor((this.away - AWAY_FIRST) / AWAY_EVERY))) say('Step into view to bat.');
      return;
    }

    if (this.phase === 'windup') {
      const body = this._body(input);
      if (!body) { this.phase = 'wait'; this.away = 0; return; }
      // The ring follows you until the ball is thrown.
      const to = ringSpot(this.pitch.height, { ...body, x: body.x + this.pitch.dx });
      const k = 1 - Math.exp(-dt / 0.15);
      this.ring = { x: this.ring.x + (to.x - this.ring.x) * k, y: this.ring.y + (to.y - this.ring.y) * k };
      if ((this.clock -= dt) <= 0) this._release();
      return;
    }

    if (this.phase === 'pitch') {
      const p = (this.time - this.judge.release) / this.pitch.flight;
      this.ball = { p };
      let contact = this.judge.frame(this.time, bat, dt);
      // Simulator: Space swings at the perfect moment.
      if (!contact && this.autoSwing && this.engine.sim && this.time >= this.judge.sweet) {
        contact = { t: this.time, dir: Math.random() < 0.5 ? -1 : 1, x: this.ring.x, y: this.ring.y };
        this.judge.contact = contact;
      }
      if (contact) { this.autoSwing = false; this._hit(contact); return; }
      const res = this.judge.result(this.time);
      if (res?.kind === 'miss') this._missed(res);
      else if (res?.kind === 'take') this._taken();
      return;
    }

    if (this.phase === 'inplay') {
      const hr = this.hr, T = TIMES[hr.kind];
      hr.u += dt / (hr.stage === 'fly' ? T.fly : hr.stage === 'land' ? T.land : BACK);
      if (hr.stage === 'fly' && hr.u >= 1) { hr.stage = 'land'; hr.u = 0; this._land(); }
      else if (hr.stage === 'land' && hr.u >= 1) { hr.stage = 'back'; hr.u = 0; }
      else if (hr.stage === 'back' && hr.u >= 1) {
        this.hr = null; this.fanHolds = false;
        this.world.endHit();
        this.message = 'Swing when the ball gets to the ring!';
        this._next(input);
      }
      return;
    }

    if (this.phase === 'miss' || this.phase === 'take') {
      if ((this.clock -= dt) <= 0) this._next(input);
    }
  },

  // ---------- the split screen ----------
  // The left panel L and field panel F (screen px), the camera-frame crop B shown in L, and the map
  // from the playfield to L: x → ax·x + bx, y → ay·y + by.
  _panels(input) {
    const { W, H, view } = input;
    const lw = Math.round(Math.min(W * 0.5, Math.max(W * LEFT_SHARE, H * LEFT_MIN)));
    const L = { x: 0, y: 0, w: lw, h: H }, F = { x: lw, y: 0, w: W - lw, h: H };
    const P = { L, F, B: null, ax: lw / 1000, bx: 0, ay: H / 650, by: 0 };
    const b = view?.box;
    if (!b) return (this.panels = P);
    const scale = view.scale || b.h / 2.4;
    const anchor = view.anchor || { x: b.x + b.w / 2, y: b.y + b.h * 0.6 };
    const vw = view.vw, vh = view.vh, aspect = lw / H;
    let h = Math.min(CROP_H * scale, vh), w = h * aspect;
    if (w > vw) { w = vw; h = w / aspect; }
    const x = clamp(anchor.x - w / 2, 0, vw - w), y = clamp(anchor.y - h * CROP_TOP, 0, vh - h);
    const B = P.B = { x, y, w, h };
    // playfield → engine screen → camera frame → left panel
    P.ax = (b.w / 1000) * (lw / B.w); P.bx = ((b.x - B.x) / B.w) * lw;
    P.ay = (b.h / 650) * (H / B.h); P.by = ((b.y - B.y) / B.h) * H;
    // The batter's box: feet and plate under the shoulders.
    P.feet = { x: ((anchor.x - B.x) / B.w) * lw, y: Math.min(H * 0.95, ((anchor.y + 3.7 * scale - B.y) / B.h) * H) };
    return (this.panels = P);
  },
  _toLeft(x, y) { const P = this.panels; return { x: P.ax * x + P.bx, y: P.ay * y + P.by }; },
  // Simulator: the mouse over the left panel, in mirrored camera-frame px (engine/sim.js asks).
  mouseToFrame(m) {
    const P = this.panels;
    if (!P?.B || this.phase === 'results') return null;
    return { x: P.B.x + ((m.x - P.L.x) / P.L.w) * P.B.w, y: P.B.y + ((m.y - P.L.y) / P.L.h) * P.B.h };
  },

  // ---------- drawing ----------
  _drawPlayer(c, input) {
    const P = this.panels;
    if (settings.feed === 'off' || !input.player?.present || !input.view?.box || !P.B) return;
    const { W, H } = input, { L } = P;
    // Dimmed / Bright: the player cut out of the camera picture, cropped to the panel.
    const video = this.engine.video, mask = this.engine.tracker?.mask;
    if (!this.engine.sim && (settings.feed === 'dim' || settings.feed === 'bright') && video?.readyState >= 2 && mask) {
      if (!this._cut) this._cut = document.createElement('canvas');
      if (this._cut.width !== L.w || this._cut.height !== L.h) { this._cut.width = L.w; this._cut.height = L.h; }
      const g = this._cut.getContext('2d');
      g.setTransform(1, 0, 0, 1, 0, 0); g.clearRect(0, 0, L.w, L.h);
      g.setTransform(L.w / W, 0, 0, L.h / H, 0, 0); // drawCrop fills W × H
      input.view.drawFeed(g, video, P.B);
      g.globalCompositeOperation = 'destination-in';
      input.view.drawCrop(g, mask.canvas, mask.w, mask.h, P.B);
      g.globalCompositeOperation = 'source-over';
      c.save(); c.globalAlpha = settings.feed === 'dim' ? 0.75 : 1;
      c.drawImage(this._cut, L.x, L.y, L.w, L.h); c.restore();
      return;
    }
    const pts = input.player.lm.map((q) => ({ x: L.x + ((q.x - P.B.x) / P.B.w) * L.w, y: L.y + ((q.y - P.B.y) / P.B.h) * L.h, v: q.v }));
    drawPoseSilhouette(c, pts, 0.55);
  },

  // The pitch's flat ball, from the field panel's edge to the ring (and on past it after a miss);
  // a hit's flat ball, from the bat back over the post.
  _drawFlatBall(c) {
    const P = this.panels;
    const end = this.m.ballR * BALL_K * P.ay;
    if (this.phase === 'pitch' && this.ball && this.ball.p > IN_3D && this.hand) {
      const u = (this.ball.p - IN_3D) / (1 - IN_3D); // 0 at the edge, 1 at the ring
      const ring = this._toLeft(this.ring.x, this.ring.y);
      let x = this.hand.x + (ring.x - this.hand.x) * u, y = this.hand.y + (ring.y - this.hand.y) * u;
      y -= Math.sin(Math.PI * Math.min(1, u)) * end * (this.pitch.loopy ? 1.6 : 0.4);
      let alpha = 1;
      if (u > 1) { // missed: on past you, dropping into the catcher's mitt off screen
        const k = u - 1;
        y += k * k * P.L.h * 1.5;
        alpha = clamp(1 - (k - 0.25) / 0.3, 0, 1);
      }
      const r = this.handR + (end - this.handR) * Math.min(1, u);
      if (alpha > 0.01) drawBall(c, x, y, r, this.time * 14, alpha);
    }
    if (this.back) {
      const u = this.back.t / BACK_S, from = this._toLeft(this.back.x, this.back.y);
      const x = from.x + (P.F.x + end * 2 - from.x) * u, y = from.y - Math.sin(Math.PI * u * 0.5) * end * 3;
      drawBall(c, x, y, end * (1 - 0.4 * u), this.time * 20, 1);
    }
  },

  render(c, input) {
    const { W, H } = input;
    if (this.phase === 'results') { this.world.render(c, 0, 0, W, H); return; }
    const P = this._panels(input), { L, F } = P;

    // Right: the 3D backyard.
    this.world.render(c, F.x, F.y, F.w, F.h);

    // Left: you at the plate, and the ring.
    c.save();
    c.beginPath(); c.rect(L.x, L.y, L.w, L.h); c.clip();
    drawBatterBox(c, L, P.feet || { x: L.w / 2, y: L.h * 0.92 }, P.ay * 650 / H);
    this._drawPlayer(c, input);
    if (this.ring && (this.phase === 'windup' || this.phase === 'pitch')) {
      c.save(); c.transform(P.ax, 0, 0, P.ay, P.bx, P.by);
      const glow = this.phase === 'pitch' ? clamp(1 - Math.abs(this.time - this.judge.sweet) / this.m.window, 0, 1) : 0;
      drawRing(c, this.ring, this.m.ring, { p: this.phase === 'pitch' ? this.ball?.p ?? -1 : -1, glow, t: this.time });
      c.restore();
    }
    c.restore();

    // The post between them; the flat ball and the bat may cross it.
    drawPost(c, F.x, H);
    this._drawFlatBall(c);
    c.save(); c.transform(P.ax, 0, 0, P.ay, P.bx, P.by);
    drawParticles(c, this.particles);
    c.restore();
    c.save(); c.transform((P.ax * 1000) / W, 0, 0, (P.ay * 650) / H, P.bx, P.by);
    drawSword(c, this.swords[this.lead], { color: '#ffcf6b', H });
    c.restore();

    // Over the field: the ten swings, and what to do.
    const k = H / 650, fw = F.w / k;
    c.save(); c.translate(F.x, F.y); c.scale(k, k); c.translate((fw - 1000) / 2, 0);
    // The row of swings shrinks on a narrow field panel, clear of the settings button.
    const row = Math.min(1, (fw - 130) / 480);
    c.save(); c.translate(500, 36); c.scale(row, row); c.translate(-500, -36);
    drawSwingRow(c, this.results, SWINGS, this.time);
    c.restore();
    const big = this.message === 'HOME RUN!';
    text(c, this.message, 500, 96, big ? 44 : 26, big ? '#fff36b' : '#fffbe8', { maxW: fw - 40 });
    if (this.engine.sim) text(c, 'Mouse swings · B both hands · Space = perfect swing', 500, 632, 15, '#ffffffcc', { maxW: fw - 40 });
    c.restore();
  },
};
