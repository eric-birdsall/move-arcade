// Robot Walker: march the cross-crawl way to walk Bolt the delivery robot through town.
// One step = one arm up together with the OPPOSITE knee, then switch sides:
//   orange side: right arm + left knee      blue side: left arm + right knee
// The robot copies your arms and knees live (in the same colours), and every good switch is one
// big stomp forward. Deliver a package at each house, then walk to the charging station.
//
// No-fail: the same side twice makes Bolt hop and wait ("Now the blue side!"); arm and knee on
// the same side make him wobble and giggle; if nothing happens for a while he shows the move.
// Normal mode adds obstacles (puddle / box: lift your knee up high; low branch: reach up high)
// and a marching-band street where steps on the drum beat score extra.
// Legs out of view: one arm up at a time walks him instead.
//
// Keys: 1 = orange step, 2 = blue step, Space = the next step. Touch: tap the left or right half.
// Simulator (?sim=1): R = right hand up, L = left hand up, Z / X = left / right knee
// (Shift for up high), so 'R + Z' then 'L + X' is the march.

import { say } from '../../engine/voice.js';
import { saveResult, topScores } from '../../engine/storage.js';
import { readLimbs, limbLift, CrossCrawl, ARM, KNEE } from './sense.js';
import * as D from './draw.js';
import { drawCameraPreview, cameraPreviewHeight } from '../../engine/camera-preview.js';

const ID = 'robot-walker';
const STEP = 120; // picture px per step
const BEAT = 0.85; // marching-band drum, seconds per beat
const WARM = 4;
const ONES = ['zero', 'one', 'two', 'three', 'four', 'five', 'six', 'seven', 'eight', 'nine', 'ten'];
const words = (n) => ONES[n] ?? String(n);
// Limbs on the camera preview, in Bolt's colours: pair 0 orange (right arm + left leg), pair 1 blue.
const CAM_TRACES = [[[12, 14, 16], D.ORANGE], [[23, 25, 27], D.ORANGE], [[11, 13, 15], D.BLUE], [[24, 26, 28], D.BLUE]];
const clamp = (v, a, b) => Math.max(a, Math.min(b, v));
const rnd = (a, b) => a + Math.random() * (b - a);

const THANKS = ['Thank you, Bolt!', 'Yay, my package!', 'Hooray, it is here!', 'Wow, a present!', 'Beep boop, thank you!'];
const PRAISE = ['Clank, clank! Great marching!', 'Stomp, stomp!', 'What a great robot march!', 'Keep switching sides!'];
const CUE = {
  puddle: 'A puddle! Lift your knee up high to step over it!',
  crate: 'A big box! Lift your knee up high to step over it!',
  branch: 'A low branch! Reach your arm up high to push it away!',
};
const CLEAR = { puddle: 'Over the puddle!', crate: 'Over the box!', branch: 'Pushed it away!' };

let AC = null;
function tone(f, d, { type = 'sine', vol = 0.12, slide = 0, at = 0 } = {}) {
  if (!AC) { try { AC = new (window.AudioContext || window.webkitAudioContext)(); } catch { return; } }
  if (AC.state === 'suspended') AC.resume();
  const t = AC.currentTime + at, o = AC.createOscillator(), g = AC.createGain();
  o.type = type; o.frequency.setValueAtTime(f, t);
  if (slide) o.frequency.exponentialRampToValueAtTime(slide, t + d);
  g.gain.setValueAtTime(0.0001, t); g.gain.exponentialRampToValueAtTime(vol, t + 0.01);
  g.gain.exponentialRampToValueAtTime(0.0001, t + d);
  o.connect(g).connect(AC.destination); o.start(t); o.stop(t + d + 0.02);
}
const sfx = {
  stomp: () => { tone(110, 0.18, { type: 'square', slide: 60, vol: 0.09 }); tone(1400, 0.06, { type: 'triangle', vol: 0.04, at: 0.02 }); },
  boing: () => tone(300, 0.35, { type: 'sine', slide: 700, vol: 0.09 }),
  hop: () => { tone(500, 0.08, { vol: 0.06 }); tone(500, 0.08, { vol: 0.06, at: 0.18 }); },
  deliver: () => [660, 880, 1100, 1320].forEach((f, i) => tone(f, 0.16, { type: 'triangle', vol: 0.07, at: i * 0.09 })),
  clear: () => { tone(400, 0.2, { type: 'triangle', slide: 1200, vol: 0.07 }); },
  splash: () => tone(1200, 0.3, { type: 'sawtooth', slide: 150, vol: 0.03 }),
  drum: (big) => { tone(big ? 90 : 140, 0.14, { type: 'triangle', slide: 50, vol: big ? 0.12 : 0.07 }); },
  charge: () => [523, 659, 784, 1047, 1319].forEach((f, i) => tone(f, 0.25, { type: 'triangle', vol: 0.07, at: i * 0.12 })),
};

