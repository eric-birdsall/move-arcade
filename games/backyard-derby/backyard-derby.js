// Backyard Derby: a home run derby in first person. Bear pitches from the mound; you swing your hands
// (or a soft foam bat) across your body. The bat on screen sticks out of your hands along your
// forearms (engine/sword.js). Hit the ball as it reaches the ring for a home run: the camera follows
// it over the fence to a random landing spot. Ten swings a round; pitches you don't swing at are
// thrown again. Judging lives in sense.js (tested by tools/test-backyard-derby.mjs), art in draw.js.

import { say } from '../../engine/voice.js';
import { settings } from '../../engine/settings.js';
import { saveResult, topScores } from '../../engine/storage.js';
import { VirtualSword, drawSword } from '../../engine/sword.js';
import { numberWord } from '../../engine/voice-key.js';
import { MODES, SWINGS, SwingJudge, planPitch, ringSpot, ballAt, clamp } from './sense.js';
import * as D from './draw.js';

const ID = 'backyard-derby';
const FLY = 2.2, LAND = 1.7, BACK = 0.7; // home run: flight, landing show, camera back (s)
const INTRO_S = 4.2;
const AWAY_FIRST = 1, AWAY_EVERY = 8;
const HINTS = {
  early: 'Wait for it. Swing when it gets close!',
  late: 'Swing a little sooner!',
  spot: 'Swing right through the ring!',
};
const BAT = 1.6; // bat length in body units (≈ shoulder widths): a kid's foam bat
const pick = (list) => list[Math.floor(Math.random() * list.length)];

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
  ding: () => [880, 1320].forEach((f, i) => tone(f, 0.25, { type: 'square', vol: 0.04, at: i * 0.12 })),
};

