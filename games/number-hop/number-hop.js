// Number Hop: numbered lily pads lie in front of you, behind you, and to your left and right. The
// frog asks for a number ("Hop to number four!") and you hop onto that pad for real. Forward and back
// come from how big your body looks compared with where you started (the same measure as the engine's
// Move forward / Move back card); left and right come from where your hips are. Later questions
// count on ("Hop to three. Now one more than three!") and, for big kids, add two numbers.
// No-fail: a wrong pad just says its number, and a hint lights the right pad and says which way.
// At Close (laptop) distance there's no room to hop, so you touch the pads with a hand
// instead ("Touch number four!") and the frog hops there for you.

import { say } from '../../engine/voice.js';
import { settings } from '../../engine/settings.js';
import { drawCameraPreview, cameraPreviewHeight } from '../../engine/camera-preview.js';
import { BodyFollower, bodyZones } from '../../engine/body-space.js';

const clamp = (x, a, b) => Math.max(a, Math.min(b, x));
const lerp = (a, b, k) => a + (b - a) * k;
const WORDS = ['zero', 'one', 'two', 'three', 'four', 'five', 'six', 'seven', 'eight', 'nine', 'ten', 'eleven', 'twelve'];
const word = (n) => WORDS[n] || String(n);
const Cap = (s) => s[0].toUpperCase() + s.slice(1);
const pick = (a) => a[(Math.random() * a.length) | 0];
// Art from mini-games (assets/CREDITS.md): the Chibi Critters Frog sprite sheets and baked pond
// lily pads. Until they load, the frog and pads are drawn by hand (drawFrogShape, drawPadShape).
const art = {};
function sprite(name) {
  if (typeof Image === 'undefined') return null;
  if (!art[name]) { art[name] = new Image(); art[name].src = new URL(`./assets/${name}.png`, import.meta.url).href; }
  const img = art[name];
  return img.complete && img.naturalWidth ? img : null;
}
const FROG = { frame: 256, feet: 214.6, idle: 24, jump: 15, wave: 16 }; // assets/sprites.json
const PAD = { anchor: [212, 165], radius: 213.33 }; // the same for every lily*.png
const HOP_S = 0.65; // the 15 jump frames, played this fast for one hop
const shuffle = (a) => { for (let i = a.length - 1; i > 0; i--) { const j = (Math.random() * (i + 1)) | 0; [a[i], a[j]] = [a[j], a[i]]; } return a; };

// ---------- sensing ----------
// Thresholds, measured from the home spot: sideways in body units (≈ shoulder widths), forward and
// back as log of body size. A small kid's hop (~35 cm from 2.5 m) is about 1.2 units sideways and
// about ±0.13 in size, so these sit near halfway.
const SIDE = 0.6;
const DEPTH = 0.095;
const HOLD = 0.3; // seconds on a pad before it counts as a landing
const TYPICAL = 1.6; // a typical hop, in threshold multiples (where the pads are drawn)

export class HopSense {
  constructor() { this.reset(); }

  reset() {
    this.home = null; // { x, ls }  (ls = log body size)
    this.x = null;
    this.ls = null;
    this.nx = 0; // sideways offset / SIDE  (+ = player's right = screen right)
    this.nz = 0; // forward offset / DEPTH  (+ = toward the screen)
    this.raw = 'center';
    this.zone = 'center'; // last pad landed on ('center' is the middle pad)
    this.cand = null;
    this.candT = 0;
    this.seen = false;
  }

  setHome() {
    if (this.x == null) return false;
    this.home = { x: this.x, ls: this.ls };
    this.zone = 'center';
    this.cand = null;
    return true;
  }

  // Returns the pad just landed on this frame, or null.
  update(dt, player) {
    const m = player?.present ? player.metrics : null;
    this.seen = !!(m && m.shouldersOk && m.scale > 0);
    if (!this.seen) { this.cand = null; return null; }
    const x = (m.hipMid || m.shoulderMid).x, ls = Math.log(m.scale);
    if (this.x == null) { this.x = x; this.ls = ls; }
    this.x = lerp(this.x, x, Math.min(1, dt / 0.08));
    this.ls = lerp(this.ls, ls, Math.min(1, dt / 0.15));
    const h = this.home;
    if (!h) return null;
    const unit = Math.exp(h.ls);
    this.nx = (this.x - h.x) / unit / SIDE;
    this.nz = (this.ls - h.ls) / DEPTH;

    const ax = Math.abs(this.nx), az = Math.abs(this.nz);
    let raw = null; // null: in the water between pads
    if (Math.max(ax, az) > 1) raw = ax >= az ? (this.nx > 0 ? 'right' : 'left') : (this.nz > 0 ? 'front' : 'back');
    else if (ax < 0.6 && az < 0.55) raw = 'center';
    this.raw = raw;

    // Standing in the middle: follow slow drift (shuffling feet, camera auto-exposure).
    if (raw === 'center' && this.zone === 'center') {
      const k = Math.min(1, dt / 3);
      h.x += (this.x - h.x) * k;
      h.ls += (this.ls - h.ls) * k;
    }

    if (!raw || raw === this.zone) { this.cand = null; return null; }
    if (this.cand !== raw) { this.cand = raw; this.candT = 0; }
    this.candT += dt;
    if (this.candT < HOLD) return null;
    this.zone = raw;
    this.cand = null;
    return raw;
  }
}