// The walk: steps to each house, then the charging station. Obstacles sit between step i and i+1.
function makeCourse(kid) {
  const gaps = kid ? [8, 8, 8] : [11, 11, 11, 11, 11];
  const houses = [];
  let at = WARM;
  for (const g of gaps) { at += g; houses.push({ at, done: false, open: 0, thanks: THANKS[houses.length % THANKS.length] }); }
  const end = at + 4;
  const obst = {};
  const put = (i, type) => { obst[i] = { type, need: kid ? null : type === 'branch' ? 'arm' : 'knee', done: false, t: 0, said: false }; };
  if (kid) put(houses[0].at - 4, 'puddle');
  else {
    const h = houses.map((x) => x.at);
    put(h[0] - 5, 'puddle'); put(h[1] - 6, 'branch'); put(h[1] - 3, 'crate');
    put(h[3] - 7, 'crate'); put(h[3] - 4, 'branch'); put(h[4] - 6, 'puddle'); put(h[4] - 3, 'branch');
  }
  const band = kid ? null : [houses[1].at, houses[2].at];
  const trees = [];
  for (let i = 1; i < end + 6; i += 3) if (!houses.some((x) => Math.abs(x.at - i) < 2) && !obst[i - 1] && !obst[i]) trees.push(i);
  return { houses, end, obst, band, trees };
}

