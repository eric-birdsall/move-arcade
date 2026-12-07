// Hose Heroes: ride on the back of a fire engine down a town street and spray the water cannon at
// numbered fires. Fires go out in order (1, 2, 3 ...): each one shrinks while water hits it and never
// grows back, and water on the wrong number just fizzles while the voice points to the right one.
// The truck stops at each fire, so there is no clock and nothing to fail.
//
// Aim: hold your hands together in front of you like gripping the nozzle; the water lands between
// them. Water flows while a hand is raised above the middle of your chest. One visible hand aims alone.
// The splash is wide and the stream bends gently toward the fire to do next; when someone is stuck the
// fire glows, an arrow points to it and (little kids) the pull keeps growing until it always lands.
// Mouse / touch: hold down to spray at that spot. Keyboard: arrow keys aim, hold Space to spray.
//
// The view is a Canvas 2D pinhole camera on the back of the truck (world x = sideways, y = up,
// z = distance down the street), the same approach as Jungle Run.

import { say } from '../../engine/voice.js';
import { settings } from '../../engine/settings.js';
import { clamp, lerp, rnd, pick, EYE, CAM_X, HOUSE_X, SPACING, NEAR, FRIEND_COLORS, houseH, stopZ } from './world.js';
import { drawing } from './draw.js';

const MODES = {
  normal: { stops: [1, 2, 2, 3, 4, 4, 5, 5], hold: 3, splash: 0.075, magR: 0.22, magK: 0.35, speed: 380 },
  kid: { stops: [1, 2, 2, 3, 3], hold: 2, splash: 0.11, magR: 0.34, magK: 0.6, speed: 340 },
};

const ONES = ['zero', 'one', 'two', 'three', 'four', 'five', 'six', 'seven', 'eight', 'nine', 'ten', 'eleven',
  'twelve', 'thirteen', 'fourteen', 'fifteen', 'sixteen', 'seventeen', 'eighteen', 'nineteen'];
const TENS = ['', '', 'twenty', 'thirty', 'forty', 'fifty', 'sixty', 'seventy', 'eighty', 'ninety'];
const words = (n) => (n < 20 ? ONES[n] : n < 100 ? TENS[Math.floor(n / 10)] + (n % 10 ? '-' + ONES[n % 10] : '') : String(n));
const cap = (s) => s[0].toUpperCase() + s.slice(1);
const THANKS = ['Thank you!', 'Hooray!', 'My hero!', 'Thanks!'];