// ---------- sounds ----------
let AC = null;
function audio() {
  if (!AC) { try { AC = new (window.AudioContext || window.webkitAudioContext)(); } catch { return null; } }
  if (AC.state === 'suspended') AC.resume();
  return AC;
}
function tone(f, d, { type = 'sine', vol = 0.15, slide = 0, delay = 0 } = {}) {
  const a = audio(); if (!a) return;
  const t = a.currentTime + delay;
  const o = a.createOscillator(), g = a.createGain();
  o.type = type;
  o.frequency.setValueAtTime(f, t);
  if (slide) o.frequency.exponentialRampToValueAtTime(slide, t + d);
  g.gain.setValueAtTime(0.0001, t);
  g.gain.exponentialRampToValueAtTime(vol, t + 0.01);
  g.gain.exponentialRampToValueAtTime(0.0001, t + d);
  o.connect(g); g.connect(a.destination);
  o.start(t); o.stop(t + d + 0.03);
}
const sfx = {
  plop: () => { tone(260, 0.16, { slide: 520, vol: 0.2 }); tone(90, 0.12, { vol: 0.15 }); },
  boing: () => tone(330, 0.22, { type: 'triangle', slide: 200, vol: 0.12 }),
  yes: () => [659, 784, 1047].forEach((f, i) => tone(f, 0.2, { type: 'triangle', delay: i * 0.08, vol: 0.13 })),
  ribbit: () => { tone(180, 0.07, { type: 'square', vol: 0.05, slide: 260 }); tone(200, 0.09, { type: 'square', vol: 0.05, slide: 300, delay: 0.11 }); },
  party: () => [523, 659, 784, 1047, 784, 1047, 1319].forEach((f, i) => tone(f, 0.25, { type: 'triangle', delay: i * 0.11, vol: 0.12 })),
};

// ---------- game ----------
const SLOTS = ['front', 'back', 'left', 'right'];
const WHERE = { front: 'in front of you', back: 'behind you', left: 'to your left', right: 'to your right' };
const WHERE_T = { front: 'up high', back: 'down low', left: 'on your left', right: 'on your right' }; // touch mode
const TOUCH_HOLD = 0.15; // seconds a hand rests on a pad before it counts (touch mode)
const ROUNDS = { kid: 8, normal: 10 };
const HINT_S = 9; // no landing on the right pad this long: light it up and say where it is
const PRAISE = ['Great hopping!', 'Ribbit! Yes!', 'You found it!', 'Super hop!', 'Well done!'];

