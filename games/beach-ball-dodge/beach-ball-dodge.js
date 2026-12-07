// Beach Ball Dodge — Pool Party. Top-down view of a 13 m backyard pool with a 5 m round
// inflatable float in the middle. Beach-ball bots walk the pool deck and throw balls straight
// across the water (up/down the screen or side to side, never in an arc). Stay on the float and
// dodge them. A bonk knocks you back; knocked off the edge, you splash in and swim back.
//
// Moving: step left/right (and lean) to slide sideways; step toward / away from the camera to
// move down / up the float. On a touch screen a floating stick appears under the finger
// (engine/touch-stick.js) with a round pause button bottom left. Keys: WASD (arrows too, except
// in ?sim=1 where arrows step the fake body).
//
// The pool is the dedicated map `crucible`; the party kind is `livewire` (kept as the code names).

import { say } from '../../engine/voice.js';
import { saveResult, topScores } from '../../engine/storage.js';
import { TouchStick } from '../../engine/touch-stick.js';

export const MAP = { id: 'crucible', pool: 13, float: 5 }; // metres
export const KIND = 'livewire';

const ID = 'beach-ball-dodge';
const ROUND = 60;
const PX = 36; // px per metre in the 1000 x 650 picture
const CX = 500, CY = 330; // pool centre
const HALF = MAP.pool / 2, FR = MAP.float / 2;
const ME_R = 0.45; // player body radius
const BALL_R = 0.38;
const SIDES = ['top', 'bottom', 'left', 'right'];
const BALL_COLORS = [['#ff5a5a', '#ffd23f', '#3fa7ff'], ['#ff8a3d', '#ffffff', '#3ccf7a'], ['#c45cff', '#ffe066', '#ff5a9e']];

const clamp = (v, a, b) => Math.max(a, Math.min(b, v));
const rnd = (a, b) => a + Math.random() * (b - a);
const sx = (x) => CX + x * PX, sy = (y) => CY + y * PX;
const oval = (c, x, y, rx, ry, color) => { c.fillStyle = color; c.beginPath(); c.ellipse(x, y, rx, ry, 0, 0, Math.PI * 2); c.fill(); };
function label(c, s, x, y, size, color = '#fff', align = 'center') {
  c.font = `800 ${size}px ui-rounded, system-ui, sans-serif`; c.textAlign = align;
  c.lineWidth = size / 5; c.strokeStyle = '#0d3550'; c.lineJoin = 'round'; c.strokeText(s, x, y);
  c.fillStyle = color; c.fillText(s, x, y);
}

let AC = null;
function tone(f, d, { type = 'sine', vol = 0.12, slide = 0 } = {}) {
  if (!AC) { try { AC = new (window.AudioContext || window.webkitAudioContext)(); } catch { return; } }
  if (AC.state === 'suspended') AC.resume();
  const t = AC.currentTime, o = AC.createOscillator(), g = AC.createGain();
  o.type = type; o.frequency.setValueAtTime(f, t);
  if (slide) o.frequency.exponentialRampToValueAtTime(slide, t + d);
  g.gain.setValueAtTime(0.0001, t); g.gain.exponentialRampToValueAtTime(vol, t + 0.01);
  g.gain.exponentialRampToValueAtTime(0.0001, t + d);
  o.connect(g).connect(AC.destination); o.start(t); o.stop(t + d + 0.02);
}
const sfx = {
  throw: () => tone(500, 0.12, { type: 'triangle', slide: 900, vol: 0.06 }),
  bonk: () => { tone(220, 0.18, { type: 'square', slide: 140, vol: 0.07 }); tone(660, 0.12, { vol: 0.05 }); },
  splash: () => tone(900, 0.4, { type: 'sawtooth', slide: 120, vol: 0.05 }),
  dodge: () => tone(880, 0.08, { vol: 0.04 }),
};

const DODGE_PRAISE = ['Nice dodge!', 'Missed you!', 'Too quick!', 'Whoosh!'];

