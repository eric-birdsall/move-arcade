// Jungle Run: a first-person hurdles race down a jungle path against a frog. Run in place to run
// (sense.js: alternating knees and pumping arms, whichever is faster right now): the faster you
// step, the faster you go, and you coast to a stop when you stop. Jump with your whole body
// (signals 'jump' event) to jump the logs, bamboo hurdles, rocks, mud and a sleepy crocodile
// coming toward you. Space / up arrow / a tap also jump. No-fail: bumping an
// obstacle knocks it aside and slows you down; the frog only wins after several trips near the end.
// Low branches are ducked under instead: squat or bend down (sense.js), or the
// down arrow; a tap ducks when a branch is next. A duck, like a jump, always carries you through.
// Little-kids mode: slower, and the race pauses before every obstacle until you jump or duck.
// Normal mode: only the first three obstacles of race 1 wait for you. Each won race is a bit faster.
//
// The view is a Canvas 2D pinhole camera at the runner's eyes: world x = sideways, y = up,
// z = distance along the path (the same "virtual px" units the race logic has always used).
// Ground, walls and canopy are projected planes with distance haze; everything standing on the
// path is a billboard drawn at its own depth, back to front. Jumping lifts the camera.

import { say, speechSeconds } from '../../engine/voice.js';
import { settings } from '../../engine/settings.js';
import { rnd, pick, clamp, EYE, BACK, LANE, NEAR } from './world.js';
import { drawing, BANANA_URL } from './draw.js';
import { readRun, RunSense, MAX as MAX_RUN, readJump, JumpSense, readDuck, DuckSense } from './sense.js';
import { Monkey, monkeyTargets } from './monkey.js';
import { RacePhotos } from './photos.js';

const LEVEL_KEY = 'moveArcade.jungleRun.level';
const G = 2400, JV = 1000; // virtual px/s², jump speed → about 0.83 s in the air, 208 px high
const DUCK_S = 0.9; // a duck keeps you low this long (longer while you stay down)
const TYPES = { branch: { w: 40, h: 96 }, hurdle: { w: 34, h: 72 }, log: { w: 54, h: 50 }, rock: { w: 66, h: 56 }, mud: { w: 130, h: 10 }, croc: { w: 140, h: 36 } };
// Low branches to duck under come on every level.
const typesFor = (lv) => (lv === 1 ? ['hurdle', 'log', 'branch'] : lv === 2 ? ['hurdle', 'log', 'rock', 'mud', 'branch'] : ['hurdle', 'log', 'rock', 'mud', 'croc', 'branch']);
const ONES = ['zero', 'one', 'two', 'three', 'four', 'five', 'six', 'seven', 'eight', 'nine', 'ten', 'eleven',
  'twelve', 'thirteen', 'fourteen', 'fifteen', 'sixteen', 'seventeen', 'eighteen', 'nineteen'];
const TENS = ['', '', 'twenty', 'thirty', 'forty', 'fifty', 'sixty', 'seventy', 'eighty', 'ninety'];
const words = (n) => (n < 20 ? ONES[n] : n < 100 ? TENS[Math.floor(n / 10)] + (n % 10 ? '-' + ONES[n % 10] : '') : String(n));
const OOPS = ['Oops! Keep going!', 'Up you get!', 'Whoa! Keep running!'];
const GREAT = ['Great jump!', 'Wow, so high!', 'Super jumping!'];
const COUNT_WORDS = ['Three!', 'Two!', 'One!'];