export const numberHop = {
  title: 'Number Hop',

  // Touch mode leaves the hand glows to the engine, so you can see where your hands are.
  get drawsHands() {
    const s = this.engine?.state;
    return !this.touch && (s === 'running' || s === 'grace') && this.phase !== 'done';
  },

  start(engine) {
    this.engine = engine;
    this.sense = new HopSense();
    this.reset();
  },

  stop() {
    this.engine?.ui.prompt(null);
  },

  reset() {
    this.sense.reset();
    this.touch = settings.distance !== 'far';
    this.cover = {}; // touch mode: slot -> seconds a hand has been on it
    this.spent = {}; // touch mode: slot already counted; the hand has to leave it first
    this.frogAt = null; // touch mode: { slot, t } the frog hopping to a touched pad
    this.room = new BodyFollower(); // touch mode: where you are, so no pad sits on your face
    this.kid = settings.kidMode;
    this.rounds = this.kid ? ROUNDS.kid : ROUNDS.normal;
    this.solved = 0;
    this.pads = { front: 0, back: 0, left: 0, right: 0 };
    this.q = null;
    this.flash = {}; // slot -> seconds of glow (gold = right, red-free wiggle = wrong)
    this.wiggle = {};
    this.flowers = {}; // slot -> bloom time
    this.ripples = [];
    this.confetti = [];
    this.frog = { x: null, y: null, lift: 0, hopT: -9 };
    this.engine.finish(null);
    this._phase('intro');
    this.engine.ui.prompt(this.touch ? 'Touch the lily pads with your hands!' : 'Stand still on the middle lily pad!');
  },

  _phase(name) {
    this.phase = name;
    this.phaseT = 0;
    this.homeHint = false;
  },

  // A question is one or two steps: [{ n, line, hint }].
  _makeQ() {
    const s = this.solved;
    const level = s < 3 ? 0 : s < 6 ? 1 : 2; // kids: 1–5, 1–10, one more. Big kids: 1–10, one more/less, adding.
    let steps, top;
    if (level === 0 || (this.kid && level === 1)) {
      top = this.kid && level === 0 ? 5 : 10;
      const n = 1 + ((Math.random() * top) | 0);
      steps = [{ n, line: this.touch ? `Touch number ${word(n)}!` : `Hop to number ${word(n)}!`, hint: `${Cap(word(n))} is` }];
    } else if (level === 1 || this.kid) {
      // Counting on: land on a number, then find one more (or, for big kids, one less).
      top = this.kid ? 6 : 10;
      const less = !this.kid && Math.random() < 0.4;
      const a = less ? 2 + ((Math.random() * (top - 1)) | 0) : 1 + ((Math.random() * (top - 1)) | 0);
      const b = less ? a - 1 : a + 1;
      const rel = less ? 'one less than' : 'one more than';
      steps = [
        { n: a, line: this.touch ? `Touch ${word(a)}!` : `Hop to ${word(a)}!`, hint: `${Cap(word(a))} is` },
        { n: b, line: this.touch ? `Now touch ${rel} ${word(a)}!` : `Now hop to ${rel} ${word(a)}!`, hint: `${Cap(rel)} ${word(a)} is ${word(b)}! It's` },
      ];
    } else {
      top = 10;
      const sum = 3 + ((Math.random() * 7) | 0);
      const a = 1 + ((Math.random() * (sum - 1)) | 0), b = sum - a;
      steps = [{ n: sum, line: this.touch ? `Touch ${word(a)} plus ${word(b)}!` : `Hop to ${word(a)} plus ${word(b)}!`, hint: `${Cap(word(a))} plus ${word(b)} is ${word(sum)}! It's` }];
    }
    // Lay out the pads: the answers on distinct pads, other numbers on the rest.
    const slots = shuffle(SLOTS.slice());
    const pads = {};
    const used = new Set();
    steps.forEach((st, i) => { pads[slots[i]] = st.n; used.add(st.n); });
    const pool = shuffle(Array.from({ length: top }, (_, i) => i + 1).filter((n) => !used.has(n)));
    for (const sl of slots.slice(steps.length)) pads[sl] = pool.pop() ?? (Math.max(...used) + 1);
    return { steps, pads, step: 0 };
  },

  _ask() {
    this.q = this._makeQ();
    this.pads = this.q.pads;
    this.flowers = {};
    this._phase('ask');
    this.wrongs = 0;
    this.hinted = false;
    // A hand already resting on a pad doesn't answer the new question.
    for (const sl of SLOTS) this.spent[sl] = (this.cover[sl] || 0) > 0;
    this.engine.ui.prompt(this.q.steps[0].line);
  },

  _target() {
    const st = this.q?.steps[this.q.step];
    if (!st) return null;
    return SLOTS.find((sl) => this.pads[sl] === st.n);
  },

  _hint() {
    this.hinted = true;
    this.engine.ui.prompt(this._hintText());
  },

  update(dt, input) {
    const { W, H, t } = input;
    if ((settings.distance !== 'far') !== this.touch && this.phase !== 'done') { this.reset(); return; }
    this.phaseT += dt;
    if (this.touch && input.view?.box) this.room.update(input.player, (q) => input.view.toScreen(q), dt);
    const landed = this.touch ? this._touched(dt, input, W, H) : this.sense.update(dt, input.player);

    if (this.phase === 'intro' && this.touch) {
      if (this.phaseT > 2.5) { sfx.ribbit(); this._ask(); }
    } else if (this.phase === 'intro') {
      // Wait until the player is seen for a moment, then call that spot the middle pad.
      this.seenT = this.sense.seen ? (this.seenT || 0) + dt : 0;
      if (this.seenT > 1.2 && this.sense.setHome()) {
        sfx.ribbit();
        this._ask();
      }
    } else if (this.phase === 'ask') {
      if (landed && landed !== 'center') {
        const n = this.pads[landed];
        const st = this.q.steps[this.q.step];
        this._splash(landed, W, H);
        if (this.touch) this.frogAt = { slot: landed, t };
        if (n === st.n) {
          this.flash[landed] = 1.2;
          this.flowers[landed] = t;
          sfx.yes();
          if (this.q.step + 1 < this.q.steps.length) {
            // Counting on: stay on this pad and find the next number.
            this.q.step++;
            this.hinted = false;
            this.wrongs = 0;
            this.phaseT = 0;
            this.engine.ui.prompt(`${Cap(word(n))}! ${this.q.steps[this.q.step].line}`);
          } else {
            this.solved++;
            this._phase('good');
            this.engine.ui.prompt(`${Cap(word(n))}! ${pick(PRAISE)}`);
          }
        } else {
          sfx.boing();
          this.wiggle[landed] = 0.6;
          this.wrongs++;
          if (this.wrongs >= 2) this._hint();
          else this.engine.ui.prompt(`That's ${word(n)}. ${st.line.replace(/^Now /, '')}`);
        }
      } else if (landed === 'center') {
        sfx.plop();
      }
      if (!this.hinted && this.phaseT > HINT_S) this._hint();
      if (this.hinted && this.phaseT > HINT_S * 2.2) { this.phaseT = HINT_S; say(this._hintText(), { force: true }); }
    } else if (this.phase === 'good') {
      if (this.phaseT > 1.6) {
        if (this.solved >= this.rounds) {
          this._phase('done');
          sfx.party();
          this._party(W, H);
          this.engine.ui.prompt(null);
          this.engine.finish({
            compact: true,
            title: 'You are a super frog!',
            stars: this.solved,
            say: `${Cap(word(this.solved))} hops! You are a super frog!`,
            again: { label: 'Hop again', onClick: () => this.reset() },
          });
        } else if (this.touch || this.sense.zone === 'center') {
          this._ask();
        } else {
          this._phase('home');
          this.engine.ui.prompt('Hop back to the middle!');
        }
      }
    } else if (this.phase === 'home') {
      if (landed === 'center' || this.sense.zone === 'center') {
        sfx.plop();
        this._ask();
      } else if (this.phaseT > 12) {
        // Probably wandered, or the middle drifted: call wherever they are now the middle.
        if (this.sense.setHome()) { say('Okay! This is the middle now.', { force: true }); this._ask(); }
      } else if (this.phaseT > 6 && !this.homeHint) {
        this.homeHint = true;
        say('Hop back to the middle lily pad!', { force: true });
      }
    }

    // Frog follows the player's spot on the pond (touch mode: hops to a touched pad and back).
    const L = this._layout(W, H);
    const sx = this.sense.home ? clamp(this.sense.nx / TYPICAL, -1.25, 1.25) : 0;
    const sz = this.sense.home ? clamp(this.sense.nz / TYPICAL, -1.25, 1.25) : 0;
    let tx = L.cx + sx * L.dx, ty = L.cy - sz * L.dy;
    if (this.touch) {
      if (this.frogAt && t - this.frogAt.t > 1.3) this.frogAt = null;
      const p = this.frogAt ? L.pad[this.frogAt.slot] : L.pad.center;
      tx = p.x; ty = p.y;
    }
    const f = this.frog;
    if (f.x == null) { f.x = tx; f.y = ty; }
    const k = Math.min(1, dt * 10);
    const moved = Math.hypot(tx - f.x, ty - f.y);
    f.x += (tx - f.x) * k;
    f.y += (ty - f.y) * k;
    const jump = Math.max(0, input.signals?.height || 0);
    f.lift = lerp(f.lift, clamp(jump * 0.6 + moved / H * 1.5, 0, 0.6), Math.min(1, dt * 12));
    const jumped = input.signals?.events?.includes('jump');
    if (jumped) sfx.ribbit();
    // The sprite frog plays its jump once for a real jump, or when it sets off for another pad.
    if ((jumped || moved > H * 0.02) && t - f.hopT > HOP_S) f.hopT = t;

    for (const sl of SLOTS) {
      if (this.flash[sl]) this.flash[sl] = Math.max(0, this.flash[sl] - dt);
      if (this.wiggle[sl]) this.wiggle[sl] = Math.max(0, this.wiggle[sl] - dt);
    }
    for (const r of this.ripples) r.age += dt;
    this.ripples = this.ripples.filter((r) => r.age < 1.2);
    for (const c of this.confetti) { c.x += c.vx * dt; c.y += c.vy * dt; c.vy += H * 0.5 * dt; c.rot += c.spin * dt; c.life -= dt; }
    this.confetti = this.confetti.filter((c) => c.life > 0);
    if (this.phase === 'done' && Math.random() < dt * 3) this._party(W, H, 12);
  },

  _hintText() {
    const st = this.q.steps[this.q.step];
    const where = (this.touch ? WHERE_T : WHERE)[this._target()];
    return `${st.hint} ${where}!`;
  },

  // Touch mode: the pad a hand has just come to rest on, or null. A pad counts once per touch.
  _touched(dt, input, W, H) {
    const L = this._layout(W, H), reach = L.r + H * 0.03;
    let hit = null;
    for (const sl of SLOTS) {
      const p = L.pad[sl];
      const on = ['left', 'right'].some((side) => {
        const h = input.hands?.[side];
        return h?.visible && Math.hypot(h.x - p.x, (h.y - p.y) / 0.8) < reach;
      });
      if (!on) { this.cover[sl] = 0; this.spent[sl] = false; continue; }
      this.cover[sl] = (this.cover[sl] || 0) + dt;
      if (!this.spent[sl] && this.cover[sl] >= TOUCH_HOLD && !hit) { this.spent[sl] = true; hit = sl; }
    }
    return hit;
  },

  _splash(slot, W, H) {
    const L = this._layout(W, H);
    const p = L.pad[slot];
    this.ripples.push({ x: p.x, y: p.y, age: 0, r: L.r });
  },

  _party(W, H, n = 60) {
    const colors = ['#ff5a6e', '#ffb02e', '#ffe14d', '#4ade80', '#3ec5ff', '#ff7ad9', '#fff'];
    for (let i = 0; i < n; i++) {
      this.confetti.push({
        x: Math.random() * W, y: -H * 0.05 - Math.random() * H * 0.2,
        vx: (Math.random() - 0.5) * H * 0.3, vy: H * (0.1 + Math.random() * 0.3),
        rot: Math.random() * 6, spin: (Math.random() - 0.5) * 10, life: 3 + Math.random() * 2,
        color: pick(colors), s: H * (0.008 + Math.random() * 0.01),
      });
    }
  },

  _layout(W, H) {
    const cx = W / 2, cy = H * 0.57, r = Math.min(H * 0.105, W * 0.12);
    let dx = Math.min(W * 0.3, H * 0.43), dy = H * 0.27, fx = cx, fy = cy - dy, bx = cx, by = cy + dy;
    // Touch mode: the pads go round your real body. The top pad sits over your head (up close,
    // where your head reaches the top of the screen, up high beside it instead: never on your face)
    // and the side pads out past your shoulders, as far as the screen allows. The low pad, which
    // would land on your tummy, goes down low beside you on the left.
    const b = this.touch ? this.room?.b : null;
    if (b) {
      const z = bodyZones(b), head = z[0], topY = H * 0.2 + r * 0.8; // clear of the prompt bubble
      fy = Math.max(Math.min(fy, head.y0 - r * 0.8 - H * 0.02), topY);
      if (fy + r * 0.8 > head.y0) {
        fy = Math.max(topY, b.hy - b.u * 0.35);
        fx = Math.min(head.x1 + r + W * 0.02, W - r - W * 0.06);
      }
      const half = Math.max(cx - Math.min(...z.map((q) => q.x0)), Math.max(...z.map((q) => q.x1)) - cx);
      dx = Math.min(Math.max(dx, half + r + W * 0.02), W / 2 - r - W * 0.06);
      const torso = z[1];
      if (by - r * 0.8 < torso.y1 && bx + r > torso.x0 && bx - r < torso.x1) {
        bx = Math.max(torso.x0 - r - W * 0.02, r + W * 0.06);
        by = Math.min(by, H - r * 0.8 - H * 0.03);
        by = Math.max(by, cy + r * 1.8); // well below the left pad
      }
    }
    return {
      cx, cy, r, dx, dy,
      pad: {
        center: { x: cx, y: cy },
        front: { x: fx, y: fy },
        back: { x: bx, y: by },
        left: { x: cx - dx, y: cy },
        right: { x: cx + dx, y: cy },
      },
    };
  },

  render(ctx, input) {
    const { W, H, t } = input;
    const L = this._layout(W, H);

    // Pond
    const g = ctx.createLinearGradient(0, 0, 0, H);
    g.addColorStop(0, '#2b9bb8');
    g.addColorStop(1, '#16607e');
    ctx.fillStyle = g;
    ctx.fillRect(0, 0, W, H);
    ctx.save();
    ctx.strokeStyle = 'rgba(255,255,255,0.07)';
    ctx.lineWidth = Math.max(2, H * 0.004);
    for (let i = 0; i < 14; i++) {
      const y = ((i / 14) * H + t * H * 0.01) % H;
      ctx.beginPath();
      for (let x = 0; x <= W; x += W / 24) ctx.lineTo(x, y + Math.sin(x / W * 12 + t + i) * H * 0.008);
      ctx.stroke();
    }
    ctx.restore();
    drawReeds(ctx, W * 0.03, H, H, t, 1);
    drawReeds(ctx, W * 0.97, H, H, t, -1);

    // Ripples
    for (const r of this.ripples) {
      const u = r.age / 1.2;
      ctx.strokeStyle = `rgba(255,255,255,${0.6 * (1 - u)})`;
      ctx.lineWidth = H * 0.006;
      for (const m of [1, 1.35]) {
        ctx.beginPath();
        ctx.ellipse(r.x, r.y, r.r * (1 + u * 0.9) * m, r.r * 0.8 * (1 + u * 0.9) * m, 0, 0, Math.PI * 2);
        ctx.stroke();
      }
    }

    // Pads
    const target = this.phase === 'ask' ? this._target() : null;
    const homeGlow = !this.touch && (this.phase === 'home' || this.phase === 'intro');
    drawPad(ctx, L.pad.center.x, L.pad.center.y, L.r * 1.05, { t, glow: homeGlow ? 0.5 + 0.5 * Math.sin(t * 5) : 0, home: true });
    for (const sl of SLOTS) {
      const p = L.pad[sl];
      const wig = this.wiggle[sl] ? Math.sin(this.wiggle[sl] * 30) * L.r * 0.08 * this.wiggle[sl] : 0;
      const glow = this.hinted && sl === target ? 0.5 + 0.5 * Math.sin(t * 6) : 0;
      drawPad(ctx, p.x + wig, p.y, L.r, {
        t, glow, gold: this.flash[sl] || 0, n: this.phase === 'intro' ? null : this.pads[sl],
        flower: this.flowers[sl] != null ? Math.min(1, (t - this.flowers[sl]) / 0.5) : 0,
        bob: sl.length,
      });
    }

    // The player's frog
    drawFrog(ctx, this.frog.x ?? L.cx, this.frog.y ?? L.cy, H * 0.07, this.frog.lift, t, !this.touch && !this.sense.seen,
      this.phase === 'done' ? 'wave' : t - this.frog.hopT < HOP_S ? 'jump' : 'idle', t - this.frog.hopT);

    // Progress: a column of flowers on the right.
    const fs = H * 0.03, gap = Math.min(H * 0.075, (H * 0.72) / this.rounds);
    for (let i = 0; i < this.rounds; i++) {
      const x = W - H * 0.06, y = H * 0.2 + i * gap;
      if (i < this.solved) drawFlower(ctx, x, y, fs, 1);
      else {
        ctx.fillStyle = 'rgba(255,255,255,0.22)';
        ctx.beginPath(); ctx.arc(x, y, fs * 0.55, 0, Math.PI * 2); ctx.fill();
      }
    }

    // A small camera picture in a corner: green when you're in view, amber when the camera has
    // lost you (hopped out of the picture). Bottom left, clear of the pads; up close the low pad
    // can move down there, and then the picture goes to the top left instead.
    if (this.phase !== 'done') {
      const pw = Math.min(W * 0.2, H * 0.3), ph = cameraPreviewHeight(this.engine, input, pw), m = H * 0.03;
      if (ph) {
        let py = H - ph - m;
        const b = L.pad.back;
        if (b.x - L.r * 1.25 < m + pw && b.y + L.r > py) py = m;
        const ok = this.touch ? !!input.player?.present : this.sense.seen;
        drawCameraPreview(ctx, this.engine, input, m, py, pw, { ok });
      }
    }

    for (const c of this.confetti) {
      ctx.save();
      ctx.translate(c.x, c.y);
      ctx.rotate(c.rot);
      ctx.globalAlpha = Math.min(1, c.life);
      ctx.fillStyle = c.color;
      ctx.fillRect(-c.s, -c.s / 2, c.s * 2, c.s);
      ctx.restore();
    }
  },
};