export const robotWalker = {
  title: 'Robot Walker',
  // We draw our own picture of the player; no hand glows over the town while playing.
  get drawsHands() { return ['running', 'grace'].includes(this.engine?.state); },

  start(engine) {
    this.engine = engine;
    this.onKey = (e) => {
      if (!['running', 'grace'].includes(engine.state) || e.target.closest?.('input,select,textarea')) return;
      const k = e.key;
      if (k === '1' || k === '2' || k === ' ') { e.preventDefault(); if (!e.repeat) this.manual.push(k === '1' ? 0 : k === '2' ? 1 : -1); }
    };
    this.onTouch = (e) => {
      if (e.pointerType !== 'touch' || !['running', 'grace'].includes(engine.state) || e.target.closest?.('button,.ma-btn,input,select')) return;
      this.manual.push(e.clientX < innerWidth / 2 ? 1 : 0); // the blue arm is on the left of the screen
    };
    addEventListener('keydown', this.onKey);
    addEventListener('pointerdown', this.onTouch);
    this.reset();
  },

  stop() {
    removeEventListener('keydown', this.onKey);
    removeEventListener('pointerdown', this.onTouch);
  },

  onPause() { this.tracker.reset(); this.manual = []; },
  onResume() { if (this.cue) this._say(this.cue, true); },

  reset() {
    this.kid = !!this.engine.input?.kidMode;
    this.course = makeCourse(this.kid);
    this.tracker = new CrossCrawl();
    this.manual = [];
    this.phase = 'intro'; this.phaseT = 0; this.time = 0; this.playTime = 0;
    this.steps = 0; this.drawX = 0; this.houseIdx = 0;
    this.again = 0; this.wobbles = 0; this.onBeat = 0; this.beatStreak = 0; this.beatT = 0; this.beatHit = 0;
    this.pose = { arm: [0, 0], knee: [0, 0], bob: 0, tilt: 0, mood: 'happy', glowArm: [0, 0], glowKnee: [0, 0], carry: true, light: '#7dffb0', beat: 0 };
    this.stepT = 9; this.stepPair = -1; this.hopT = 0; this.hopPair = 0; this.wobbleT = 0; this.manualT = 0; this.manualPair = 0;
    this.demoT = 0; this.demoPair = 0; this.idle = 0; this.hints = 0;
    this.armsOnly = false; this.noLegsT = 0; this.legsT = 0; this.legsSaid = false;
    this.fx = []; this.prints = []; this.flyPkg = null;
    this.message = ''; this.msgT = 0; this.cue = ''; this.sayUntil = 0; this.nagAt = -9;
    this.engine.finish(null);
    this._say("Hi! I'm Bolt the robot. I walk when you march! Lift one arm and the other knee, then switch sides!", true);
    this.cue = 'Lift one arm and the other knee, then switch sides!';
  },

  // important lines always play; small ones wait for quiet so they don't cut a sentence off.
  _say(text, important = false) {
    const now = this.time;
    if (!important && now < this.sayUntil) return;
    say(text, { force: true });
    this.sayUntil = now + 0.6 + text.length * 0.065;
  },
  _msg(text, speak = false, important = false) {
    this.message = text; this.msgT = 2.4;
    if (speak) this._say(text, important);
  },
  _nag(text) { // corrections: at most one every few seconds
    if (this.time - this.nagAt < 3.5) return;
    this.nagAt = this.time; this._msg(text, true);
  },

  get _want() { return this.tracker.last < 0 ? 0 : 1 - this.tracker.last; },
  get _nextOb() { const o = this.course.obst[this.steps]; return o && !o.done ? o : null; },
  get _band() { const b = this.course.band; return !!b && this.steps >= b[0] && this.steps < b[1] && this.phase === 'walk'; },

  // ---------- stepping ----------
  _event(e) {
    if (e.type === 'step') return this._step(e.pair);
    if (e.type === 'again') {
      this.again++; this.hopT = 0.7; this.hopPair = e.pair; sfx.hop();
      return this._nag(e.pair ? 'Now the orange side!' : 'Now the blue side!');
    }
    if (e.type === 'wobble') {
      this.wobbles++; this.wobbleT = 1.1; sfx.boing();
      return this._nag(this.wobbles % 2 ? 'Boing! That is the same side. Try the other knee!' : 'Wobble wobble! Use the knee on the other side!');
    }
    if (e.type === 'apart') return this._nag('Lift them together! Arm and knee at the same time!');
    if (e.type === 'half') return this._nag(e.missing === 'knee' ? 'Now lift the knee on the other side!' : 'Now lift the arm on the other side!');
    if (e.type === 'low') return this._nag(e.need === 'arm' ? 'Reach up higher!' : 'Lift your knee up higher!');
  },

  _step(p) {
    this.idle = 0; this.demoT = 0;
    this.pose.light = p ? D.BLUE : D.ORANGE;
    if (this.phase === 'intro') this._phase('warm', true);
    if (this.phase !== 'warm' && this.phase !== 'walk') { this.stepT = 0; this.stepPair = p; return; } // a happy stomp in place
    const ob = this._nextOb;
    if (ob) {
      ob.done = true; ob.t = 0; sfx.clear();
      this._msg(CLEAR[ob.type], true);
      if (ob.type === 'puddle') { sfx.splash(); this._burst(this.steps + 0.5, D.GROUND, '#7cc4f5', 16); }
      if (ob.type === 'branch') this._burst(this.steps + 0.7, 300, '#4fae4a', 12);
    }
    this.steps++; this.stepT = 0; this.stepPair = p;
    sfx.stomp();
    const foot = KNEE[p] ? 1 : -1;
    this.prints.push({ x: this.steps + foot * 0.12, side: foot, t: 0 });
    this._burst(this.steps + foot * 0.2, D.GROUND + 4, '#cfc7b6', 6);
    if (this._band) this._beatCheck();

    if (this.phase === 'warm') {
      if (this.steps < WARM) this._say(`${words(this.steps)}!`, true);
      else {
        this._phase('walk');
        this._say("Four! Great marching! Now let's deliver the packages!", true);
        this.cue = "Let's deliver the packages! Lift an arm and the other knee, then switch!";
      }
    } else if (!ob && this.steps % 7 === 0 && !this._nextOb) {
      this._msg(PRAISE[(this.steps / 7) % PRAISE.length], true);
    }

    const h = this.course.houses[this.houseIdx];
    if (h && this.steps === h.at) return this._deliver(h);
    if (this.steps >= this.course.end) return this._phase('finale');
    const next = this._nextOb;
    if (next && !next.said) { next.said = true; this.cue = CUE[next.type]; this._msg(CUE[next.type], true, true); }
  },

  _beatCheck() {
    const ph = this.beatT % BEAT, off = Math.min(ph, BEAT - ph);
    if (off < 0.2) {
      this.onBeat++; this.beatStreak++; this.pose.beat = 0.4;
      this._burst(this.steps, 220, '#ffe066', 8);
      if (this.beatStreak % 4 === 0) this._msg("You're on the beat!", true);
    } else this.beatStreak = 0;
  },

  _deliver(h) {
    this._phase('deliver');
    h.done = true;
    this.flyPkg = { t: 0, h };
    this.pose.carry = false;
    sfx.deliver();
    this._say('Delivered! ' + h.thanks, true);
    this.message = 'Delivered!'; this.msgT = 2.6;
  },

  _phase(ph, quiet = false) {
    this.phase = ph; this.phaseT = 0;
    if (ph === 'warm') {
      this.cue = 'Lift one arm and the other knee, then switch sides!';
      if (!quiet) this._say('Let\'s warm up! Orange arm and orange knee first!', true);
    }
    if (ph === 'finale') {
      sfx.charge();
      this._say('We made it to the charging station! Thank you for walking with me!', true);
      this.message = 'Charging!'; this.msgT = 3;
    }
  },

  _afterDeliver() {
    this.houseIdx++;
    this.pose.carry = this.houseIdx < this.course.houses.length;
    this._phase('walk');
    const left = this.course.houses.length - this.houseIdx;
    const b = this.course.band;
    if (b && this.steps === b[0]) {
      this.beatT = 0; this.beatStreak = 0;
      this._say('Here comes the marching band! Stomp along with the drum!', true);
    } else if (left === 0) this._say('That was the last package! Now march to the charging station!', true);
    else if (left === 1) this._say('One more package! March to the last house!', true);
    else this._say('Next house! Keep marching!', true);
    const next = this._nextOb;
    if (next && !next.said) { next.said = true; this.cue = CUE[next.type]; }
    else this.cue = 'Lift an arm and the other knee, then switch sides!';
  },

  _end() {
    this.phase = 'results';
    const steps = this.steps, dur = Math.round(this.playTime);
    let stars = 3, score = steps;
    if (!this.kid) {
      const per = this.playTime / Math.max(1, steps);
      stars = per <= 1.4 ? 3 : per <= 2.4 ? 2 : 1;
      score = steps + this.onBeat * 2 + Math.max(0, Math.round(steps * 1.8 - this.playTime));
    }
    saveResult(ID, { score, stars, duration: dur }, this.kid);
    const best = topScores(ID, this.kid)[0]?.score || score;
    const houses = this.course.houses.length;
    this.engine.finish({
      title: 'Delivery done!', stars,
      line: this.kid ? `${houses} packages · ${steps} robot steps`
        : `${houses} packages · ${steps} steps · ${this.onBeat} on the beat · ${dur}s · Score ${score} · Best: ${best}`,
      say: 'All the packages are delivered! Bolt is all charged up!',
      again: { label: 'Walk again', onClick: () => this.reset() },
    });
  },

  _burst(wx, y, color, n) {
    for (let i = 0; i < n; i++) this.fx.push({ wx, y, vx: rnd(-140, 140), vy: rnd(-220, -40), life: rnd(0.5, 0.9), color, r: rnd(4, 8) });
  },

  // ---------- frame ----------
  update(dt, input) {
    this.time += dt; this.phaseT += dt;
    for (const p of this.fx) { p.wx += (p.vx * dt) / STEP; p.y += p.vy * dt; p.vy += 600 * dt; p.life -= dt; }
    this.fx = this.fx.filter((p) => p.life > 0);
    for (const p of this.prints) p.t += dt;
    this.prints = this.prints.filter((p) => p.t < 6);
    for (const o of Object.values(this.course.obst)) if (o.done) o.t += dt;
    for (const h of this.course.houses) h.open = clamp(h.open + (h.done && (this.flyPkg?.h !== h || this.flyPkg.t > 0.5) ? dt * 3 : -dt), 0, h.done ? 1 : 0);
    if (this.flyPkg) { this.flyPkg.t += dt; if (this.flyPkg.t > 0.9) this.flyPkg = null; }
    this.msgT = Math.max(0, this.msgT - dt);
    this.stepT += dt; this.hopT = Math.max(0, this.hopT - dt); this.wobbleT = Math.max(0, this.wobbleT - dt);
    this.manualT = Math.max(0, this.manualT - dt); this.pose.beat = Math.max(0, this.pose.beat - dt);
    this.drawX += (this.steps - this.drawX) * Math.min(1, dt * 7);

    const L = readLimbs(input);
    this.L = L;
    this._legs(L, dt);
    this._pose(L, dt);
    if (this.phase === 'results') return;
    if (this.phase !== 'intro') this.playTime += dt;

    // Marching band drum.
    if (this._band) {
      const before = Math.floor(this.beatT / BEAT);
      this.beatT += dt;
      if (Math.floor(this.beatT / BEAT) !== before) { this.beatHit = 1; sfx.drum(before % 2 === 1); }
    }
    this.beatHit = Math.max(0, this.beatHit - dt * 5);

    if (this.phase === 'deliver') { if (this.phaseT > 2.8) this._afterDeliver(); }
    else if (this.phase === 'finale') { if (this.phaseT > 4.5) this._end(); }
    else if (this.phase === 'intro' && this.phaseT > 7.5) this._phase('warm');

    // Body events and manual steps.
    const need = this._nextOb?.need || null;
    for (const e of this.tracker.update(L, input.t ?? this.time, dt, { kid: this.kid, need, armsOnly: this.armsOnly })) this._event(e);
    while (this.manual.length) {
      let p = this.manual.shift();
      if (p < 0) p = this._want;
      this.manualT = 0.45; this.manualPair = p;
      if (p === this.tracker.last) this._event({ type: 'again', pair: p });
      else { this.tracker.last = p; this._step(p); }
    }

    // Nothing happening: Bolt shows the move.
    if (this.phase === 'warm' || this.phase === 'walk') {
      this.idle += dt;
      if (this.idle > (this.kid ? 6 : 10)) {
        this.idle = this.kid ? -4 : -6; this.demoT = 2.6; this.demoPair = this._want; this.hints++;
        const ob = this._nextOb?.need ? this._nextOb : null;
        if (ob) this._say(CUE[ob.type], true);
        else this._say(this.hints === 1 ? 'Watch me! Lift this arm, and that knee, at the same time!'
          : this.demoPair ? 'Blue side! Lift this arm, and that knee!' : 'Orange side! Lift this arm, and that knee!', true);
      }
    }
    this.demoT = Math.max(0, this.demoT - dt);
  },

  // Legs out of view → march with arms only; back to knees when they show again.
  _legs(L, dt) {
    if (!L) return;
    if (!L.legs) { this.noLegsT += dt; this.legsT = 0; } else { this.legsT += dt; this.noLegsT = 0; }
    if (!this.armsOnly && this.noLegsT > 1.5) {
      this.armsOnly = true; this.tracker.reset();
      if (!this.legsSaid || this.time - this.legsSaid > 20) { this.legsSaid = this.time; this._say("I can't see your knees. Step back a little, or just lift one arm, then the other!", true); }
    } else if (this.armsOnly && this.legsT > 1) {
      this.armsOnly = false; this.tracker.reset();
      this._say('I can see your knees! Lift an arm and the other knee!', true);
    }
  },

  _pose(L, dt) {
    const P = this.pose, live = limbLift(L);
    const arm = live ? [...live.arm] : [0, 0], knee = live ? [...live.knee] : [0, 0];
    const lift = (p, a) => { arm[ARM[p]] = Math.max(arm[ARM[p]], a); knee[KNEE[p]] = Math.max(knee[KNEE[p]], a * 0.85); };
    if (this.manualT > 0) lift(this.manualPair, Math.sin((this.manualT / 0.45) * Math.PI));
    if (this.phase === 'intro') { // wave hello with the orange arm
      arm[1] = Math.max(arm[1], 0.75 + Math.sin(this.time * 6) * 0.15);
    }
    if (this.demoT > 0) lift(this.demoPair, Math.sin(((2.6 - this.demoT) / 2.6) * Math.PI) * 0.95);
    if (this.hopT > 0) knee[KNEE[this.hopPair]] = Math.max(knee[KNEE[this.hopPair]], 0.8);
    if (this.phase === 'finale') { arm[0] = arm[1] = 0.9 + Math.sin(this.time * 8) * 0.1; }
    const a = Math.min(1, dt * 16);
    for (const i of [0, 1]) { P.arm[i] += (arm[i] - P.arm[i]) * a; P.knee[i] += (knee[i] - P.knee[i]) * a; }
    // Glow the limbs the next step wants (always while Bolt demonstrates, else gently on a hint).
    const want = this._want, show = this.phase === 'warm' || this.phase === 'walk' || this.phase === 'intro';
    const pulse = 0.55 + 0.45 * Math.sin(this.time * 7);
    for (const i of [0, 1]) {
      const g = (on) => (on && show ? (this.demoT > 0 || this.idle > 3 || this.phase !== 'walk' ? pulse : 0) : 0);
      P.glowArm[i] = g(ARM[want] === i); P.glowKnee[i] = g(KNEE[want] === i);
    }
    const hopBob = this.hopT > 0 ? Math.abs(Math.sin(this.hopT * 9)) * 26 : 0;
    const stepBob = this.stepT < 0.35 ? Math.sin((this.stepT / 0.35) * Math.PI) * 14 : 0;
    const dance = this.phase === 'finale' || this.phase === 'deliver' ? Math.abs(Math.sin(this.time * 7)) * 10 : 0;
    P.bob = hopBob + stepBob + dance;
    P.tilt = this.wobbleT > 0 ? Math.sin(this.time * 22) * 0.12 * this.wobbleT : this.hopT > 0 ? (this.hopPair ? 0.08 : -0.08) : 0;
    P.mood = this.wobbleT > 0 ? 'wobble' : this.hopT > 0 ? 'surprised' : this.phase === 'deliver' || this.phase === 'finale' ? 'love' : this._nextOb ? 'look' : 'happy';
  },

  // ---------- drawing ----------
  render(c, input) {
    const { W, H } = input;
    const now = input.t ?? performance.now() / 1000;
    const k = H / 650, VW = W / k;
    const bx = VW * 0.36;
    const cam = this.drawX * STEP;
    const wx = (x) => bx + (x - this.drawX) * STEP; // world step → picture x
    c.save(); c.scale(k, k);
    D.sky(c, VW, cam, now);
    // Houses, trees and the charging station behind the sidewalk.
    const vis = (x, r) => x > -r && x < VW + r;
    for (const t of this.course.trees) { const x = wx(t); if (vis(x, 120)) D.tree(c, x, t); }
    this.course.houses.forEach((h, i) => { const x = wx(h.at); if (vis(x, 200)) D.house(c, x, i, h, now); });
    { const x = wx(this.course.end + 1.6); if (vis(x, 200)) D.station(c, x, now, this.phase === 'finale' || this.phase === 'results'); }
    D.sidewalk(c, VW, cam);
    // Bolt-shaped footprints.
    for (const p of this.prints) {
      c.save(); c.globalAlpha = clamp(1 - p.t / 6, 0, 1) * 0.5;
      D.oval(c, wx(p.x), D.GROUND + 8 + p.side * 4, 22, 7, '#9c9483'); c.restore();
    }
    for (const [i, o] of Object.entries(this.course.obst)) {
      const x = wx(+i + 0.8);
      if (!vis(x, 260)) continue;
      if (o.type === 'puddle') D.puddle(c, x, o, now);
      else if (o.type === 'crate') D.crate(c, x, o);
    }
    if (this._band || (this.course.band && this.steps === this.course.band[1] && this.phase === 'deliver')) D.drumBot(c, bx - 190, now, this.beatHit);
    D.bolt(c, bx, D.GROUND, this.pose, now);
    // Branches hang in front of the robot.
    for (const [i, o] of Object.entries(this.course.obst)) {
      const x = wx(+i + 0.8);
      if (o.type === 'branch' && vis(x, 260)) D.branch(c, x, o, now);
    }
    if (this.flyPkg) {
      const f = this.flyPkg, t = clamp(f.t / 0.7, 0, 1), hx = wx(f.h.at) + 58, hy = 430;
      const px = bx + (hx - bx) * t, py = (D.GROUND - 175) + (hy - (D.GROUND - 175)) * t - Math.sin(t * Math.PI) * 120;
      c.fillStyle = '#c98b4f'; c.fillRect(px - 20, py - 16, 40, 32); c.fillStyle = '#e8b878'; c.fillRect(px - 3, py - 16, 6, 32);
    }
    for (const p of this.fx) { c.save(); c.globalAlpha = clamp(p.life * 2, 0, 1); D.oval(c, wx(p.wx), p.y, p.r, p.r, p.color); c.restore(); }
    this._hud(c, VW, bx, now, input);
    c.restore();
  },

  _hud(c, VW, bx, now, input) {
    D.label(c, 'ROBOT WALKER', 24, 34, 26, '#fff', 'left');
    if (!this.kid && this.phase !== 'intro') D.label(c, this.steps + ' steps', 24, 70, 24, '#ffe066', 'left'); // lowercase, not spoken
    // Progress strip: a house for each delivery, the station at the end, Bolt's head moving along.
    const x0 = VW * 0.3, x1 = VW * 0.82, y = 34, end = this.course.end;
    const at = (s) => x0 + (x1 - x0) * clamp(s / end, 0, 1);
    c.fillStyle = 'rgba(20,40,70,.35)'; c.beginPath(); c.roundRect(x0 - 16, y - 16, x1 - x0 + 32, 32, 16); c.fill();
    c.fillStyle = '#ffe066'; c.beginPath(); c.roundRect(x0 - 8, y - 5, Math.max(10, at(this.drawX) - x0 + 8), 10, 5); c.fill();
    this.course.houses.forEach((h) => {
      const x = at(h.at);
      c.fillStyle = h.done ? '#7ed957' : '#fff'; c.beginPath(); c.moveTo(x - 10, y + 8); c.lineTo(x - 10, y - 2); c.lineTo(x, y - 12); c.lineTo(x + 10, y - 2); c.lineTo(x + 10, y + 8); c.fill();
    });
    D.oval(c, at(end), y, 10, 10, this.phase === 'finale' || this.phase === 'results' ? '#ffe066' : '#5b6b7d');
    D.oval(c, at(this.drawX), y, 13, 13, '#b9cfe0'); D.oval(c, at(this.drawX), y, 7, 7, this.pose.light);

    // The player's own arms and knees, in the same colours as Bolt's.
    const fw = 170, fh = 240;
    const p = input.player?.present ? input.player : null;
    const lifted = this.L ? { arm: this.tracker.armUp, knee: this.tracker.kneeUp } : null;
    D.mirrorFigure(c, VW - fw - 20, 650 - fh - 20, fw, fh, p?.lm, p?.metrics, this.phase === 'warm' || this.phase === 'walk' || this.phase === 'intro' ? this._want : -1, now, lifted);
    if (this.armsOnly) D.label(c, 'arms only', VW - fw / 2 - 20, 650 - 38, 18, '#fff'); // lowercase, not spoken
    // Above it, the real camera picture, so the player can see if their knees are in view.
    const ph = cameraPreviewHeight(this.engine, input, fw);
    if (ph) drawCameraPreview(c, this.engine, input, VW - fw - 20, 650 - fh - 20 - ph - 12, fw, { ok: !this.armsOnly, traces: CAM_TRACES });

    // Marching band beat.
    if (this._band) {
      const r = 22 + this.beatHit * 16;
      c.save(); c.globalAlpha = 0.4 + this.beatHit * 0.6; D.oval(c, bx - 190, 300, r, r, '#ffe066'); c.restore();
      if (this.beatStreak >= 2) D.label(c, 'x' + this.beatStreak, bx - 190, 300, 22, '#fff');
    }
    // Speech bubble above Bolt.
    if (this.msgT > 0 && this.message) {
      c.save(); c.globalAlpha = clamp(this.msgT * 2, 0, 1);
      c.font = '900 28px ui-rounded, system-ui, sans-serif';
      const w = Math.min(c.measureText(this.message).width + 44, VW - 40), x = clamp(bx, w / 2 + 20, VW - w / 2 - 20), yb = 114;
      c.fillStyle = 'rgba(255,255,255,.95)'; c.beginPath(); c.roundRect(x - w / 2, yb - 26, w, 52, 26); c.fill();
      c.beginPath(); c.moveTo(bx - 12, yb + 24); c.lineTo(bx + 12, yb + 24); c.lineTo(bx, yb + 38); c.fill();
      D.label(c, this.message, x, yb, 28, '#20313f', 'center', 'rgba(255,255,255,0)');
      c.restore();
    }
  },
};
