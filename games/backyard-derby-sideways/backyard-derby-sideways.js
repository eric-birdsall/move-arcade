// Backyard Derby Sideways: Backyard Derby 3D for a batter standing side-on to the screen, like a real
// batter facing the pitcher. Same backyard, Bear, fielders and timing rules (world.js, hud.js and
// sense.js live in ../backyard-derby-3d/); what's new is how the swing is read (side-sense.js,
// tested by tools/test-backyard-derby-sideways.mjs): the bat runs along the forearms from the hands,
// and a swing only counts when the bat turns toward the plate fast, the hands drive forward and the
// lead elbow straightens. The ring sits out over the plate, on the side the chest faces.
//
// While the player faces the screen instead, Bear waits and the voice asks them to stand sideways.
// The ring, the bat and the player stay flat on the 1000 × 650 playfield; the ball flies in 3D.

import { say } from '../../engine/voice.js';
import { settings } from '../../engine/settings.js';
import { saveResult, topScores } from '../../engine/storage.js';
import { drawSword } from '../../engine/sword.js';
import { numberWord } from '../../engine/voice-key.js';
import { MODES, SWINGS, SideBatter, SideJudge, planPitch, sideRingSpot, outcome, clamp } from './side-sense.js';
import { drawRing, drawSwingRow, drawPoseSilhouette, text, burst, stepParticles, drawParticles } from '../backyard-derby-3d/hud.js';
import { getWorld } from '../backyard-derby-3d/world.js';

const ID = 'backyard-derby-sideways';
// A hit, in seconds: the flight, the landing (or catch) and the camera coming back.
const TIMES = { homer: { fly: 2.6, land: 1.9 }, fly: { fly: 2.3, land: 1.3 }, ground: { fly: 1.6, land: 1.3 } };
const BACK = 1.0;
const INTRO_S = 4.2;
const AWAY_FIRST = 1, AWAY_EVERY = 8;
const HINTS = {
  early: 'Wait for it. Swing when it gets close!',
  late: 'Swing a little sooner!',
  spot: 'Swing your bat out through the ring!',
};
// After a hit that's caught or fielded: well hit, and how to make it a home run.
const OUTS = {
  fly: { early: 'Nice hit! They caught it. Swing a tiny bit later!', late: 'Nice hit! They caught it. Swing a tiny bit sooner!' },
  ground: { early: 'Nice hit! A ground ball. Swing a tiny bit later!', late: 'Nice hit! A ground ball. Swing a tiny bit sooner!' },
};
const TURN_FIRST = 0.8, TURN_EVERY = 8; // asking a player who faces the screen to stand sideways
const READY = 'Stand sideways like a batter. Swing when the ball gets to the ring!';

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