// ---------- drawing ----------
function drawPad(ctx, x, y, r, { t, glow = 0, gold = 0, n = null, flower = 0, home = false, bob = 0 }) {
  const yb = y + Math.sin(t * 1.3 + bob) * r * 0.03;
  ctx.save();
  if (glow) {
    ctx.shadowColor = '#ffe14d';
    ctx.shadowBlur = r * 0.6 * glow + r * 0.2;
    ctx.fillStyle = `rgba(255,225,77,${0.35 + 0.4 * glow})`;
    ctx.beginPath(); ctx.ellipse(x, yb, r * 1.22, r * 1.0, 0, 0, Math.PI * 2); ctx.fill();
    ctx.shadowBlur = 0;
  }
  // shadow in the water
  ctx.fillStyle = 'rgba(0,30,40,0.3)';
  ctx.beginPath(); ctx.ellipse(x + r * 0.06, yb + r * 0.1, r, r * 0.8, 0, 0, Math.PI * 2); ctx.fill();
  const base = sprite(home ? 'lily-home' : 'lily');
  if (base) {
    // The mini-games pond lily pad, gold while it flashes, with its pink flower once it's been found.
    const k = r / PAD.radius;
    const put = (img, a = 1) => {
      if (!img || a <= 0) return;
      ctx.globalAlpha = Math.min(1, a);
      ctx.drawImage(img, x - PAD.anchor[0] * k, yb - PAD.anchor[1] * k, img.naturalWidth * k, img.naturalHeight * k);
      ctx.globalAlpha = 1;
    };
    put(base);
    put(sprite('lily-flower'), flower);
    put(sprite('lily-gold'), gold);
  } else drawPadShape(ctx, x, yb, r, gold, home);
  if (n != null) {
    ctx.font = `900 ${r * 0.95}px ui-rounded, system-ui, sans-serif`;
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.lineWidth = r * 0.14;
    ctx.strokeStyle = '#174a1c';
    ctx.lineJoin = 'round';
    ctx.strokeText(String(n), x, yb + r * 0.04);
    ctx.fillStyle = '#fff';
    ctx.fillText(String(n), x, yb + r * 0.04);
  }
  if (flower && !base) drawFlower(ctx, x + r * 0.62, yb - r * 0.42, r * 0.32 * flower, flower);
  ctx.restore();
}