export const backyardDerby = {
  title: 'Backyard Derby',

  // The bat stands in for the hand glows while batting; the engine draws them on the results card.
  get drawsHands() {
    const s = this.engine?.state;
    return (s === 'running' || s === 'grace') && this.phase !== 'results';
  },
  get wantsMask() { return settings.feed === 'dim' || settings.feed === 'bright'; },

  start(engine) {
    this.engine = engine;
    engine.ui.prompt(null);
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
    this.engine?.ui.prompt(null);
  },

  reset() {
    this.kid = !!this.engine.input?.kidMode;
    this.m = this.kid ? MODES.kid : MODES.normal;
    this.judge = new SwingJudge(this.m);
    this.results = []; // 'hit' | 'miss' per swing
    this.homers = 0; this.takes = 0;
    this.time = 0; this.phase = 'intro'; this.clock = INTRO_S;
    this.pitch = null; this.ring = null; this.ball = null; this.hr = null;
    this.particles = []; this.fireworks = [];
    this.wave = 0; this.follow = 0; this.away = 0; this.boardFlash = 0; this.balloonWobble = 0;
    this.fanCheer = 0; this.fanHolds = false; this.autoSwing = false; this.lastSpot = null;
    this.message = 'Swing when the ball gets to the ring!';
    this.engine.finish(null);
    say('Hit a home run! Swing your bat when the ball gets to the ring.', { force: true });
  },

  onPause() {
    // Throw the same pitch again after a pause, with a fresh windup.
    if (this.phase === 'pitch' || this.phase === 'windup') {
      this.phase = 'windup'; this.clock = this.m.windup; this.ball = null;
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
    this.from = D.releasePoint();
    this.follow = 1;
    this.ball = { p: 0, x: this.from.x, y: this.from.y, s: 0.12 };
    sfx.whoosh();
  },

  _homer(contact) {
    this.results.push('hit');
    this.homers++;
    this.takes = 0;
    sfx.crack();
    // Pick where it lands on that side of the field, never the same spot twice in a row.
    const side = contact.dir < 0 ? -1 : 1;
    const spots = Object.keys(D.SPOTS).filter((k) => D.SPOTS[k].side === side && k !== this.lastSpot);
    const spot = pick(spots);
    this.lastSpot = spot;
    this.hr = { spot, from: { x: contact.x, y: contact.y }, stage: 'fly', u: 0, landed: false };
    this.phase = 'homer';
    this.ball = null;
    D.burst(this.particles, contact.x, contact.y, { n: 18, speed: 380, colors: ['#fff36b', '#ffffff'], life: 0.5, gravity: 0, size: 5 });
    this.message = 'HOME RUN!';
    say(this.homers === 1 ? 'Home run!' : `Home run! That's ${numberWord(this.homers)}!`, { force: true });
  },

  _land() {
    const { spot } = this.hr, s = D.SPOTS[spot];
    this.hr.landed = true;
    sfx.cheer();
    if (spot === 'pool') { sfx.splash(); D.burst(this.particles, s.x, s.y, { n: 26, speed: 160, colors: ['#bfeeff', '#ffffff', '#6cc9f2'], life: 1, gravity: 420, size: 4 }); }
    if (spot === 'balloon') { sfx.boing(); this.balloonWobble = 1; }
    if (spot === 'scoreboard') { sfx.ding(); this.boardFlash = LAND + BACK; }
    if (spot === 'fan') { this.fanCheer = LAND + BACK; this.fanHolds = true; }
    // Fireworks over the fence.
    for (let i = 0; i < 3; i++) this.fireworks.push({ x: 260 + i * 240 + (Math.random() - 0.5) * 80, y: 300, vy: -360 - Math.random() * 60, delay: i * 0.3, color: ['#ff5a6e', '#ffd24a', '#4aa7ef'][i] });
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
    const bat = this._bat(input);
    this.bat = bat;
    this.particles = D.stepParticles(this.particles, dt);
    for (const f of this.fireworks) {
      if ((f.delay -= dt) > 0) continue;
      f.y += f.vy * dt; f.vy += 260 * dt;
      if (f.vy > -40 && !f.done) {
        f.done = true;
        D.burst(this.particles, f.x, f.y, { n: 34, speed: 170, colors: [f.color, '#fff8d0'], life: 1.3, gravity: 70, size: 3.5 });
        sfx.pop();
      }
    }
    this.fireworks = this.fireworks.filter((f) => !f.done);
    this.wave = Math.max(0, this.wave - dt);
    this.follow = Math.max(0, this.follow - dt * 2.2);
    this.boardFlash = Math.max(0, this.boardFlash - dt);
    this.balloonWobble = Math.max(0, this.balloonWobble - dt * 0.6);
    this.fanCheer = Math.max(0, this.fanCheer - dt);
    if (this.phase === 'results') return;

    if (this.phase === 'intro') { if ((this.clock -= dt) <= 0) this._next(input); return; }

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
      const at = ballAt(p, this.from, this.ring, this.pitch.loopy);
      this.ball = { p, ...at };
      let contact = this.judge.frame(this.time, bat, dt);
      // Simulator: Space swings at the perfect moment.
      if (!contact && this.autoSwing && this.engine.sim && this.time >= this.judge.sweet) {
        contact = { t: this.time, dir: Math.random() < 0.5 ? -1 : 1, x: this.ring.x, y: this.ring.y };
        this.judge.contact = contact;
      }
      if (contact) { this.autoSwing = false; this._homer(contact); return; }
      const res = this.judge.result(this.time);
      if (res?.kind === 'miss') this._missed(res);
      else if (res?.kind === 'take') this._taken();
      return;
    }

    if (this.phase === 'homer') {
      const hr = this.hr;
      hr.u += dt / (hr.stage === 'fly' ? FLY : hr.stage === 'land' ? LAND : BACK);
      if (hr.stage === 'fly' && hr.u >= 1) { hr.stage = 'land'; hr.u = 0; this._land(); }
      else if (hr.stage === 'land' && hr.u >= 1) { hr.stage = 'back'; hr.u = 0; }
      else if (hr.stage === 'back' && hr.u >= 1) {
        this.hr = null; this.fanHolds = false;
        this.message = 'Swing when the ball gets to the ring!';
        this._next(input);
      }
      return;
    }

    if (this.phase === 'miss' || this.phase === 'take') {
      if ((this.clock -= dt) <= 0) this._next(input);
    }
  },

  // ---------- drawing ----------
  _hrBall() {
    const hr = this.hr, s = D.SPOTS[hr.spot];
    if (hr.stage === 'fly') {
      const u = hr.u, e = u * (2 - u); // fast off the bat, slowing as it falls
      const x = hr.from.x + (s.x - hr.from.x) * e;
      const y = hr.from.y + (s.y - hr.from.y) * e - Math.sin(Math.PI * Math.min(1, e)) * 190;
      return { x, y, r: 26 * (1 - u) ** 1.4 + 4, spin: u * 30 };
    }
    if (hr.spot === 'balloon' && hr.stage === 'land') { // bounces off and drops behind the fence
      const u = hr.u;
      return u < 0.7 ? { x: s.x + 70 * u, y: s.y - 40 * Math.sin(Math.PI * u / 0.7 * 0.5) + 300 * u * u, r: 4, spin: u * 20 } : null;
    }
    if (hr.spot === 'pool') return { x: s.x + Math.sin(this.time * 3) * 2, y: s.y + 2, r: 4, spin: 0 };
    return null; // in the scoreboard, or in the fan's glove
  },

  _drawPlayer(c, input, alpha) {
    if (settings.feed === 'off' || !input.player?.present || !input.view?.box) return;
    const { W, H } = input;
    // Dimmed / Bright: the player cut out of the camera picture.
    const video = this.engine.video, mask = this.engine.tracker?.mask;
    if (!this.engine.sim && (settings.feed === 'dim' || settings.feed === 'bright') && video?.readyState >= 2 && mask) {
      if (!this._cut) this._cut = document.createElement('canvas');
      if (this._cut.width !== W || this._cut.height !== H) { this._cut.width = W; this._cut.height = H; }
      const g = this._cut.getContext('2d');
      g.setTransform(1, 0, 0, 1, 0, 0); g.clearRect(0, 0, W, H);
      input.view.drawFeed(g, video);
      g.globalCompositeOperation = 'destination-in';
      input.view.drawCrop(g, mask.canvas, mask.w, mask.h);
      g.globalCompositeOperation = 'source-over';
      c.save(); c.globalAlpha = alpha * (settings.feed === 'dim' ? 0.6 : 0.85);
      c.drawImage(this._cut, 0, 0, 1000, 650); c.restore();
      return;
    }
    const pts = input.player.lm.map((q) => { const s = input.view.toScreen(q); return { x: (s.x / W) * 1000, y: (s.y / H) * 650, v: q.v }; });
    D.drawPoseSilhouette(c, pts, 0.3 * alpha);
  },

  render(c, input) {
    const { W, H } = input;
    c.save(); c.scale(W / 1000, H / 650);

    // Backdrop, zoomed to follow a home run.
    if (!this._bg || this._bg.width !== Math.round(W) || this._bg.height !== Math.round(H)) {
      this._bg = document.createElement('canvas');
      this._bg.width = Math.round(W); this._bg.height = Math.round(H);
      const g = this._bg.getContext('2d'); g.scale(W / 1000, H / 650);
      D.drawPark(g);
    }
    const hr = this.hr;
    const cam = hr ? D.followCam(hr.stage, hr.u, D.SPOTS[hr.spot]) : { z: 1, fx: 500, fy: 325 };
    c.save();
    D.applyCam(c, cam);
    c.drawImage(this._bg, 0, 0, 1000, 650);
    D.drawBalloon(c, this.time, this.balloonWobble);
    D.drawScoreboard(c, this.homers, this.boardFlash, this.time);
    D.drawFan(c, this.time, this.fanCheer, this.fanHolds);
    const windup = this.phase === 'windup' ? 1 - Math.max(0, this.clock) / this.m.windup : -1;
    D.drawBear(c, { windup, follow: this.follow, dance: hr ? this.time : 0, wave: this.wave }, this.time);
    if (hr) { const b = this._hrBall(); if (b) D.drawBall(c, b.x, b.y, b.r, b.spin); }
    D.drawParticles(c, this.particles);
    for (const f of this.fireworks) if (f.delay <= 0) { c.fillStyle = f.color; c.fillRect(f.x - 2, f.y - 6, 4, 12); }
    c.restore();

    // You at home plate (faded while the ball flies away), then the ring, the ball and the bat.
    const fade = hr ? (hr.stage === 'back' ? 0.3 + 0.7 * hr.u : 0.3) : 1;
    this._drawPlayer(c, input, fade);
    if (this.ring && (this.phase === 'windup' || this.phase === 'pitch')) {
      const glow = this.phase === 'pitch' ? clamp(1 - Math.abs(this.time - this.judge.sweet) / this.m.window, 0, 1) : 0;
      D.drawRing(c, this.ring, this.m.ring, { p: this.phase === 'pitch' ? this.ball?.p ?? -1 : -1, glow, t: this.time });
    }
    const b = this.ball;
    if (b && this.phase === 'pitch') {
      const r = this.m.ballR * b.s;
      const alpha = b.p > 1.15 ? clamp(1 - (b.p - 1.15) / 0.2, 0, 1) : 1;
      if (r > 2) D.drawBall(c, b.x, b.y, r, b.p * 18, alpha);
    }
    c.restore();
    c.save(); c.globalAlpha = fade;
    if (this.phase !== 'results') drawSword(c, this.swords[this.lead], { color: '#ffcf6b', H });
    c.restore();

    // The ten swings, and what to do.
    c.save(); c.scale(W / 1000, H / 650);
    D.drawSwingRow(c, this.results, SWINGS, this.time);
    if (this.phase !== 'results') D.text(c, this.message, 500, 96, this.message === 'HOME RUN!' ? 44 : 26, this.message === 'HOME RUN!' ? '#fff36b' : '#fffbe8');
    if (this.engine.sim && this.phase !== 'results') D.text(c, 'Mouse swings · B both hands · Space = perfect swing', 500, 632, 15, '#ffffffcc');
    c.restore();
  },
};