const STYLE = `
.hh-tap { position: fixed; inset: 0; touch-action: none; }
.hh-friends { width: min(80vw, 760px); height: auto; display: block; background: #fff5e0; border-radius: 24px; }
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
function getNoise(a) {
  if (!noiseBuf) {
    noiseBuf = a.createBuffer(1, a.sampleRate, a.sampleRate);
    const ch = noiseBuf.getChannelData(0);
    for (let i = 0; i < ch.length; i++) ch[i] = Math.random() * 2 - 1;
  }
  return noiseBuf;
}
function noise(d, o = {}) {
  const a = audio(); if (!a) return;
  const t = a.currentTime;
  const src = a.createBufferSource(), f = a.createBiquadFilter(), g = a.createGain();
  src.buffer = getNoise(a); f.type = 'bandpass'; f.frequency.value = o.freq || 800; f.Q.value = o.q || 1;
  g.gain.setValueAtTime(o.vol || 0.12, t); g.gain.exponentialRampToValueAtTime(0.0001, t + d);
  src.connect(f); f.connect(g); g.connect(a.destination);
  src.start(t, Math.random() * 0.5); src.stop(t + d + 0.02);
}
const sfx = {
  siren: () => [0, 1, 2, 3].forEach((i) => tone(i % 2 ? 587 : 784, 0.32, { type: 'triangle', vol: 0.06, delay: i * 0.34 })),
  brake: () => noise(0.5, { freq: 2600, q: 0.6, vol: 0.05 }),
  sizzle: () => noise(0.18, { freq: 3800, q: 0.8, vol: 0.05 }),
  fizzle: () => tone(330, 0.2, { type: 'sine', slide: 250, vol: 0.06 }),
  out: () => { noise(0.5, { freq: 1500, q: 0.5, vol: 0.09 }); [784, 988, 1319].forEach((f, i) => tone(f, 0.22, { type: 'triangle', vol: 0.09, delay: 0.12 + i * 0.09 })); },
  yay: () => [523, 659, 784, 1047, 784, 1047].forEach((f, i) => tone(f, 0.26, { type: 'triangle', vol: 0.12, delay: i * 0.11 })),
};

export const hoseHeroes = {
  title: 'Hose Heroes',

  // The engine's hand glows would float over the street; the cannon's aim ring shows where you point.
  get drawsHands() {
    const s = this.engine?.state;
    return (s === 'running' || s === 'grace') && this.phase !== 'results';
  },

  start(engine) {
    this.engine = engine;
    if (!document.querySelector('style[data-hh]')) {
      const s = document.createElement('style');
      s.dataset.hh = '';
      s.textContent = STYLE;
      document.head.appendChild(s);
    }
    this._buildUI();
    this.keys = new Set();
    this._onKey = (e) => {
      if (e.target.closest?.('input, select, textarea')) return;
      const k = e.key.toLowerCase();
      if (!['arrowleft', 'arrowright', 'arrowup', 'arrowdown', ' '].includes(k)) return;
      if (!['running', 'grace'].includes(this.engine.state) || this.phase === 'results') return;
      e.preventDefault();
      this.keys.add(k);
      this.keyT = this.time;
    };
    this._onKeyUp = (e) => this.keys.delete(e.key.toLowerCase());
    this._onBlur = () => { this.keys.clear(); this.pointer.down = false; };
    addEventListener('keydown', this._onKey);
    addEventListener('keyup', this._onKeyUp);
    addEventListener('blur', this._onBlur);
    this.time = 0;
    this._newGame();
  },

  stop() {
    removeEventListener('keydown', this._onKey);
    removeEventListener('keyup', this._onKeyUp);
    removeEventListener('blur', this._onBlur);
    this._hiss(0, true);
    this.engine?.ui.prompt(null);
  },

  onPause() {
    this._onBlur();
    this._hiss(0);
    this.engine.ui.prompt(null);
  },

  onResume() {
    if (this.promptText) { this.engine.ui.prompt(this.promptText, { speak: false }); say(this.promptText, { force: true }); }
  },

  // ---------- setup ----------
  _buildUI() {
    const layer = this.engine.ui.gameLayer;
    this.pointer = { x: 0, y: 0, down: false };
    // Mouse / touch: hold down to spray at that spot (in ?sim=1 the mouse is a hand instead).
    this.tapEl = document.createElement('div');
    this.tapEl.className = 'hh-tap';
    if (!this.engine.simMode) {
      const at = (e) => { this.pointer.x = e.clientX; this.pointer.y = e.clientY; };
      this.tapEl.addEventListener('pointerdown', (e) => {
        e.preventDefault(); at(e); this.pointer.down = true;
        try { this.tapEl.setPointerCapture(e.pointerId); } catch {}
      });
      this.tapEl.addEventListener('pointermove', at);
      for (const ev of ['pointerup', 'pointercancel']) this.tapEl.addEventListener(ev, () => { this.pointer.down = false; });
    }
    layer.appendChild(this.tapEl);

  },

  _newGame() {
    this.kid = !!settings.kidMode;
    this.M = this.kid ? MODES.kid : MODES.normal;
    this.engine.finish(null);
    this.tapEl.classList.remove('ma-hidden');
    this.stops = this.M.stops.map((n, k) => this._makeStop(k, n));
    this.finishZ = stopZ(this.stops.length);
    this.stationZ = this.finishZ + 700;
    this.stopIdx = 0;
    this.truckZ = 0;
    this.v = 0;
    this.phase = 'intro';
    this.phaseT = 0;
    this.saved = [];
    this.stars = 0;
    this.aim = null;      // smoothed raw aim point (screen px)
    this.hit = null;      // where the water lands, after the gentle pull
    this.spray = 0;       // 0..1 stream strength
    this.source = 'body';
    this.keyAim = null;
    this.keyT = -99;
    this.parts = [];
    this.fly = [];
    this.lastHelp = -99;
    this.lastWrong = -99;
    this.sizzleT = 0;
    this.lastLift = -99;
    this.promptText = '';
    this._prompt('Hose Heroes! Lift both hands together to spray the water.');
  },

  // A stop has n numbered fires in some of six spots: a house window (A), a yard thing (B) and a rooftop (C),
  // on either side of the street. Numbers are shuffled across the spots, so you find each numeral by looking.
  _makeStop(k, n) {
    const S = stopZ(k);
    const slots = [];
    for (const side of [-1, 1]) {
      const iA = Math.round((S + 520 - 100 - 60) / SPACING), iC = Math.round((S + 760 - 100) / SPACING);
      slots.push({ side, host: 'window', x: side * HOUSE_X, y: 105, z: SPACING * iA + 100 + 60, R: 52, big: false });
      const host = pick(['trash', 'doghouse', 'car']);
      slots.push({ side, host, x: side * (host === 'car' ? 228 : 255), y: { trash: 72, doghouse: 66, car: 82 }[host], z: S + 610, R: 46, big: false });
      slots.push({ side, host: 'roof', x: side * (HOUSE_X + 55), y: houseH(iC, side) + 38, z: SPACING * iC + 100, R: 68, big: true });
    }
    // Single-fire stops use an easy spot; otherwise any n of the six spots.
    let chosen;
    if (n === 1) chosen = [pick(slots.filter((s) => s.host !== 'roof'))];
    else chosen = slots.slice().sort(() => Math.random() - 0.5).slice(0, n);
    const nums = chosen.map((_, i) => i + 1).sort(() => Math.random() - 0.5);
    const fires = chosen.map((s, i) => ({
      ...s, num: nums[i], water: 0, need: this.M.hold * (s.big ? 1.4 : 1), out: false, outT: 0, seed: Math.random() * 10,
      friend: { window: 'person', roof: 'cat', trash: 'bird', doghouse: 'puppy', car: 'person' }[s.host],
      color: pick(FRIEND_COLORS), shirt: pick(['#e8483c', '#3f86c8', '#5aa85a', '#9a62c8', '#f2a03b']), thanks: pick(THANKS),
      scr: null,
    }));
    fires.sort((a, b) => a.num - b.num);
    return { z: S, n, fires, next: 1, done: false };
  },

  _prompt(text) {
    this.promptText = text;
    this.engine.ui.prompt(text, { speak: false });
    say(text, { force: true });
  },

  _hiss(level, kill = false) {
    const a = AC;
    if (!a) { if (level > 0) audio(); if (!AC) return; }
    if (!this.hissNode && !kill) {
      const src = AC.createBufferSource(), f = AC.createBiquadFilter(), g = AC.createGain();
      src.buffer = getNoise(AC); src.loop = true;
      f.type = 'bandpass'; f.frequency.value = 1700; f.Q.value = 0.5;
      g.gain.value = 0;
      src.connect(f); f.connect(g); g.connect(AC.destination);
      src.start();
      this.hissNode = { src, g };
    }
    if (!this.hissNode) return;
    this.hissNode.g.gain.setTargetAtTime(level, AC.currentTime, 0.05);
    if (kill) { try { this.hissNode.src.stop(AC.currentTime + 0.2); } catch {} this.hissNode = null; }
  },

  // ---------- camera ----------
  _camera(W, H) {
    const moving = this.v > 5;
    const bob = moving ? Math.sin(this.time * 11) * 2.2 * clamp(this.v / 300, 0, 1) : 0;
    this.cam = {
      W, H,
      f: Math.min(H * 0.85, W * 0.48),
      vx: W / 2,
      hy: H * 0.46 + (this.brakeDip || 0) * H * 0.02,
      x: CAM_X,
      y: EYE + bob,
      z: this.truckZ,
    };
  },
  _proj(x, y, z) {
    const C = this.cam;
    const d = z - C.z;
    if (d < NEAR) return null;
    const s = C.f / d;
    return { x: C.vx + (x - C.x) * s, y: C.hy + (C.y - y) * s, s, d };
  },

  // Screen centre and radius of a fire's flames (used for aiming, hits and drawing the number badge).
  _fireScreen(f) {
    const p = this._proj(f.x, f.y, f.z);
    if (!p) return null;
    const left = f.out ? 0 : 1 - f.water / f.need;
    const scale = 0.25 + 0.75 * left;
    const r = f.R * p.s;
    return { x: p.x, y: p.y - r * 0.8 * scale, bx: p.x, by: p.y, r, scale, hitR: Math.max(r * (0.55 + 0.6 * scale), this.cam.H * 0.05) };
  },

  // ---------- input ----------
  _readAim(input, dt) {
    const { W, H } = input;
    // Mouse / touch while pressed.
    if (this.pointer.down) { this.source = 'pointer'; return { x: this.pointer.x, y: this.pointer.y, spraying: true }; }
    // Keyboard: arrows move the aim, Space sprays. Used for a few seconds after the last key.
    if (this.keys.size || this.time - this.keyT < 2.5) {
      if (!this.keyAim) this.keyAim = { x: W / 2, y: H * 0.45 };
      const sp = H * 0.8 * dt;
      if (this.keys.has('arrowleft')) this.keyAim.x -= sp;
      if (this.keys.has('arrowright')) this.keyAim.x += sp;
      if (this.keys.has('arrowup')) this.keyAim.y -= sp;
      if (this.keys.has('arrowdown')) this.keyAim.y += sp;
      this.keyAim.x = clamp(this.keyAim.x, 0, W); this.keyAim.y = clamp(this.keyAim.y, H * 0.05, H * 0.85);
      if (this.keys.size) this.keyT = this.time;
      this.source = 'keys';
      return { x: this.keyAim.x, y: this.keyAim.y, spraying: this.keys.has(' ') };
    }
    this.source = 'body';
    // Body: hands raised above the middle of the chest aim; the water lands between them.
    const m = input.player?.present ? input.player.metrics : null;
    if (!m?.shoulderMid || !(m.scale > 0) || !input.view?.box) return null;
    const chest = input.view.toScreen({ x: m.shoulderMid.x, y: m.shoulderMid.y + m.scale * 0.85 }).y;
    const hands = ['left', 'right'].map((s) => input.hands[s]).filter((h) => h.visible);
    if (!hands.length) return null;
    const up = hands.filter((h) => h.y < chest);
    const use = up.length ? up : hands;
    const x = use.reduce((a, h) => a + h.x, 0) / use.length, y = use.reduce((a, h) => a + h.y, 0) / use.length;
    return { x, y, spraying: up.length > 0 };
  },

  // ---------- update ----------
  update(dt, input) {
    this.time += dt;
    this.phaseT += dt;
    if (this.phase === 'results') { this._hiss(0); return; }
    const { W, H } = input;
    this._camera(W, H);
    this.brakeDip = Math.max(0, (this.brakeDip || 0) - dt * 3);

    // Driving.
    const stop = this.stops[this.stopIdx];
    if (this.phase === 'intro' && this.phaseT > 3) {
      this.phase = 'drive'; this.phaseT = 0; sfx.siren();
    }
    if (this.phase === 'drive' || this.phase === 'home') {
      const target = this.phase === 'home' ? this.finishZ : stop.z;
      const dist = target - this.truckZ;
      const vmax = Math.min(this.M.speed, Math.sqrt(2 * 300 * Math.max(0, dist)) + 8);
      this.v = Math.min(vmax, this.v + 320 * dt);
      this.truckZ += this.v * dt;
      if (this.truckZ >= target - 0.5) {
        this.truckZ = target; this.v = 0; this.brakeDip = 1; sfx.brake();
        if (this.phase === 'home') { this.phase = 'finish'; this.phaseT = 0; sfx.yay(); this._prompt('Back at the fire station! Great job, Hose Heroes!'); }
        else this._arrive();
      }
    }
    if (this.phase === 'finish' && this.phaseT > 3) this._showResults();
    if (this.phase === 'cleared' && this.phaseT > 2.6) {
      this.stopIdx++;
      this.phaseT = 0;
      if (this.stopIdx >= this.stops.length) { this.phase = 'home'; this._prompt('Every fire is out! Drive back to the fire station.'); }
      else { this.phase = 'drive'; this._prompt(pick(['Here we go!', 'Off to the next fire!', 'Nee-naw! Next fire!'])); }
      sfx.siren();
    }

    // Aim and spray.
    const raw = this._readAim(input, dt);
    const spraying = !!raw?.spraying && this.phase !== 'intro' && this.phase !== 'finish';
    if (raw) {
      if (!this.aim || this.source !== 'body') this.aim = { x: raw.x, y: raw.y };
      else { const k = 1 - Math.exp(-dt / 0.07); this.aim.x += (raw.x - this.aim.x) * k; this.aim.y += (raw.y - this.aim.y) * k; }
    }
    this.spray = clamp(this.spray + (spraying ? dt / 0.15 : -dt / 0.2), 0, 1);
    if (spraying) this.lastSpray = this.time;
    this._hiss(this.spray * 0.06);

    // Fire geometry on screen for hits, badges and the pull.
    const fires = this.phase === 'stop' ? stop.fires : [];
    for (const s of this.stops) for (const f of s.fires) f.scr = this._fireScreen(f);
    const cur = fires.find((f) => f.num === stop?.next && !f.out);

    // Where the water lands: the aim point, pulled gently toward the fire to do next.
    if (this.aim) {
      let hx = this.aim.x, hy = this.aim.y;
      if (cur?.scr) {
        const d = Math.hypot(cur.scr.x - hx, cur.scr.y - hy);
        const range = this.M.magR * H + cur.scr.hitR;
        let k = d < range ? this.M.magK * (1 - d / range) : 0;
        // Little kids: the longer they are stuck, the stronger the pull, until it always lands.
        if (this.kid) k = Math.max(k, clamp((this.stuck - 5) / 6, 0, 1));
        hx = lerp(hx, cur.scr.x, k); hy = lerp(hy, cur.scr.y, k);
      }
      this.hit = { x: hx, y: hy };
    }

    if (this.phase === 'stop') this._updateStop(dt, stop, cur, H);
    this._updateParts(dt);
  },

  _arrive() {
    const stop = this.stops[this.stopIdx];
    this.phase = 'stop'; this.phaseT = 0; this.stuck = 0; this.lastHelp = this.time;
    const first = this.stopIdx === 0;
    if (stop.n === 1) this._prompt(first ? 'A fire! It has number one. Lift your hands and spray the water on it!' : 'Number one! Spray the fire!');
    else this._prompt(`${cap(words(stop.n))} fires! Put out number one first.`);
  },

  _updateStop(dt, stop, cur, H) {
    if (!cur) return;
    const splash = this.M.splash * H;
    let onCur = false, wrong = null;
    if (this.spray > 0.6 && this.hit) {
      for (const f of stop.fires) {
        if (f.out || !f.scr) continue;
        if (Math.hypot(f.scr.x - this.hit.x, f.scr.y - this.hit.y) < f.scr.hitR + splash) {
          if (f === cur) onCur = true;
          else if (!wrong) wrong = f;
        }
      }
    }
    if (onCur) {
      cur.water += dt;
      this.stuck = 0;
      this.sizzleT -= dt;
      if (this.sizzleT <= 0) { sfx.sizzle(); this.sizzleT = 0.28; }
      if (Math.random() < dt * 14) this._steam(cur.scr.x + rnd(-1, 1) * cur.scr.r * 0.5, cur.scr.y, cur.scr.r);
      if (cur.water >= cur.need) this._putOut(stop, cur);
    } else {
      this.stuck += dt;
      if (wrong) {
        if (Math.random() < dt * 10) this._steam(wrong.scr.x, wrong.scr.y, wrong.scr.r * 0.5);
        if (this.time - this.lastWrong > 4) {
          this.lastWrong = this.time; this.lastHelp = this.time; sfx.fizzle();
          this._prompt(`That's number ${words(wrong.num)}. Find number ${words(cur.num)}!`);
        }
      }
    }
    // Stuck help: glow and arrow after 5 s (drawn in render), plus a spoken nudge every 8 s.
    if (this.stuck > 5 && this.time - this.lastHelp > 8) {
      this.lastHelp = this.time;
      const lifted = this.time - (this.lastSpray ?? -99) < 1;
      this._prompt(lifted ? `Point the water at number ${words(cur.num)}!` : 'Lift your hands up together to spray the water!');
    }
  },

  _putOut(stop, f) {
    f.out = true; f.outT = this.time;
    sfx.out();
    for (let i = 0; i < 10; i++) this._steam(f.scr.x + rnd(-1, 1) * f.scr.r, f.scr.y, f.scr.r * 1.3);
    this.saved.push({ friend: f.friend, color: f.color, shirt: f.shirt });
    this.fly.push({ x: f.scr.x, y: f.scr.y, t: 0 });
    this.stuck = 0;
    stop.next++;
    const left = stop.n - stop.next + 1;
    if (left <= 0) {
      stop.done = true;
      this.phase = 'cleared'; this.phaseT = 0;
      this._prompt(stop.n === 1 ? `It's out! ${f.thanks}` : `All ${words(stop.n)} fires are out! Great job!`);
    } else {
      const lefts = left === 1 ? 'One left!' : `${cap(words(left))} left!`;
      this._prompt(`Number ${words(f.num)} is out! ${lefts} Now number ${words(stop.next)}.`);
    }
  },

  _steam(x, y, r) {
    this.parts.push({ x, y, vx: rnd(-20, 20), vy: rnd(-90, -40), r: r * rnd(0.25, 0.45), life: 1, k: 'steam' });
  },
  _updateParts(dt) {
    for (const p of this.parts) { p.x += p.vx * dt; p.y += p.vy * dt; p.r *= 1 + dt * 0.8; p.life -= dt * 0.9; }
    this.parts = this.parts.filter((p) => p.life > 0);
    for (const s of this.fly) s.t += dt * 1.4;
    const landed = this.fly.filter((s) => s.t >= 1).length;
    if (landed) { this.stars += landed; this.fly = this.fly.filter((s) => s.t < 1); }
  },

  _showResults() {
    this.phase = 'results';
    this.engine.ui.prompt(null);
    this.promptText = '';
    this.tapEl.classList.add('ma-hidden');
    const n = this.saved.length;
    const cv = document.createElement('canvas');
    cv.width = 760; cv.height = 300;
    cv.className = 'hh-friends';
    this._drawFriends(cv);
    this.engine.finish({
      title: 'All the fires are out!',
      line: `${n} fires out! ${n} friends saved!`,
      body: cv,
      say: `You put out ${words(n)} fires and helped ${words(n)} friends. Thank you, Hose Heroes!`,
      again: { onClick: () => this._newGame() },
    });
  },

  _fireAt(x, z) {
    for (const s of this.stops) for (const f of s.fires) if (f.host === 'window' && f.x === x && Math.abs(f.z - z) < 1) return f;
    return null;
  },

  // Cannon pivot and barrel tip on screen.
  _cannon() {
    const { W, H } = this.cam;
    const px = W * 0.44, py = H * 0.86;
    const tgt = this.hit || { x: W / 2, y: H * 0.45 };
    const ang = Math.atan2(tgt.y - py, tgt.x - px);
    const L = H * 0.15 * (0.75 + 0.25 * Math.abs(Math.cos(ang)));
    return { px, py, ang, tx: px + Math.cos(ang) * L, ty: py + Math.sin(ang) * L };
  },

  ...drawing,
};