// Hand-drawn pad, used until the sprites load.
function drawPadShape(ctx, x, yb, r, gold, home) {
  // leaf with a notch
  const pg = ctx.createRadialGradient(x - r * 0.3, yb - r * 0.3, r * 0.1, x, yb, r);
  pg.addColorStop(0, gold ? '#fff3a0' : home ? '#8fe37a' : '#6fd35e');
  pg.addColorStop(1, gold ? '#e0b520' : home ? '#3f9a3a' : '#2f8a35');
  ctx.fillStyle = pg;
  ctx.beginPath();
  ctx.moveTo(x, yb);
  ctx.ellipse(x, yb, r, r * 0.8, 0, -Math.PI / 2 + 0.28, -Math.PI / 2 - 0.28 + Math.PI * 2);
  ctx.closePath();
  ctx.fill();
  ctx.strokeStyle = 'rgba(20,70,25,0.45)';
  ctx.lineWidth = r * 0.03;
  for (let i = 0; i < 7; i++) {
    const a = -Math.PI / 2 + 0.6 + i * 0.8;
    ctx.beginPath(); ctx.moveTo(x, yb); ctx.lineTo(x + Math.cos(a) * r * 0.8, yb + Math.sin(a) * r * 0.64); ctx.stroke();
  }
}

