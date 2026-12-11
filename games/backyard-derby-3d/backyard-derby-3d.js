// Backyard Derby 3D: a home run derby in a three.js backyard (world.js). Bear pitches from the mound;
// you swing your hands (or a soft foam bat) across your body when the ball reaches the ring.
// Timing decides the hit (sense.js, tested by tools/test-backyard-derby-3d.mjs): right on time is a
// home run, a bit off is a fly ball that a fielder catches or a ground ball they scoop up. Early hits
// are pulled the way you swing, late ones go the other way, so the ball can go anywhere in the park.
// The camera chases every hit; home runs can splash into the pool, bounce off the hot-air balloon,
// ring the scoreboard or land in a fan's glove on a roof.
//
// The ring, the bat and the player stay flat on the 1000 × 650 playfield (hud.js); the ball flies
// in 3D to the point just in front of the camera behind the ring.
//
// Keeping the ball easy to follow: you're drawn a little left of where you stand (LEFT), so the
// pitch comes in over open field; while a pitch is on its way you turn into a darker see-through
// ghost (this.ghost); and the ball has a dark outline and a bright trail (world.js).
//
// The ball comes to a spot in front of you, not into your body: the ring is a hoop floating over a
// home plate drawn on the ground in front of you, a little toward the side your bat is cocked on
// (this.side, SIDE_OFF); the ball's shadow runs along the ground to the plate; and a pitch you don't
// hit flies on past your hip into a catcher's mitt at the bottom corner.