export const beachBallDodge = {
  title: 'Beach Ball Dodge',
  kind: KIND,
  map: MAP.id,
  // We draw no hand glows or skeleton over the pool while playing (pause screens still get them).
  get drawsHands() { return ['running', 'grace'].includes(this.engine?.state); },

  start(engine) {
    this.engine = engine;
    this.keys = new Set();
    this.onKey = (e) => {
      if (e.target.closest?.('input,select,textarea')) return;
      const k = e.key.toLowerCase();
      if (engine.sim && (k.startsWith('arrow') || 'wasd'.includes(k))) return; // the sim body moves itself: arrows, [ and ]
      if (['w', 'a', 's', 'd', 'arrowup', 'arrowdown', 'arrowleft', 'arrowright'].includes(k)) { e.preventDefault(); this.keys.add(k); }
    };
    this.onUp = (e) => this.keys.delete(e.key.toLowerCase());
    this.onBlur = () => this.keys.clear();
    addEventListener('keydown', this.onKey); addEventListener('keyup', this.onUp); addEventListener('blur', this.onBlur);
    this.stick = new TouchStick(engine);
    this.reset();
  },

  stop() {
    removeEventListener('keydown', this.onKey); removeEventListener('keyup', this.onUp); removeEventListener('blur', this.onBlur);
    this.stick?.destroy(); this.stick = null;
  },

  onPause() { this.keys.clear(); this.stick?.release(); },

  reset() {
    this.kid = !!this.engine.input?.kidMode;
    this.phase = 'ready'; this.ready = 3.5; this.time = 0; this.left = ROUND;
    this.me = { x: 0, y: 0, vx: 0, vy: 0, kx: 0, ky: 0, face: 0, wobble: 0, swim: null };
    this.balls = []; this.fx = []; this.ripples = [];
    this.dodged = 0; this.bonks = 0; this.splashes = 0;
    this.base = null; this.manualT = Infinity; this.message = ''; this.msgT = 0; this.nextThrow = 1.2;
    this.bots = SIDES.map((side, i) => ({ side, at: rnd(-4, 4), to: 0, state: 'walk', t: rnd(0.5, 2) + i * 0.4, lane: 0, hue: i }));
    for (const b of this.bots) b.to = b.at;
    this.engine.finish(null);
    say('Pool party! Stay on the float and dodge the beach balls. Step left and right, or step closer and back, to move.', { force: true });
  },

  _msg(s, speak = false) { this.message = s; this.msgT = 2.2; if (speak) say(s, { force: true }); },

  // ---------- movement ----------
  _move(dt, input) {
    const me = this.me;
    this.stick.tick(dt);
    let mx = 0, my = 0;
    if (this.stick.active) { mx = this.stick.value.x; my = this.stick.value.y; }
    const k = this.keys;
    if (k.has('a') || k.has('arrowleft')) mx -= 1;
    if (k.has('d') || k.has('arrowright')) mx += 1;
    if (k.has('w') || k.has('arrowup')) my -= 1;
    if (k.has('s') || k.has('arrowdown')) my += 1;
    const manual = mx !== 0 || my !== 0 || this.stick.active;
    if (manual) this.manualT = 0; else this.manualT += dt;

    const speed = this.kid ? 2.6 : 3.4; // m/s
    let tvx = 0, tvy = 0;
    if (manual) {
      const m = Math.hypot(mx, my); if (m > 1) { mx /= m; my /= m; }
      tvx = mx * speed; tvy = my * speed;
    } else if (this.manualT > 1.2) {
      // Body: hips across the screen → x; body size (closer = bigger) → y. Recentred at the start.
      const p = input.player?.present && input.player.metrics;
      if (p?.shoulderMid && input.view?.box) {
        const fx = input.view.toScreen(p.hipMid || p.shoulderMid).x / input.W;
        if (!this.base) this.base = { fx, scale: p.scale };
        const tx = clamp((fx - this.base.fx) * 9 + (input.signals?.lean || 0) * 0.8, -2.2, 2.2);
        const ty = clamp(Math.log(p.scale / this.base.scale) * 11, -2.2, 2.2);
        const lim = Math.hypot(tx, ty) > 2.2 ? 2.2 / Math.hypot(tx, ty) : 1;
        tvx = clamp((tx * lim - me.x) * 5, -speed, speed);
        tvy = clamp((ty * lim - me.y) * 5, -speed, speed);
      }
    }
    const a = Math.min(1, dt * 10);
    me.vx += (tvx - me.vx) * a; me.vy += (tvy - me.vy) * a;
    if (Math.hypot(me.vx, me.vy) > 0.4) me.face = Math.atan2(me.vy, me.vx);
    // Knockback decays on top of walking.
    me.x += (me.vx + me.kx) * dt; me.y += (me.vy + me.ky) * dt;
    const kd = Math.exp(-dt * 5); me.kx *= kd; me.ky *= kd;
    me.wobble = Math.max(0, me.wobble - dt);

    const d = Math.hypot(me.x, me.y);
    const edge = FR - 0.25;
    if (d > edge) {
      const pushed = Math.hypot(me.kx, me.ky) > 1.2;
      if (pushed && !this.kid) this._fallIn();
      else { me.x *= edge / d; me.y *= edge / d; if (!pushed && manual && me.wobble <= 0) { me.wobble = 0.5; this._msg('Careful, the edge!'); } }
    }
  },

  _fallIn() {
    const me = this.me, d = Math.hypot(me.x, me.y) || 1;
    const ux = me.x / d, uy = me.y / d;
    me.swim = { t: 0, x: ux * (FR + 0.7), y: uy * (FR + 0.7), ux, uy };
    me.kx = me.ky = me.vx = me.vy = 0;
    this.splashes++;
    this.ripples.push({ x: me.swim.x, y: me.swim.y, t: 0 });
    for (let i = 0; i < 22; i++) this.fx.push({ x: me.swim.x, y: me.swim.y, vx: rnd(-3, 3), vy: rnd(-3, 3), life: 0.8, color: '#e9fbff' });
    sfx.splash();
    this._msg('Splash! Swim back to the float!', true);
  },

  _swim(dt) {
    const s = this.me.swim;
    s.t += dt;
    if (s.t > 1.6) {
      this.me.x = s.ux * (FR - 0.6); this.me.y = s.uy * (FR - 0.6); this.me.swim = null; this.me.wobble = 0.6;
      this._msg('Back on the float!');
    }
  },

  // ---------- bots and balls ----------
  // A bot's spot on the deck, in world metres.
  _botPos(b) {
    const deck = HALF + 0.9;
    if (b.side === 'top') return { x: b.at, y: -deck };
    if (b.side === 'bottom') return { x: b.at, y: deck };
    if (b.side === 'left') return { x: -deck - 0.4, y: b.at };
    return { x: deck + 0.4, y: b.at };
  },

  _bots(dt) {
    const prog = clamp(this.time / ROUND, 0, 1);
    const aim = this.kid ? 2.0 : 1.35 - prog * 0.35; // warning time
    const busy = this.bots.filter((b) => b.state === 'aim').length + this.balls.filter((b) => !b.out).length;
    const maxBusy = this.kid ? 1 + (prog > 0.5) : 1 + Math.floor(prog * 3);
    this.nextThrow -= dt;
    for (const b of this.bots) {
      b.t -= dt;
      if (b.state === 'walk') {
        b.at += clamp(b.to - b.at, -2.2 * dt, 2.2 * dt);
        if (Math.abs(b.to - b.at) < 0.05 && b.t <= 0) {
          if (this.nextThrow <= 0 && busy < maxBusy && Math.random() < 0.5) {
            // Throw along a line near the player, sometimes straight at them.
            const me = this.me.swim ? this.me.swim : this.me;
            const along = b.side === 'top' || b.side === 'bottom' ? me.x : me.y;
            b.lane = clamp(along + (Math.random() < 0.6 ? rnd(-0.4, 0.4) : rnd(-1.8, 1.8)), -HALF + 1, HALF - 1);
            b.to = b.lane; b.state = 'line'; b.t = 0;
            this.nextThrow = this.kid ? rnd(1.6, 2.6) : rnd(1.3, 2.2) - prog * 0.8;
          } else {
            b.to = clamp(rnd(-4.5, 4.5), -HALF + 1, HALF - 1); b.t = rnd(0.4, 1.4);
          }
        }
      } else if (b.state === 'line') {
        b.at += clamp(b.to - b.at, -3 * dt, 3 * dt);
        if (Math.abs(b.to - b.at) < 0.05) { b.state = 'aim'; b.t = aim; b.aim = aim; }
      } else if (b.state === 'aim' && b.t <= 0) {
        const p = this._botPos(b);
        const dir = { top: [0, 1], bottom: [0, -1], left: [1, 0], right: [-1, 0] }[b.side];
        const v = (this.kid ? 3.6 : 5.2 + prog * 2.2);
        this.balls.push({ x: p.x + dir[0] * 1.0, y: p.y + dir[1] * 1.0, vx: dir[0] * v, vy: dir[1] * v, spin: 0,
          colors: BALL_COLORS[Math.floor(Math.random() * BALL_COLORS.length)], hit: false, out: false, fade: 1, z: 0, vz: 0, near: false });
        sfx.throw();
        b.state = 'walk'; b.t = rnd(0.8, 1.6); b.to = clamp(b.at + rnd(-3, 3), -HALF + 1, HALF - 1);
      }
    }
  },

  _balls(dt) {
    const me = this.me;
    for (const ball of this.balls) {
      ball.x += ball.vx * dt; ball.y += ball.vy * dt;
      ball.spin += Math.hypot(ball.vx, ball.vy) * dt / BALL_R;
      if (ball.hit) { ball.z += ball.vz * dt; ball.vz -= 9 * dt; ball.fade -= dt * 0.9; continue; }
      const pos = me.swim ? null : me;
      if (pos && Math.hypot(ball.x - pos.x, ball.y - pos.y) < BALL_R + ME_R) {
        // Bonk: the ball pops up and away, the player is knocked the way the ball was going.
        ball.hit = true; ball.vz = 4; ball.vx *= -0.35; ball.vy *= -0.35;
        const v = Math.hypot(ball.vx, ball.vy) || 1, push = this.kid ? 1.6 : 3.2;
        me.kx += (-ball.vx / v) * push; me.ky += (-ball.vy / v) * push; me.wobble = 0.7;
        this.bonks++;
        for (let i = 0; i < 12; i++) this.fx.push({ x: me.x, y: me.y, vx: rnd(-2.5, 2.5), vy: rnd(-2.5, 2.5), life: 0.6, color: ball.colors[i % 3] });
        sfx.bonk();
        this._msg(this.kid ? 'Boing! Silly ball!' : 'Bonk! Shake it off!', true);
        continue;
      }
      if (pos && !ball.near && Math.hypot(ball.x - pos.x, ball.y - pos.y) < 1.6) ball.near = true;
      if (Math.abs(ball.x) > HALF + 1.6 || Math.abs(ball.y) > HALF + 1.6) {
        ball.out = true;
        if (!ball.counted) {
          ball.counted = true; this.dodged++;
          if (ball.near) { sfx.dodge(); this._msg(DODGE_PRAISE[this.dodged % DODGE_PRAISE.length], this.dodged % 4 === 1); }
        }
        ball.fade -= dt * 3;
      }
      // Ripples trail behind balls skimming the water.
      if (Math.abs(ball.x) < HALF && Math.abs(ball.y) < HALF && Math.hypot(ball.x, ball.y) > FR && Math.random() < dt * 8)
        this.ripples.push({ x: ball.x, y: ball.y, t: 0, small: true });
    }
    this.balls = this.balls.filter((b) => b.fade > 0);
  },

  _end() {
    this.phase = 'results';
    this.stick.release();
    for (const b of this.bots) if (b.state !== 'walk') { b.state = 'walk'; b.t = 99; }
    const oops = this.bonks + this.splashes * 2;
    const stars = this.kid ? (oops <= 4 ? 3 : oops <= 9 ? 2 : 1) : (oops <= 2 ? 3 : oops <= 6 ? 2 : 1);
    saveResult(ID, { score: this.dodged, stars, duration: ROUND }, this.kid);
    const best = topScores(ID, this.kid)[0]?.score || this.dodged;
    this.engine.finish({
      title: 'Pool party champ!', stars,
      line: `${this.dodged} balls dodged · ${this.bonks} bonks · ${this.splashes} splashes · Best: ${best}`,
      say: `What a pool party! You dodged ${this.dodged} beach balls!`,
      again: { label: 'Play again', onClick: () => this.reset() },
    });
  },

  update(dt, input) {
    for (const p of this.fx) { p.x += p.vx * dt; p.y += p.vy * dt; p.life -= dt; }
    this.fx = this.fx.filter((p) => p.life > 0);
    for (const r of this.ripples) r.t += dt;
    this.ripples = this.ripples.filter((r) => r.t < (r.small ? 0.8 : 1.4));
    this.msgT = Math.max(0, this.msgT - dt);
    if (this.phase === 'results') { this._balls(dt); return; }
    this.time += this.phase === 'play' ? dt : 0;
    if (this.me.swim) this._swim(dt); else this._move(dt, input);
    if (this.phase === 'ready') {
      this.ready -= dt;
      if (this.ready <= 0) { this.phase = 'play'; this._msg('Here they come!', true); }
      return;
    }
    this.left = Math.max(0, ROUND - this.time);
    this._bots(dt);
    this._balls(dt);
    if (this.left <= 0) this._end();
  },

  // ---------- drawing ----------
  render(c, { W, H, t }) {
    const now = t ?? performance.now() / 1000;
    // Uniform scale so the pool and float stay round; the lawn fills any spare edges.
    const k = Math.min(W / 1000, H / 650);
    c.fillStyle = '#6fbf5a'; c.fillRect(0, 0, W, H);
    c.save(); c.translate((W - 1000 * k) / 2, (H - 650 * k) / 2); c.scale(k, k);
    this._yard(c, now);
    this._water(c, now);
    this._float(c, now);
    // Aim lines: a dashed stripe across the pool where a ball is about to fly.
    for (const b of this.bots) if (b.state === 'aim') this._aimLine(c, b, now);
    for (const r of this.ripples) {
      c.save(); c.globalAlpha = (1 - r.t / (r.small ? 0.8 : 1.4)) * 0.6; c.strokeStyle = '#fff'; c.lineWidth = 2;
      c.beginPath(); c.ellipse(sx(r.x), sy(r.y), (r.small ? 8 : 20) + r.t * (r.small ? 22 : 50), (r.small ? 8 : 20) + r.t * (r.small ? 22 : 50), 0, 0, Math.PI * 2); c.stroke(); c.restore();
    }
    this._player(c, now);
    for (const b of this.bots) this._bot(c, b, now);
    for (const ball of this.balls) this._ball(c, ball);
    for (const p of this.fx) { c.save(); c.globalAlpha = clamp(p.life * 1.6, 0, 1); oval(c, sx(p.x), sy(p.y), 5, 5, p.color); c.restore(); }
    this._hud(c);
    c.restore();
  },

  _yard(c, now) {
    c.fillStyle = '#6fbf5a'; c.fillRect(0, 0, 1000, 650);
    // Grass tufts.
    c.strokeStyle = '#5aa84a'; c.lineWidth = 3;
    for (let i = 0; i < 60; i++) { const x = (i * 173) % 1000, y = (i * 97) % 650; c.beginPath(); c.moveTo(x, y); c.lineTo(x - 4, y - 9); c.moveTo(x, y); c.lineTo(x + 4, y - 9); c.stroke(); }
    // Pool deck: warm tiles around the pool.
    const d = HALF * PX + 70;
    c.fillStyle = '#f0d9ae'; c.beginPath(); c.roundRect(CX - d - 40, CY - d, (d + 40) * 2, d * 2, 26); c.fill();
    c.strokeStyle = '#e2c792'; c.lineWidth = 2;
    for (let x = CX - d - 40; x < CX + d + 40; x += 36) { c.beginPath(); c.moveTo(x, CY - d); c.lineTo(x, CY + d); c.stroke(); }
    for (let y = CY - d; y < CY + d; y += 36) { c.beginPath(); c.moveTo(CX - d - 40, y); c.lineTo(CX + d + 40, y); c.stroke(); }
    // Umbrellas and towels on the side lawns.
    for (const [x, y, a, b2] of [[105, 250, '#ff6b6b', '#fff'], [890, 500, '#3fa7ff', '#ffe066']]) {
      oval(c, x + 10, y + 12, 62, 62, '#00000022');
      for (let i = 0; i < 8; i++) {
        c.fillStyle = i % 2 ? a : b2; c.beginPath(); c.moveTo(x, y);
        c.arc(x, y, 60, (i / 8) * Math.PI * 2, ((i + 1) / 8) * Math.PI * 2); c.closePath(); c.fill();
      }
      oval(c, x, y, 6, 6, '#7a4a24');
    }
    for (const [x, y, col] of [[90, 500, '#ffb347'], [905, 150, '#c45cff']]) {
      c.save(); c.translate(x, y); c.rotate(0.15); c.fillStyle = col; c.beginPath(); c.roundRect(-34, -58, 68, 116, 8); c.fill();
      c.fillStyle = '#ffffff88'; for (let i = -40; i < 58; i += 22) c.fillRect(-34, i, 68, 8); c.restore();
    }
  },

  _water(c, now) {
    const s = HALF * PX;
    c.save();
    c.fillStyle = '#d7f4ff'; c.beginPath(); c.roundRect(CX - s - 10, CY - s - 10, s * 2 + 20, s * 2 + 20, 18); c.fill(); // coping
    const g = c.createLinearGradient(0, CY - s, 0, CY + s); g.addColorStop(0, '#46c7ea'); g.addColorStop(1, '#1d93c7');
    c.fillStyle = g; c.beginPath(); c.roundRect(CX - s, CY - s, s * 2, s * 2, 12); c.fill();
    c.clip();
    // Wavy caustic lines drift slowly.
    c.strokeStyle = 'rgba(255,255,255,.18)'; c.lineWidth = 3;
    for (let i = 0; i < 14; i++) {
      const y0 = CY - s + i * 36 + Math.sin(now * 0.7 + i) * 6;
      c.beginPath();
      for (let x = CX - s; x <= CX + s; x += 20) c.lineTo(x, y0 + Math.sin(x * 0.03 + now * 1.6 + i) * 6);
      c.stroke();
    }
    // Lane-ish floor tiles at the bottom of the pool.
    c.strokeStyle = 'rgba(10,70,110,.12)'; c.lineWidth = 1;
    for (let x = CX - s; x < CX + s; x += PX) { c.beginPath(); c.moveTo(x, CY - s); c.lineTo(x, CY + s); c.stroke(); }
    for (let y = CY - s; y < CY + s; y += PX) { c.beginPath(); c.moveTo(CX - s, y); c.lineTo(CX + s, y); c.stroke(); }
    c.restore();
  },

  _float(c, now) {
    const r = FR * PX, bob = Math.sin(now * 1.5) * 2;
    oval(c, CX + 6, CY + 10, r + 6, r + 6, 'rgba(0,40,70,.25)');
    // Striped tube rim.
    for (let i = 0; i < 16; i++) {
      c.fillStyle = i % 2 ? '#ff7eb6' : '#ffffff';
      c.beginPath(); c.arc(CX, CY + bob, r, (i / 16) * Math.PI * 2, ((i + 1) / 16) * Math.PI * 2); c.lineTo(CX, CY + bob); c.fill();
    }
    const g = c.createRadialGradient(CX - 30, CY - 30 + bob, 10, CX, CY + bob, r - 18);
    g.addColorStop(0, '#fff7c2'); g.addColorStop(1, '#ffd84d');
    oval(c, CX, CY + bob, r - 18, r - 18, g);
    c.strokeStyle = 'rgba(255,255,255,.6)'; c.lineWidth = 5; c.beginPath(); c.arc(CX, CY + bob, r - 6, 3.6, 4.6); c.stroke();
    // A painted sun in the middle of the mat.
    c.strokeStyle = 'rgba(255,160,40,.35)'; c.lineWidth = 6;
    for (let i = 0; i < 10; i++) { const a = (i / 10) * Math.PI * 2; c.beginPath(); c.moveTo(CX + Math.cos(a) * 34, CY + bob + Math.sin(a) * 34); c.lineTo(CX + Math.cos(a) * 50, CY + bob + Math.sin(a) * 50); c.stroke(); }
    oval(c, CX, CY + bob, 26, 26, 'rgba(255,160,40,.3)');
  },

  _aimLine(c, b, now) {
    const p = this._botPos(b), k = 1 - b.t / b.aim, vert = b.side === 'top' || b.side === 'bottom';
    const s = HALF * PX;
    c.save();
    c.globalAlpha = 0.25 + 0.35 * k + Math.sin(now * 14) * 0.08;
    c.fillStyle = '#ffffff';
    const w = BALL_R * 2 * PX;
    if (vert) c.fillRect(sx(p.x) - w / 2, CY - s, w, s * 2);
    else c.fillRect(CX - s, sy(p.y) - w / 2, s * 2, w);
    c.globalAlpha = 0.8; c.strokeStyle = '#ff5a5a'; c.lineWidth = 4; c.setLineDash([14, 12]); c.lineDashOffset = -now * 60;
    c.beginPath();
    if (vert) { c.moveTo(sx(p.x), CY - s); c.lineTo(sx(p.x), CY + s); } else { c.moveTo(CX - s, sy(p.y)); c.lineTo(CX + s, sy(p.y)); }
    c.stroke(); c.restore();
  },

  _player(c, now) {
    const me = this.me;
    if (me.swim) {
      const s = me.swim, k = clamp(s.t / 1.6, 0, 1);
      const x = s.x + (s.ux * (FR - 0.6) - s.x) * k, y = s.y + (s.uy * (FR - 0.6) - s.y) * k;
      c.save(); c.translate(sx(x), sy(y));
      oval(c, 0, 0, 24, 24, 'rgba(255,255,255,.35)');
      const arm = Math.sin(now * 12) * 10;
      oval(c, -16, arm, 6, 9, '#f3b98a'); oval(c, 16, -arm, 6, 9, '#f3b98a');
      this._head(c, 0);
      c.restore();
      return;
    }
    const bob = Math.sin(now * 1.5) * 2, w = me.wobble > 0 ? Math.sin(now * 30) * 0.25 * me.wobble : 0;
    const step = Math.hypot(me.vx, me.vy) > 0.4 ? Math.sin(now * 12) * 5 : 0;
    c.save(); c.translate(sx(me.x), sy(me.y) + bob); c.rotate(w);
    oval(c, 4, 6, 20, 16, 'rgba(0,0,0,.18)');
    // Arms, body (swimsuit), head with sun hat, seen from above.
    oval(c, -20, step, 7, 11, '#f3b98a'); oval(c, 20, -step, 7, 11, '#f3b98a');
    oval(c, 0, 4, 17, 14, '#2bb3a3');
    c.fillStyle = '#ffffff99'; c.fillRect(-15, 2, 30, 4);
    this._head(c, me.face);
    c.restore();
  },

  _head(c, face) {
    oval(c, 0, -6, 21, 21, '#ff9f43'); // hat brim
    oval(c, 0, -6, 12, 12, '#ffcf6b');
    c.fillStyle = '#ff5a5a'; c.fillRect(-12, -8, 24, 4);
    // Sunglasses peek out the way you're heading.
    c.save(); c.translate(0, -6); c.rotate(face);
    oval(c, 14, -5, 4, 3, '#222'); oval(c, 14, 5, 4, 3, '#222');
    c.restore();
  },

  _bot(c, b, now) {
    const p = this._botPos(b), x = sx(p.x), y = sy(p.y);
    const aiming = b.state === 'aim', walk = b.state !== 'aim' && Math.abs(b.to - b.at) > 0.05;
    const toward = { top: Math.PI / 2, bottom: -Math.PI / 2, left: 0, right: Math.PI }[b.side];
    const body = ['#8fd3ff', '#ffb3d1', '#b6f29b', '#ffd36b'][b.hue];
    c.save(); c.translate(x, y + (walk ? Math.abs(Math.sin(now * 10)) * -3 : 0));
    oval(c, 3, 5, 22, 18, 'rgba(0,0,0,.2)');
    c.rotate(toward);
    // Round robot from above: body, two arms forward, antenna, face screen toward the pool.
    c.fillStyle = '#5b6b7d'; c.beginPath(); c.roundRect(-18, -20, 30, 40, 10); c.fill();
    c.fillStyle = body; c.beginPath(); c.roundRect(-16, -18, 26, 36, 9); c.fill();
    const reach = aiming ? 8 + (1 - b.t / b.aim) * -10 : 2;
    c.fillStyle = '#5b6b7d'; c.fillRect(4 + reach, -22, 14, 7); c.fillRect(4 + reach, 15, 14, 7);
    c.fillStyle = '#20313f'; c.beginPath(); c.roundRect(2, -11, 10, 22, 4); c.fill();
    oval(c, 7, -5, 2.5, 2.5, '#7dffb0'); oval(c, 7, 5, 2.5, 2.5, '#7dffb0');
    oval(c, -12, 0, 4, 4, '#ff5a5a');
    // The ball held up, ready to throw.
    if (aiming) {
      const pull = (1 - b.t / b.aim) * -6;
      this._ballArt(c, 24 + reach + pull, 0, BALL_R * PX, BALL_COLORS[b.hue % 3], now * 2);
    }
    c.restore();
  },

  _ball(c, ball) {
    c.save(); c.globalAlpha = clamp(ball.fade, 0, 1);
    const x = sx(ball.x), y = sy(ball.y), r = BALL_R * PX * (1 + ball.z * 0.25);
    oval(c, x + 4 + ball.z * 10, y + 6 + ball.z * 10, BALL_R * PX, BALL_R * PX * 0.8, 'rgba(0,0,0,.2)');
    this._ballArt(c, x, y, r, ball.colors, ball.spin);
    c.restore();
  },

  _ballArt(c, x, y, r, colors, spin) {
    c.save(); c.translate(x, y); c.rotate(spin);
    for (let i = 0; i < 6; i++) {
      c.fillStyle = i % 2 ? '#ffffff' : colors[(i / 2) % 3];
      c.beginPath(); c.moveTo(0, 0); c.arc(0, 0, r, (i / 6) * Math.PI * 2, ((i + 1) / 6) * Math.PI * 2); c.closePath(); c.fill();
    }
    oval(c, 0, 0, r * 0.22, r * 0.22, '#ffffff');
    c.rotate(-spin); oval(c, -r * 0.35, -r * 0.35, r * 0.25, r * 0.16, 'rgba(255,255,255,.6)');
    c.restore();
  },

  _hud(c) {
    label(c, 'BEACH BALL DODGE', 30, 42, 26, '#fff', 'left');
    label(c, this.dodged + ' dodged', 30, 80, 26, '#ffe066', 'left'); // lowercase and no template, so voice-lines skips it
    const left = Math.ceil(this.left);
    label(c, `${left}s left`, 30, 114, 24, left <= 10 ? '#ff8a8a' : '#fff', 'left');
    if (this.phase === 'ready') label(c, this.ready > 0.8 ? 'Stay on the float!' : 'Go!', 500, CY - FR * PX - 30, 40, '#fff');
    if (this.msgT > 0 && this.message) {
      c.save(); c.globalAlpha = clamp(this.msgT * 2, 0, 1);
      c.font = '800 26px ui-rounded, system-ui, sans-serif'; const w = c.measureText(this.message).width + 40;
      c.fillStyle = 'rgba(13,53,80,.55)'; c.beginPath(); c.roundRect(500 - w / 2, CY - 18 - FR * PX - 50, w, 40, 20); c.fill();
      label(c, this.message, 500, CY - FR * PX - 38, 26, '#fff'); c.restore();
    }
  },
};