function drawFlower(ctx, x, y, s, a) {
  ctx.save();
  ctx.globalAlpha = a;
  ctx.fillStyle = '#ff8fc8';
  for (let i = 0; i < 6; i++) {
    const ang = (i / 6) * Math.PI * 2;
    ctx.beginPath(); ctx.ellipse(x + Math.cos(ang) * s * 0.55, y + Math.sin(ang) * s * 0.55, s * 0.45, s * 0.28, ang, 0, Math.PI * 2); ctx.fill();
  }
  ctx.fillStyle = '#ffe14d';
  ctx.beginPath(); ctx.arc(x, y, s * 0.32, 0, Math.PI * 2); ctx.fill();
  ctx.restore();
}

// The Chibi Critters frog, facing you: idle, a hop (jump frames from age 0), or waving at the end.
function drawFrog(ctx, x, y, s, lift, t, faded, anim = 'idle', age = 0) {
  const sheet = sprite(`frog-${anim}`);
  if (!sheet) return drawFrogShape(ctx, x, y, s, lift, t, faded);
  const frames = FROG[anim];
  const i = anim === 'jump' ? Math.min(frames - 1, Math.floor(age / HOP_S * frames)) : Math.floor(t * 12) % frames;
  const size = s * 5; // the frog fills about 40% of its 256 px frame
  const k = size / FROG.frame;
  const feet = y + s * 0.55;
  ctx.save();
  ctx.globalAlpha = faded ? 0.45 : 1;
  ctx.fillStyle = 'rgba(0,30,20,0.3)';
  ctx.beginPath(); ctx.ellipse(x, feet, s * 0.7, s * 0.24, 0, 0, Math.PI * 2); ctx.fill();
  ctx.drawImage(sheet, i * FROG.frame, 0, FROG.frame, FROG.frame, x - size / 2, feet - FROG.feet * k - lift * s * 0.5, size, size);
  ctx.restore();
}