const STYLE = `
.jr-tap { position: fixed; inset: 0; }
.jr-prize { display: flex; align-items: center; justify-content: center; gap: 48px; }
.jr-prize svg.medal { width: min(22vh, 180px); height: auto; }
.jr-bn { color: #ffe14d; display: flex; align-items: center; gap: 14px; font-size: min(14vh, 110px); font-weight: 800; }
.jr-bn img { width: min(14vh, 120px); height: auto; }
/* Results: the card stands to the right so the dancing monkey has the left side (draw.js). */
.ma-finish.jr-results { place-items: center end; padding-right: 4vw; background: rgba(5, 8, 20, 0.18); }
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
  duck: () => { tone(620, 0.22, { type: 'triangle', slide: 260, vol: 0.12 }); noise(0.18, { freq: 2200, q: 0.8, vol: 0.05 }); },
  land: () => noise(0.07, { freq: 260, vol: 0.06 }),
  banana: () => { tone(1047, 0.09, { type: 'triangle', vol: 0.1 }); tone(1568, 0.14, { type: 'triangle', vol: 0.1, delay: 0.06 }); },
  bonk: () => { tone(200, 0.22, { type: 'triangle', slide: 110, vol: 0.18 }); noise(0.1, { freq: 400, vol: 0.08 }); },
  splash: () => { noise(0.4, { freq: 1200, q: 0.7, vol: 0.14 }); tone(500, 0.15, { slide: 200, vol: 0.05 }); },
  count: () => tone(660, 0.18, { type: 'triangle', vol: 0.1 }),
  go: () => { tone(988, 0.35, { type: 'triangle', vol: 0.14 }); tone(1319, 0.35, { type: 'triangle', vol: 0.08 }); },
  yay: () => [523, 659, 784, 1047, 784, 1047].forEach((f, i) => tone(f, 0.26, { type: 'triangle', vol: 0.12, delay: i * 0.11 })),
  nice: () => [659, 784].forEach((f, i) => tone(f, 0.18, { type: 'triangle', vol: 0.08, delay: i * 0.08 })),
};

export const jungleRun = {
  title: 'Jungle Run',
  ownCountdown: true, // the race's own 3, 2, 1, GO! replaces the engine's at the start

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
    // For testing: ?level=N starts (and saves) that level.
    const asked = parseInt(new URLSearchParams(location.search).get('level'), 10);
    if (asked > 0) { this.level = asked; try { localStorage.setItem(LEVEL_KEY, String(asked)); } catch {} }
    this.photos = new RacePhotos(engine);
    this._buildUI();
    this._onKey = (e) => {
      if (e.repeat || e.target.closest?.('input, select, textarea')) return;
      const k = e.key.toLowerCase();
      if (k === ' ') { e.preventDefault(); this._tapAction(); }
      else if (['arrowup', 'w'].includes(k)) { e.preventDefault(); this._press(); }
      else if (['arrowdown', 's'].includes(k)) { e.preventDefault(); this._duck(); }
    };
    addEventListener('keydown', this._onKey);
    this.time = 0;
    this._newRace('first');
  },

  stop() {
    removeEventListener('keydown', this._onKey);
    this.photos?.reset();
    this.engine?.ui.prompt(null);
  },

  onPause() { this.engine.ui.prompt(null); },

  // ---------- race setup ----------
  _newRace(opening) {
    const kid = !!this.engine.input?.kidMode;
    const lv = this.level;
    this.kid = kid;
    const speed = Math.min(330 + 26 * (lv - 1), 520) * (kid ? 0.85 : 1);
    const R = { lv, speed, obs: [], bananas: [], L: 0, got: 0, trips: 0, streak: 0, winner: null, helped: 0, said: {}, fin: 0, frogRel: 100 };
    const ts = typesFor(lv);
    let x = 1000, last = null;
    // Bananas sit on the path of a well-timed jump.
    const arcY = (dx) => 208 + 36 - (G / 2) * (dx / speed) ** 2;
    // About two-thirds as many obstacles as gaps were made roomier, so a race lasts about as
    // long as before: 5 at level 1, up to 15.
    const n = Math.min(Math.round(3.4 + 1.35 * lv), 15);
    for (let i = 0; i < n; i++) {
      // Level 1 always has a branch third, so ducking comes up early.
      let type = i === 0 ? 'log' : i === 1 ? 'hurdle' : i === 2 && lv === 1 ? 'branch' : pick(ts);
      if (type === last) type = pick(ts);
      last = type;
      const T = TYPES[type];
      R.obs.push({ type, x, w: T.w, h: T.h, hit: false, passed: false, kt: 0, side: Math.random() < 0.5 ? -1 : 1, seed: Math.random() * 100 });
      if (type === 'branch') {
        // Bananas low under the branch: duck and grab them.
        for (const dx of [-60, 0, 60]) R.bananas.push({ x: x + T.w / 2 + dx, y: 6, got: false });
      } else if (type !== 'mud' && Math.random() < 0.75) {
        const c = x + T.w / 2;
        for (const dx of [-95, 0, 95]) R.bananas.push({ x: c + dx, y: arcY(dx), got: false });
      }
      // Body jumps need recovery time, and kids like a good run between jumps, so gaps are
      // roomy: about 2.6–3.9 s of running at level 1.
      const gap = speed * (2.6 + Math.random() * (lv === 1 ? 1.3 : lv < 4 ? 1.0 : 0.8));
      if (Math.random() < 0.55) {
        const gx = x + T.w + gap * 0.42;
        for (let k = 0; k < 3; k++) R.bananas.push({ x: gx + k * 46, y: 34, got: false });
      }
      x += T.w + gap;
    }
    R.L = x + 400;
    this.R = R;
    this.P = { x: 0, y: 0, vy: 0, ground: true, low: 0, lowV: 0, duckK: 0, pace: 1, stumble: 0, phase: 0, buf: 0, squash: 0, mud: 0, run: 0, airV: 0, landT: 9 };
    this.runner = new RunSense();
    this.jumper = new JumpSense(); // a forgiving jump, for little kids (sense.js)
    this.ducker = new DuckSense();
    this.stillT = 0;
    this.runHint = false;
    this.armsSaid = false;
    // The frog starts just ahead, in its own lane to the right, so you can see who you're racing.
    this.F = { x: 100, hop: 0 };
    this.parts = [];
    this.splats = [];
    this.flyers = [];
    this.confetti = [];
    this.arm = { lx: 0, ly: 0, rx: 0, ry: 0 };
    this.timeScale = 1;
    this.helpOn = false;
    this.helpO = null;
    this.lastSay = -9;
    this.goT = -9;
    this.phase = 'ready';
    this.readyT = 0;
    this.countK = -1; // which of "3, 2, 1" is showing (0, 1, 2), -1 before the countdown
    this.photos.reset();
    this.engine.finish(null);
    this.tapEl.classList.remove('ma-hidden');
    this.engine.ui.prompt('Run in place to go! Jump over logs, duck under branches!', { speak: false });
    // The How to play card has already said how to play, so the first race goes straight to the
    // countdown, and a new race only says its short lead. Without the card, the full intro.
    let intro = '';
    if (opening === 'next') intro = 'Next race! A little faster!';
    else if (opening === 'again') intro = "Let's race again!";
    else if (!this.engine.howToShown) intro = "Let's race the frog! Run in place to go! Jump over the logs, and duck under the branches!";
    if (intro) say(intro, { force: true });
    // 3, 2, 1, GO! starts once the intro has been said.
    this.countAt = intro ? Math.max(0.8, speechSeconds(intro) + 0.4) : 0.3;
  },

  _press() {
    audio();
    if (this.phase === 'run') this.P.buf = 0.25;
  },

  // The next obstacle, if it's a branch coming up soon.
  _branchNext() {
    const o = this.R.obs.find((q) => !q.passed && !q.hit);
    return o?.type === 'branch' && o.x - this.P.x < this.R.speed * 1.2 ? o : null;
  },

  // A tap or Space: ducks when a branch is next, otherwise jumps.
  _tapAction() {
    if (this._branchNext()) this._duck(); else this._press();
  },

  _duck() {
    audio();
    const { P, R } = this;
    if (this.phase !== 'run' || !P.ground || P.stumble > 0) return;
    if (P.low <= 0) {
      sfx.duck();
      this.photos.snap('duck', this.time, 0.25); // once they're down low
      P.lowV = Math.max(R.speed * P.pace * Math.min(MAX_RUN, P.run), R.speed * 0.85);
      // If the helper had stopped time, restart it so the duck carries you under.
      if (this.timeScale < 0.3) this.timeScale = 0.3;
    }
    P.low = DUCK_S;
  },

  _say(text, gap = 2.5) {
    if (this.time - this.lastSay > gap) { this.lastSay = this.time; say(text, { force: true }); }
  },

  // ---------- update ----------
  update(dt, input) {
    this.time += dt;
    const { R, P, F } = this;
    // Either the engine's jump or Jungle Run's own, more forgiving one (sense.js).
    const ownJump = this.jumper.update(readJump(input), this.time, dt, { kid: this.kid });
    // While the helper waits at a branch, a jump would only bump it: wait for the duck instead.
    if ((ownJump || input.events?.includes('jump')) && this.helpO?.type !== 'branch') this._press();
    // Ducking: Jungle Run's own (sense.js) or the engine's squat. Staying down keeps you low.
    const ownDuck = this.ducker.update(readDuck(input), this.time, dt, { kid: this.kid, air: this.jumper.air || !this.P?.ground });
    if (ownDuck || input.events?.includes('squat')) this._duck();
    else if ((this.ducker.low || input.signals?.squatting) && this.P?.low > 0) this.P.low = Math.max(this.P.low, 0.25);
    this._layout(input.W, input.H);
    this.photos.update(this.time);
    // Steps count from the start, so a runner already running in place sets off at GO.
    if (this.phase === 'ready' || this.phase === 'run') {
      P.landT += dt;
      const R = readRun(input);
      const stepped = this.runner.update(R, this.time, dt, { kid: this.kid, hold: !P.ground || P.landT < 0.35 || P.low > 0 });
      this._logSteps(R, stepped);
    }

    if (this.phase === 'ready') {
      this.readyT += dt;
      // Countdown: a number a second, said and shown big (draw.js), then GO!
      const k = Math.floor(this.readyT - this.countAt);
      if (k >= 0 && k < 3 && k !== this.countK) {
        this.countK = k;
        sfx.count();
        say(COUNT_WORDS[k], { force: true });
      }
      if (this.readyT >= this.countAt + 3) {
        this.phase = 'run';
        this.goT = this.time;
        sfx.go();
        this.photos.snap('go', this.time, 0.8);
        say('Go!', { force: true });
        this.engine.ui.prompt(null);
      }
      return;
    }
    if (this.phase === 'results') {
      // The monkey copies the player's pose; a jump lifts it.
      this.monkey.update(monkeyTargets(input.player?.present ? input.player.lm : null, input.view?.vh), dt);
      const up = this.jumper.air ? this.jumper.rise : 0;
      this.monkeyLift += (Math.max(0, Math.min(1.5, up * 2)) - this.monkeyLift) * Math.min(1, dt * 12);
      this._updateParts(dt, dt);
      return;
    }

    // Helper: slow time, then stop, before an obstacle until the player jumps.
    let target = 1;
    this.helpOn = false;
    this.helpO = null;
    const helping = this.kid || (R.lv === 1 && R.helped < 3);
    if (this.phase === 'run' && helping) {
      const o = R.obs.find((q) => !q.passed && !q.hit);
      if (o && o.type !== 'mud') {
        const d = o.x - (P.x + 16);
        if (P.ground && P.low <= 0 && P.stumble <= 0 && d > 0 && d < R.speed * 0.3) {
          target = d < R.speed * 0.2 ? 0 : 0.05;
          this.helpOn = true;
          this.helpO = o;
        }
      }
    }
    this.timeScale += (target - this.timeScale) * Math.min(1, dt * (target < 1 ? 14 : 8));
    const sdt = dt * this.timeScale;

    let v = 0;
    if (this.phase === 'run') {
      P.pace = Math.min(1, P.pace + sdt * 0.9); // recovery after a bump or mud
      P.run += (this.runner.drive - P.run) * Math.min(1, dt * 3); // smooths out the single steps
      // In the air you keep the speed you took off with, and a jump always carries you over.
      // Ducking carries you along the same way.
      v = !P.ground ? P.airV : P.low > 0 ? P.lowV : R.speed * P.pace * Math.min(MAX_RUN, P.run);
      this._runCues(dt);
    } else if (this.phase === 'finish') {
      R.fin += dt;
      v = Math.max(R.finV, R.speed * 0.5) * Math.max(0, 1 - R.fin / 1.3);
    }
    P.x += v * sdt;
    if (P.ground) P.phase += (v * sdt) / 34;
    P.buf -= dt;
    if (P.low > 0) P.low -= sdt;
    P.duckK += ((P.low > 0 ? 1 : 0) - P.duckK) * Math.min(1, dt * 12);
    if (P.stumble > 0) P.stumble -= sdt;
    if (P.mud > 0) P.mud -= sdt;
    if (P.buf > 0 && P.ground && P.stumble <= 0 && this.phase === 'run') {
      P.low = 0;
      P.vy = JV; P.ground = false; P.buf = 0; sfx.jump(); this._dust(6);
      this.photos.snap('jump', this.time, 0.25); // the body's jump is near its top by now
      P.airV = Math.max(R.speed * P.pace * Math.min(MAX_RUN, P.run), R.speed * 0.85);
      // If the helper had stopped time, restart it now so the jump takes off (and doesn't land at once).
      if (this.timeScale < 0.3) this.timeScale = 0.3;
    }
    if (!P.ground) {
      P.vy -= G * sdt; P.y += P.vy * sdt;
      if (P.y <= 0 && P.vy <= 0) { P.y = 0; P.vy = 0; P.ground = true; P.squash = 1; P.landT = 0; sfx.land(); this._dust(8); }
    }
    P.squash = Math.max(0, P.squash - sdt * 5);
    if (this.phase === 'finish' && R.winner === 'you' && P.ground && R.fin > 1.3 && R.fin < 3) { P.vy = 620; P.ground = false; }

    for (const o of R.obs) {
      if (o.hit) { o.kt += sdt; continue; }
      if (!o.passed && P.x - 16 > o.x + o.w) {
        o.passed = true;
        if (R.lv === 1 && R.helped < 3) R.helped++;
        R.streak++;
        if (o.type !== 'mud') { sfx.nice(); if (R.streak % 4 === 0 && o.type !== 'branch') this._say(pick(GREAT), 4); }
      }
      const overlapX = P.x + 16 > o.x + 8 && P.x - 16 < o.x + o.w - 8;
      if (!overlapX || o.passed) continue;
      if (o.type === 'mud') {
        if (P.y < 4) {
          o.hit = true; R.streak = 0; P.pace = Math.min(P.pace, 0.45); P.mud = 1.6; sfx.splash();
          this._mudSplash();
          this._say('Splish splash! Muddy feet!', 3);
        }
      } else if (o.type === 'branch' ? P.low <= 0 : P.y < o.h - 10) {
        o.hit = true; R.streak = 0; R.trips++; P.pace = 0.2; P.stumble = 0.45; sfx.bonk(); this._dust(10);
        this.photos.snap('bump', this.time, 0.2);
        this._say(pick(OOPS), 3);
      }
    }
    for (const b of R.bananas) {
      if (b.got) continue;
      if (Math.abs(b.x - P.x) < 36 && Math.abs(b.y - (P.y + 38 - P.duckK * 30)) < 50) {
        b.got = true; R.got++; sfx.banana(); this._grabBanana(b);
      }
    }

    // Frog: steady hops, a bit slower than a clean run, kept near the runner so the race stays close.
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
        R.finV = v;
        if (R.winner === 'you') { sfx.yay(); this._burstConfetti(); } else sfx.nice();
        // Winners are cheering by now; the photo comes a moment into the celebration.
        this.photos.snap(R.winner === 'you' ? 'win' : 'finish', this.time, R.winner === 'you' ? 1.2 : 0.4);
      }
    }
    if (this.phase === 'finish' && R.fin > 2.6) this._showResults();
    this._updateParts(sdt, dt);
  },

  // Debug view (D, or Settings → Debug view): the last few seconds of the step signals for the
  // step meter (draw.js), to see how a real runner's steps compare with the thresholds.
  _logSteps(R, stepped) {
    if (!settings.debug) { this.stepLog = null; return; }
    const log = (this.stepLog ||= []);
    const r = this.runner;
    log.push({ t: this.time, legs: r.legs.d, arms: r.arms.d, step: stepped, src: R?.src ?? null, kneeV: R?.kneeV ?? null });
    while (log.length && this.time - log[0].t > 6) log.shift();
  },

  debugText() {
    const log = this.stepLog;
    if (!log?.length) return null;
    const r = this.runner, last = log[log.length - 1], k = this.kid ? 'kid' : 'big';
    const rate = log.filter((e) => e.step && last.t - e.t <= 4).length / Math.min(4, Math.max(1, last.t - log[0].t));
    const kv = last.kneeV ? `L ${last.kneeV[0].toFixed(2)}  R ${last.kneeV[1].toFixed(2)}` : '–';
    return [
      `run legs   ${last.src ?? 'not seen'}   knee confidence ${kv}`,
      `run steps  ${r.steps} (legs ${r.legs.steps}, arms ${r.arms.steps})   ${rate.toFixed(1)}/s, full speed at ${({ kid: 1.4, big: 2.0 })[k]}/s`,
      `run speed  meter ${Math.round(r.drive * 100)}%   runner ${Math.round(this.P.run * 100)}%`,
    ].join('\n');
  },

  // Spoken and on-screen nudges when the runner stops, or runs with arms only.
  _runCues(dt) {
    const r = this.runner;
    if (r.mode === 'arms' && !this.armsSaid) {
      this.armsSaid = true;
      this._say('Pump your arms to run!', 0);
    }
    const resting = this.helpOn || !this.P.ground || this.P.stumble > 0;
    this.stillT = this.P.run < 0.15 && !resting ? this.stillT + dt : 0;
    const was = this.runHint;
    this.runHint = this.stillT > 1.5;
    if (this.runHint && (!was || this.stillT > 7)) {
      if (this.stillT > 7) this.stillT = 1.6;
      this._say(r.mode === 'arms' ? 'Pump your arms to run!' : 'Run in place to go!', 0);
    }
  },

  _layout(W, H) {
    // HUD units: at least 760 wide and 540 tall, scaled to the screen.
    this.W = W; this.H = H;
    this.SC = Math.min(H / 540, W / 760);
    this.VW = W / this.SC;
    this.VH = H / this.SC;
  },

  // Screen-space effects (screen px).
  _dust(n) {
    const { W, H } = this;
    for (let i = 0; i < n; i++) {
      const side = i % 2 ? 1 : -1;
      this.parts.push({ x: W / 2 + side * rnd(W * 0.1, W * 0.35), y: H + 10, vx: side * rnd(40, 220), vy: rnd(-420, -200), life: rnd(0.35, 0.6), t: 0, r: rnd(H * 0.02, H * 0.045), col: '#d8b27a', g: 900 });
    }
  },
  _mudSplash() {
    const { W, H } = this;
    for (let i = 0; i < 9; i++) {
      const side = i % 2 ? 1 : -1;
      this.splats.push({ x: W / 2 + side * rnd(W * 0.12, W * 0.46), y: rnd(H * 0.55, H * 0.98), r: rnd(H * 0.03, H * 0.07), t: 0, life: 1.6, seed: Math.random() * 10 });
    }
    for (let i = 0; i < 18; i++) this.parts.push({ x: W / 2 + rnd(-W * 0.3, W * 0.3), y: H + 10, vx: rnd(-300, 300), vy: rnd(-700, -350), life: rnd(0.4, 0.7), t: 0, r: rnd(H * 0.012, H * 0.03), col: '#6d4424', g: 1400 });
  },
  _grabBanana(b) {
    const p = this._proj(LANE, b.y, b.x);
    const x = p ? clamp(p.x, this.W * 0.2, this.W * 0.8) : this.W / 2;
    const y = p ? clamp(p.y, this.H * 0.2, this.H * 0.8) : this.H * 0.7;
    for (let i = 0; i < 8; i++) {
      const a = (i / 8) * Math.PI * 2, sp = this.H * 0.35;
      this.parts.push({ x, y, vx: Math.cos(a) * sp, vy: Math.sin(a) * sp, life: 0.4, t: 0, r: this.H * 0.012, col: '#fff3a0', g: 0, star: true });
    }
    this.flyers.push({ x, y, t: 0 });
  },
  _burstConfetti() {
    const cols = ['#ff6b8b', '#ffd23f', '#7cdb5a', '#4fc3f7', '#ff9f43', '#c58bff'];
    for (let i = 0; i < 90; i++) this.confetti.push({ x: rnd(0, this.VW), y: rnd(-this.VH * 0.6, -10), vy: rnd(90, 190), vx: rnd(-30, 30), rot: rnd(0, 6), vr: rnd(-4, 4), col: pick(cols), s: rnd(6, 12), leaf: Math.random() < 0.4 });
  },
  _updateParts(sdt, dt) {
    for (const p of this.parts) { p.t += sdt; p.x += p.vx * sdt; p.y += p.vy * sdt; p.vy += p.g * sdt; }
    this.parts = this.parts.filter((p) => p.t < p.life);
    for (const s of this.splats) s.t += dt;
    this.splats = this.splats.filter((s) => s.t < s.life);
    for (const f of this.flyers) f.t += dt;
    this.flyers = this.flyers.filter((f) => f.t < 0.55);
    for (const c of this.confetti) { c.y += c.vy * dt; c.x += (c.vx + Math.sin(this.time * 2 + c.rot) * 40) * dt; c.rot += c.vr * dt; }
    this.confetti = this.confetti.filter((c) => c.y < this.VH + 20);
  },

  // ---------- touch input ----------
  _buildUI() {
    const layer = this.engine.ui.gameLayer;
    // Mouse / touch: tap anywhere to jump, or duck when a branch is next (in ?sim=1 the mouse is a
    // hand, so use J or Space, and C or the down arrow, there).
    this.tapEl = document.createElement('div');
    this.tapEl.className = 'jr-tap';
    if (!this.engine.sim) this.tapEl.addEventListener('pointerdown', (e) => { e.preventDefault(); this._tapAction(); });
    layer.appendChild(this.tapEl);

  },

  _showResults() {
    this.phase = 'results';
    this.monkey = new Monkey();
    this.monkeyLift = 0;
    this.resultsAt = this.time;
    const won = this.R.winner === 'you';
    const n = this.R.got;
    const prize = document.createElement('div');
    prize.className = 'jr-prize';
    prize.innerHTML = `
      <svg class="medal" viewBox="0 0 120 160" aria-hidden="true">
        <path d="M30 0 L52 62 L40 66 L18 4 Z" fill="#e24a3b"/><path d="M90 0 L68 62 L80 66 L102 4 Z" fill="#3b7de2"/>
        <circle cx="60" cy="102" r="50" fill="${won ? '#d99a00' : '#8f9ba3'}"/><circle cx="60" cy="102" r="40" fill="${won ? '#ffd23f' : '#d5dde2'}"/>
        <text x="60" y="122" text-anchor="middle" font-size="56" font-weight="bold" fill="#fff">${won ? 1 : 2}</text>
      </svg>
      <div class="jr-bn"><img src="${BANANA_URL}" alt=""><span>${n}</span></div>`;
    this.tapEl.classList.add('ma-hidden');
    const got = n === 1 ? 'You got one banana!' : `You got ${words(n)} bananas!`;
    const body = document.createElement('div');
    body.appendChild(prize);
    const gallery = this.photos.buildGallery();
    if (gallery) body.appendChild(gallery);
    const card = this.engine.finish({
      title: won ? 'You won the race!' : 'Great running!',
      body,
      say: `${won ? 'You won the race!' : 'The frog won this time. Great running!'} ${got}`,
      again: { label: won ? 'Next race' : 'Race again', onClick: () => this._continue() },
    });
    card?.classList.add('jr-results');
    this.resultsCard = card?.querySelector('.ma-finish-card') || null;
  },

  _continue() {
    const won = this.R.winner === 'you';
    if (won) {
      this.level++;
      try { localStorage.setItem(LEVEL_KEY, String(this.level)); } catch {}
    }
    this._newRace(won ? 'next' : 'again');
  },

  // ---------- camera ----------
  _camera(W, H) {
    const P = this.P, R = this.R;
    const running = this.phase === 'run' || (this.phase === 'finish' && R.fin < 1.3);
    const bob = P.ground && running ? Math.abs(Math.sin(P.phase)) * 7 : 0;
    let dip = P.squash * 16, roll = 0;
    if (P.stumble > 0) {
      const k = 1 - P.stumble / 0.45;
      dip += Math.sin(k * Math.PI) * 34;
      roll = Math.sin(k * Math.PI * 2) * 0.09;
    }
    const air = clamp(P.y / 208, 0, 1);
    this.cam = {
      W, H,
      f: H * 0.8,
      vx: W / 2,
      // Looking a little down while high in the air keeps the obstacle under you in view.
      hy: H * (0.38 - air * 0.07),
      x: LANE + (running && P.ground ? Math.sin(P.phase * 0.5) * 5 : 0),
      y: EYE + P.y + bob * (1 - P.duckK) - dip - P.duckK * 62,
      z: P.x - BACK,
      roll,
    };
  },
  _proj(x, y, z) {
    const C = this.cam;
    const d = z - C.z;
    if (d < NEAR) return null;
    const s = C.f / d;
    return { x: C.vx + (x - C.x) * s, y: C.hy + (C.y - y) * s, s, d };
  },

  ...drawing,
};