import { say } from '../../engine/voice.js';
import { settings } from '../../engine/settings.js';
import { saveResult, topScores } from '../../engine/storage.js';
import { VirtualSword, drawSword } from '../../engine/sword.js';
import { numberWord } from '../../engine/voice-key.js';
import { MODES, SWINGS, SwingJudge, planPitch, ringSpot, outcome, clamp } from './sense.js';
import { drawRing, drawPlate, drawBallShadow, drawMitt, drawSwingRow, drawPoseSilhouette, text, burst, stepParticles, drawParticles } from './hud.js';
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
const LEFT = 90; // playfield units: you, the ring and the bat are drawn this far left of where you stand
const GHOST_TAU = 0.25; // s: how quickly you fade to a ghost when Bear winds up, and back after
const SIDE_OFF = 0.6; // body units (≈ shoulder widths): the ring sits this far toward your bat side
const MITT_S = 1.3; // s: the catcher's mitt shows this long after a pitch goes by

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
    this.pitch = null; this.ring = null; this.ball = null; this.hr = null;
    this.particles = [];
    this.wave = 0; this.follow = 0; this.away = 0; this.boardFlash = 0; this.ghost = 0;
    this.side = this.side || 1; this.sideLocked = false; this.mitt = null;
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
    // Feet (for the plate in front of them), when the ankles are in view.
    const ank = [27, 28].map((i) => input.player.lm[i]).filter((q) => q && q.v >= 0.5);
    const feetY = ank.length ? Math.max(...ank.map((q) => (input.view.toScreen(q).y / input.H) * 650)) : null;
    return { x, shoulderY, hipY, unit, feetY };
  },

  // Which side your bat is cocked on (−1 screen left, +1 right): the ring goes that way. Kept
  // unless the bat is clearly over the other side.
  _sideFrom(body) {
    const b = this.bat;
    if (!this.sideLocked && b?.visible) {
      const d = (b.hx + b.tx) / 2 - body.x;
      if (Math.abs(d) > body.unit * 0.3) this.side = Math.sign(d);
    }
    return this.side;
  },
  // Where the ring goes for this pitch: on the torso (sense.js), moved toward your bat side.
  _ringFor(body) {
    return ringSpot(this.pitch.height, { ...body, x: body.x + this.pitch.dx + this._sideFrom(body) * SIDE_OFF * body.unit });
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
    this.sideLocked = false;
    this.ring = this._ringFor(body);
    this.phase = 'windup'; this.clock = this.m.windup; this.ball = null;
    if (this.pitch.loopy) say('Here comes a slow one!');
  },

  _release() {
    this.phase = 'pitch';
    this.judge.start(this.time, this.pitch.flight, this.ring);
    this.from3 = this.world.releasePoint();
    this.to3 = this.world.strikePoint(this.ring.x - LEFT, this.ring.y);
    this.r3 = this.world.sizeAt(this.to3, this.m.ballR);
    // The ball's shadow: from the ground under Bear's hand to the plate, closing in as fast as the
    // ball does (evenly in 1 / depth).
    this.shade = { from: this.world.toPlayfield(this.from3.clone().setY(0)), d0: this.world.depthOf(this.from3), d1: this.world.depthOf(this.to3) };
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
    this.hr.spot = this.world.startHit(contact.x - LEFT, contact.y, o);
    this.phase = 'inplay';
    this.ball = null;
    burst(this.particles, contact.x - LEFT, contact.y, { n: 18, speed: 380, colors: ['#fff36b', '#ffffff'], life: 0.5, gravity: 0, size: 5 });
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
    sfx.mitt();
    this.mitt = { side: this.side, t: 0 };
    this.phase = 'miss'; this.clock = 1.7; this.wave = 1.2;
    this.message = HINTS[res.why] || HINTS.late;
    say(this.message, { force: true });
  },

  _taken() {
    sfx.mitt();
    this.mitt = { side: this.side, t: 0 };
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
    const bat = this._bat(input);
    this.bat = bat;
    this.particles = stepParticles(this.particles, dt);
    this.wave = Math.max(0, this.wave - dt);
    this.follow = Math.max(0, this.follow - dt * 2.2);
    this.boardFlash = Math.max(0, this.boardFlash - dt);
    this.fanCheer = Math.max(0, this.fanCheer - dt);
    this._step(dt, input, bat);
    const pitching = this.phase === 'windup' || this.phase === 'pitch';
    this.ghost += ((pitching ? 1 : 0) - this.ghost) * (1 - Math.exp(-dt / GHOST_TAU));
    if (this.mitt && (this.mitt.t += dt) > MITT_S) this.mitt = null;

    // The 3D world follows along.
    const hr = this.hr;
    const windup = this.phase === 'windup' ? 1 - Math.max(0, this.clock) / this.m.windup : -1;
    const view = this.phase === 'intro' ? { intro: 1 - this.clock / INTRO_S } : hr ? { stage: hr.stage, u: hr.u } : null;
    if (hr) this.world.hitFrame(hr.stage, hr.u, dt, this.time);
    if (this.phase === 'pitch' && this.ball) this.world.setPitch(this.ball.p, this.from3, this.to3, this.r3, this.pitch.loopy, this.side);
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
      // The ring follows you until the ball is thrown (and can still swap sides early in the windup).
      this.sideLocked = this.clock < this.m.windup * 0.5;
      const to = this._ringFor(body);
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

  // Simulator: the mouse lands on the hand drawn LEFT of where you stand (engine/sim.js asks).
  mouseToFrame(m) {
    const { view, W } = this.engine;
    return view.toFrame({ x: m.x + (LEFT * W) / 1000, y: m.y });
  },

  // ---------- drawing ----------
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
      // While a pitch is coming: darker and more see-through, so the white ball shows against you.
      const k = this.ghost;
      if (k > 0.01) { g.globalCompositeOperation = 'source-atop'; g.fillStyle = `rgba(14,26,58,${0.55 * k})`; g.fillRect(0, 0, W, H); }
      g.globalCompositeOperation = 'source-over';
      c.save(); c.globalAlpha = alpha * (settings.feed === 'dim' ? 0.6 - 0.2 * k : 0.85 - 0.3 * k);
      c.drawImage(this._cut, 0, 0, 1000, 650); c.restore();
      return;
    }
    const pts = input.player.lm.map((q) => { const s = input.view.toScreen(q); return { x: (s.x / W) * 1000, y: (s.y / H) * 650, v: q.v }; });
    drawPoseSilhouette(c, pts, alpha * (0.3 + 0.12 * this.ghost), this.ghost);
  },

  render(c, input) {
    const { W, H } = input;
    // The 3D backyard fills the screen.
    this.world.render(c, W, H);

    // You at home plate (faded while the camera chases a home run), then the ring.
    const hr = this.hr;
    const away = this.phase === 'intro' ? clamp(this.clock / INTRO_S * 1.4, 0, 1) : 0;
    const fade = hr ? (hr.stage === 'back' ? hr.u : 0) : 1 - away;
    c.save(); c.scale(W / 1000, H / 650); c.translate(-LEFT, 0);
    this._drawPlayer(c, input, fade);
    // In front of you: the plate on the ground, the ball's shadow running to it, and the far half
    // of the hoop.
    const showRing = this.ring && (this.phase === 'windup' || this.phase === 'pitch');
    const ringOpts = showRing && {
      p: this.phase === 'pitch' ? this.ball?.p ?? -1 : -1, t: this.time,
      glow: this.phase === 'pitch' ? clamp(1 - Math.abs(this.time - this.judge.sweet) / this.m.window, 0, 1) : 0,
    };
    if (showRing) {
      const body = this._body(input);
      const r = this.m.ring;
      const plateY = clamp(body?.feetY != null ? body.feetY + 18 : 615, this.ring.y + r * 0.8 + 25, 625);
      drawPlate(c, this.ring.x, plateY, r);
      if (this.phase === 'pitch' && this.ball && this.shade) {
        const { p } = this.ball, s = this.shade;
        const q = clamp(p, 0, 1), d = s.d0 + (s.d1 - s.d0) * q;
        const w = (1 / d - 1 / s.d0) / (1 / s.d1 - 1 / s.d0); // how far along the screen it's come
        const past = Math.max(0, p - 1);
        const x = s.from.x + LEFT + (this.ring.x - s.from.x - LEFT) * w + this.side * past * 900;
        const y = s.from.y + (plateY - s.from.y) * w + past * 250;
        drawBallShadow(c, x, y, this.m.ballR * 1.1 * (s.d1 / d), clamp(0.3 + 0.7 * q - past * 4, 0, 1));
      }
      drawRing(c, this.ring, r, { ...ringOpts, part: 'back' });
    }
    c.restore();

    // The pitched ball flies in front of you, through the hoop.
    if (this.phase === 'pitch') this.world.renderFront(c, W, H);
    if (showRing) {
      c.save(); c.scale(W / 1000, H / 650); c.translate(-LEFT, 0);
      drawRing(c, this.ring, this.m.ring, { ...ringOpts, part: 'front' });
      c.restore();
    }
    // A pitch that went by: in the catcher's mitt at the bottom corner.
    if (this.mitt) {
      c.save(); c.scale(W / 1000, H / 650);
      c.globalAlpha = clamp((MITT_S - this.mitt.t) / 0.3, 0, 1);
      drawMitt(c, this.mitt.side > 0 ? 905 : 95, 640, this.mitt.t);
      c.restore();
    }

    c.save(); c.scale(W / 1000, H / 650);
    drawParticles(c, this.particles);
    c.restore();
    c.save(); c.globalAlpha = fade; c.translate((-LEFT * W) / 1000, 0);
    if (this.phase !== 'results') drawSword(c, this.swords[this.lead], { color: '#ffcf6b', H });
    c.restore();

    // The ten swings, and what to do.
    c.save(); c.scale(W / 1000, H / 650);
    drawSwingRow(c, this.results, SWINGS, this.time);
    if (this.phase !== 'results') text(c, this.message, 500, 96, this.message === 'HOME RUN!' ? 44 : 26, this.message === 'HOME RUN!' ? '#fff36b' : '#fffbe8');
    if (this.engine.sim && this.phase !== 'results') text(c, 'Mouse swings · B both hands · Space = perfect swing', 500, 632, 15, '#ffffffcc');
    c.restore();
  },
};