// Hand-drawn frog, used until the sprites load.
function drawFrogShape(ctx, x, y, s, lift, t, faded) {
  const up = lift * s * 1.2;
  ctx.save();
  ctx.globalAlpha = faded ? 0.45 : 1;
  ctx.fillStyle = 'rgba(0,30,20,0.3)';
  ctx.beginPath(); ctx.ellipse(x, y + s * 0.55, s * (0.9 - lift * 0.4), s * 0.3, 0, 0, Math.PI * 2); ctx.fill();
  ctx.translate(x, y - up);
  const st = 1 + lift * 0.15;
  ctx.scale(1 / st, st);
  // back legs
  ctx.fillStyle = '#2fa84a';
  for (const sd of [-1, 1]) { ctx.beginPath(); ctx.ellipse(sd * s * 0.62, s * 0.3, s * 0.38, s * 0.22, sd * 0.4, 0, Math.PI * 2); ctx.fill(); }
  // body
  const bg = ctx.createRadialGradient(-s * 0.2, -s * 0.2, s * 0.1, 0, 0, s);
  bg.addColorStop(0, '#9af07a');
  bg.addColorStop(1, '#2f9e45');
  ctx.fillStyle = bg;
  ctx.beginPath(); ctx.ellipse(0, 0, s * 0.75, s * 0.6, 0, 0, Math.PI * 2); ctx.fill();
  ctx.fillStyle = '#d9f7a8';
  ctx.beginPath(); ctx.ellipse(0, s * 0.2, s * 0.42, s * 0.3, 0, 0, Math.PI * 2); ctx.fill();
  // eyes
  const blink = (t % 4) < 0.12 ? 0.15 : 1;
  for (const sd of [-1, 1]) {
    ctx.fillStyle = '#3cb456';
    ctx.beginPath(); ctx.arc(sd * s * 0.34, -s * 0.5, s * 0.24, 0, Math.PI * 2); ctx.fill();
    ctx.fillStyle = '#fff';
    ctx.beginPath(); ctx.ellipse(sd * s * 0.34, -s * 0.52, s * 0.17, s * 0.17 * blink, 0, 0, Math.PI * 2); ctx.fill();
    ctx.fillStyle = '#1b2a1b';
    ctx.beginPath(); ctx.ellipse(sd * s * 0.34, -s * 0.5, s * 0.08, s * 0.09 * blink, 0, 0, Math.PI * 2); ctx.fill();
  }
  // smile and cheeks
  ctx.strokeStyle = '#1b5a26';
  ctx.lineWidth = s * 0.06;
  ctx.lineCap = 'round';
  ctx.beginPath(); ctx.arc(0, -s * 0.12, s * 0.32, 0.25, Math.PI - 0.25); ctx.stroke();
  ctx.fillStyle = 'rgba(255,120,150,0.5)';
  for (const sd of [-1, 1]) { ctx.beginPath(); ctx.arc(sd * s * 0.46, -s * 0.02, s * 0.08, 0, Math.PI * 2); ctx.fill(); }
  // front feet
  ctx.fillStyle = '#2fa84a';
  for (const sd of [-1, 1]) { ctx.beginPath(); ctx.ellipse(sd * s * 0.3, s * 0.55, s * 0.16, s * 0.1, 0, 0, Math.PI * 2); ctx.fill(); }
  ctx.restore();
}

function drawReeds(ctx, x, y, H, t, dir) {
  ctx.save();
  ctx.lineCap = 'round';
  for (let i = 0; i < 6; i++) {
    const bx = x + dir * i * H * 0.025, h = H * (0.22 + ((i * 37) % 10) / 60);
    const sway = Math.sin(t * 0.8 + i) * H * 0.012;
    ctx.strokeStyle = i % 2 ? '#2f7d3a' : '#3d9447';
    ctx.lineWidth = H * 0.012;
    ctx.beginPath(); ctx.moveTo(bx, y); ctx.quadraticCurveTo(bx + sway * 0.5, y - h * 0.6, bx + sway, y - h); ctx.stroke();
    if (i % 2 === 0) {
      ctx.fillStyle = '#7a4a24';
      ctx.beginPath(); ctx.ellipse(bx + sway, y - h, H * 0.011, H * 0.035, 0, 0, Math.PI * 2); ctx.fill();
    }
  }
  ctx.restore();
}