export const backyardDerbySideways = {
  title: 'Backyard Derby Sideways',

  // The bat stands in for the hand glows while batting; the engine draws them on the results card.
  get drawsHands() {
    const s = this.engine?.state;
    return (s === 'running' || s === 'grace') && this.phase !== 'results';
  },
  get wantsMask() { return settings.feed === 'dim' || settings.feed === 'bright'; },
  // Hands together on a bat, side-on, can look like the crossed-forearms pause sign: off while batting sideways.
  get blocksPauseX() { return !!this.batter?.sideways && this.phase !== 'results'; },

  start(engine) {
    this.engine = engine;
    engine.ui.prompt(null);
    this.world = getWorld();
    this.world.onPop = () => sfx.pop();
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
    this.batter = new SideBatter(this.m);
    this.judge = new SideJudge(this.m);
    this.results = []; // 'hit' (home run) | 'out' | 'miss' per swing
    this.homers = 0; this.takes = 0;
    this.time = 0; this.phase = 'intro'; this.clock = INTRO_S;
    this.pitch = null; this.ring = null; this.ball = null; this.hr = null;
    this.particles = [];
    this.wave = 0; this.follow = 0; this.away = 0; this.boardFlash = 0;
    this.fanCheer = 0; this.fanHolds = false; this.autoSwing = false;
    this.world.endHit(); this.world.setPitch(null);
    this.turnT = 0;
    this.message = READY;
    this.engine.finish(null);
    say('Hit a home run! Stand sideways like a batter, and swing your bat when the ball gets to the ring.', { force: true });
  },

  onPause() {
    // Throw the same pitch again after a pause, with a fresh windup.
    if (this.phase === 'pitch' || this.phase === 'windup') {
      this.phase = 'windup'; this.clock = this.m.windup; this.ball = null;
      this.world.setPitch(null);
    }
  },

  // ---------- the player ----------
  // Shoulders and hips on the playfield, for placing the ring. Side-on the far shoulder can hide
  // behind the near one, so either shoulder will do. Close (no hips): estimated.
  _body(input) {
    const p = input.player, m = p?.metrics;
    if (!p?.present || !m || !input.view?.box) return null;
    const sh = [p.lm[11], p.lm[12]].filter((q) => q.v > 0.5);
    if (!sh.length) return null;
    const c = { x: sh.reduce((a, q) => a + q.x, 0) / sh.length, y: sh.reduce((a, q) => a + q.y, 0) / sh.length };
    const s = input.view.toScreen(c);
    const x = (s.x / input.W) * 1000, shoulderY = (s.y / input.H) * 650;
    const unit = (this.batter._unit / input.H) * 650 || (m.scale / input.view.box.h) * 650;
    const hipY = m.hipMid ? (input.view.toScreen(m.hipMid).y / input.H) * 650 : shoulderY + unit * 1.3;
    return { x, shoulderY, hipY, unitX: unit * (1000 / 650) * (input.H / input.W) };
  },

  _ring(body) {
    return sideRingSpot(this.pitch.height, { ...body, x: body.x + this.pitch.dx * 0.5 }, this.batter.facing, body.unitX);
  },

  // The elbows and hands make the bat (side-sense.js), in screen px; the judge gets it in playfield units.
  _bat(input) {
    const p = input.player;
    if (!input.view?.box) return null;
    const P = p?.present ? p.lm.map((q) => { const s = input.view.toScreen(q); return { x: s.x, y: s.y, v: q.v }; }) : null;
    const unit = p?.metrics ? (p.metrics.scale / input.view.box.h) * input.H : 0;
    const b = this.batter.update(P, this.time, input.dt, unit, input.H);
    if (!b.visible) return { visible: false };
    const X = 1000 / input.W, Y = 650 / input.H;
    return {
      visible: true, hx: b.hx * X, hy: b.hy * Y, tx: b.tx * X, ty: b.ty * Y,
      phx: b.phx * X, phy: b.phy * Y, ptx: b.ptx * X, pty: b.pty * Y,
      active: this.batter.active, swing: this.batter.swing,
    };
  },

  // ---------- the round ----------
  _next(input) {
    if (this.results.length >= SWINGS) { this._finish(); return; }
    const body = this._body(input);
    if (!body) { this.phase = 'wait'; this.away = 0; return; }
    this.pitch = planPitch(this.m, this.results.length);
    this.ring = this._ring(body);
    this.phase = 'windup'; this.clock = this.m.windup; this.ball = null;
    if (this.pitch.loopy) say('Here comes a slow one!');
  },

  _release() {
    this.phase = 'pitch';
    this.judge.start(this.time, this.pitch.flight, this.ring);
    this.from3 = this.world.releasePoint();
    this.to3 = this.world.strikePoint(this.ring.x, this.ring.y);
    this.r3 = this.world.sizeAt(this.to3, this.m.ballR);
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
    this.hr.spot = this.world.startHit(contact.x, contact.y, o);
    this.phase = 'inplay';
    this.ball = null;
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
    const bat = this._bat(input);
    this.bat = bat;
    this.particles = stepParticles(this.particles, dt);
    this.wave = Math.max(0, this.wave - dt);
    this.follow = Math.max(0, this.follow - dt * 2.2);
    this.boardFlash = Math.max(0, this.boardFlash - dt);
    this.fanCheer = Math.max(0, this.fanCheer - dt);
    this._step(dt, input, bat);

    // The 3D world follows along.
    const hr = this.hr;
    const windup = this.phase === 'windup' ? 1 - Math.max(0, this.clock) / this.m.windup : -1;
    const view = this.phase === 'intro' ? { intro: 1 - this.clock / INTRO_S } : hr ? { stage: hr.stage, u: hr.u } : null;
    if (hr) this.world.hitFrame(hr.stage, hr.u, dt, this.time);
    if (this.phase === 'pitch' && this.ball) this.world.setPitch(this.ball.p, this.from3, this.to3, this.r3, this.pitch.loopy);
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
      if (this._body(input)) { this.message = READY; this._next(input); return; }
      const was = this.away; this.away += dt;
      this.message = 'Step into view to bat!';
      if ((was < AWAY_FIRST && this.away >= AWAY_FIRST) || (was >= AWAY_FIRST && Math.floor((was - AWAY_FIRST) / AWAY_EVERY) < Math.floor((this.away - AWAY_FIRST) / AWAY_EVERY))) say('Step into view to bat.');
      return;
    }

    if (this.phase === 'windup') {
      const body = this._body(input);
      if (!body) { this.phase = 'wait'; this.away = 0; return; }
      // Facing the screen: Bear holds the ball, and the voice asks for a batter's stance.
      if (!this.batter.sideways) {
        const was = this.turnT; this.turnT += dt;
        this.clock = this.m.windup;
        if (this.turnT >= TURN_FIRST) this.message = 'Stand sideways, like a batter!';
        if ((was < TURN_FIRST && this.turnT >= TURN_FIRST) || (was >= TURN_FIRST && Math.floor((was - TURN_FIRST) / TURN_EVERY) < Math.floor((this.turnT - TURN_FIRST) / TURN_EVERY))) say('Stand sideways, like a batter!');
      } else if (this.turnT) { this.turnT = 0; this.message = READY; }
      // The ring follows you until the ball is thrown.
      const to = this._ring(body);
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
        this.message = READY;
        this._next(input);
      }
      return;
    }

    if (this.phase === 'miss' || this.phase === 'take') {
      if ((this.clock -= dt) <= 0) this._next(input);
    }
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
      g.globalCompositeOperation = 'source-over';
      c.save(); c.globalAlpha = alpha * (settings.feed === 'dim' ? 0.6 : 0.85);
      c.drawImage(this._cut, 0, 0, 1000, 650); c.restore();
      return;
    }
    const pts = input.player.lm.map((q) => { const s = input.view.toScreen(q); return { x: (s.x / W) * 1000, y: (s.y / H) * 650, v: q.v }; });
    drawPoseSilhouette(c, pts, 0.3 * alpha);
  },

  // The tracked lead arm (shoulder, elbow, wrist) and the grip, faint, so you can see what the bat follows.
  _drawJoints(c, H) {
    const j = this.batter.joints;
    if (!j || !this.batter.blade.visible) return;
    const r = Math.max(4, H * 0.009);
    c.save();
    c.lineCap = 'round'; c.lineWidth = r * 1.2; c.strokeStyle = 'rgba(255,255,255,0.35)';
    const arm = j.lead.ok ? j.lead : j.back;
    if (arm.ok) {
      c.beginPath(); c.moveTo(arm.sh.x, arm.sh.y); c.lineTo(arm.el.x, arm.el.y); c.lineTo(arm.wr.x, arm.wr.y); c.stroke();
      c.fillStyle = this.batter.elbow > 2.4 ? '#fff36b' : 'rgba(255,255,255,0.7)'; // lights up as the elbow straightens
      c.beginPath(); c.arc(arm.el.x, arm.el.y, r * 1.3, 0, Math.PI * 2); c.fill();
    }
    c.restore();
  },

  render(c, input) {
    const { W, H } = input;
    // The 3D backyard fills the screen.
    this.world.render(c, W, H);

    // You at home plate (faded while the camera chases a home run), then the ring.
    const hr = this.hr;
    const away = this.phase === 'intro' ? clamp(this.clock / INTRO_S * 1.4, 0, 1) : 0;
    const fade = hr ? (hr.stage === 'back' ? hr.u : 0) : 1 - away;
    c.save(); c.scale(W / 1000, H / 650);
    this._drawPlayer(c, input, fade);
    if (this.ring && (this.phase === 'windup' || this.phase === 'pitch')) {
      const glow = this.phase === 'pitch' ? clamp(1 - Math.abs(this.time - this.judge.sweet) / this.m.window, 0, 1) : 0;
      drawRing(c, this.ring, this.m.ring, { p: this.phase === 'pitch' ? this.ball?.p ?? -1 : -1, glow, t: this.time });
    }
    c.restore();

    // The pitched ball flies in front of you.
    if (this.phase === 'pitch') this.world.renderFront(c, W, H);

    c.save(); c.scale(W / 1000, H / 650);
    drawParticles(c, this.particles);
    c.restore();
    c.save(); c.globalAlpha = fade;
    if (this.phase !== 'results') {
      this._drawJoints(c, H);
      drawSword(c, this.batter, { color: this.batter.swing?.committed && this.batter.active ? '#fff36b' : '#ffcf6b', H });
    }
    c.restore();

    // The ten swings, and what to do.
    c.save(); c.scale(W / 1000, H / 650);
    drawSwingRow(c, this.results, SWINGS, this.time);
    if (this.phase !== 'results') text(c, this.message, 500, 96, this.message === 'HOME RUN!' ? 44 : 26, this.message === 'HOME RUN!' ? '#fff36b' : '#fffbe8');
    if (this.engine.sim && this.phase !== 'results') text(c, 'Hold T to stand sideways · Space = perfect swing', 500, 632, 15, '#ffffffcc');
    c.restore();
  },
};
