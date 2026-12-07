// Balloon Swords: hold a foam noodle (or nothing) and swing. The sword on screen sticks out of your
// hand along your forearm (engine/sword.js), so no prop tracking is needed. Balloons float up;
// swing through one to pop it. A slow touch just nudges it away. No score to lose, no timer.

import { VirtualSword, drawSword } from '../../engine/sword.js';
import { say } from '../../engine/voice.js';
import { BodyFollower, bodyZones } from '../../engine/body-space.js';

const COLORS = ['#ff5a6e', '#fbbf24', '#4ade80', '#3ee6ff', '#a78bfa', '#ff8a3d', '#ff5ad1'];
const HANDS = [
  { hand: 'right', say: 'Sword in your right hand' },
  { hand: 'left', say: 'Sword in your left hand' },
];
const MODES = {
  kid: { r: 0.085, rise: 0.09, every: 1.3, max: 5, minSpeed: 0.35 },
  normal: { r: 0.06, rise: 0.15, every: 0.8, max: 7, minSpeed: 0.7 },
};
const CHEERS = { 5: 'Five balloons!', 10: 'Ten balloons! Great swinging!', 20: 'Twenty balloons!', 30: 'Thirty! You are a sword star!', 50: 'Fifty balloons! Wow!' };

export const balloonSwords = {
  title: 'Balloon Swords',

  get drawsHands() {
    const s = this.engine?.state;
    return s === 'running' || s === 'grace';
  },

  start(engine) {
    this.engine = engine;
    this.sword = new VirtualSword();
    this.handIdx = 0;
    this.balloons = [];
    this.bits = [];
    this.pops = 0;
    this.spawnIn = 0.5;
    this.noSword = 0;
    this.popFlash = 0;
    this.room = new BodyFollower();
    this._buildUI();
    engine.ui.prompt('Swing your sword to pop the balloons!');
  },

  stop() {
    this.engine?.ui.prompt(null);
  },

  _buildUI() {
    const layer = this.engine.ui.gameLayer;
    const bar = document.createElement('div');
    bar.style.cssText = 'position:fixed;left:2vw;top:45vh;pointer-events:none';
    bar.innerHTML = '<button class="ma-btn" data-hover style="pointer-events:auto"><span></span></button>';
    this.handBtn = bar.querySelector('button');
    this.handBtn.addEventListener('click', () => {
      this.handIdx = (this.handIdx + 1) % HANDS.length;
      this._syncHand();
      say(HANDS[this.handIdx].say, { force: true });
    });
    this._syncHand();
    layer.appendChild(bar);
  },

  _syncHand() {
    const h = HANDS[this.handIdx];
    this.handBtn.dataset.say = h.say;
    this.handBtn.querySelector('span').textContent = h.hand === 'right' ? 'Sword hand: right' : 'Sword hand: left';
  },

  update(dt, input) {
    const { W, H, t } = input;
    const m = input.kidMode ? MODES.kid : MODES.normal;
    const hand = HANDS[this.handIdx].hand;
    const b = this.sword.update(input, { hand });

    // Can't see the sword hand for a while: say where it should be.
    if (b.visible) {
      if (this.noSword > 2.5) this.engine.ui.prompt(null);
      this.noSword = 0;
    } else if ((this.noSword += dt) > 2.5 && this.noSword - dt <= 2.5) {
      this.engine.ui.prompt('Hold up your sword!');
    }

    if (input.view?.box) this.room.update(input.player, (q) => input.view.toScreen(q), dt);
    this.spawnIn -= dt;
    if (this.spawnIn <= 0 && this.balloons.length < m.max) {
      this.spawnIn = m.every * (0.7 + Math.random() * 0.6);
      const r = m.r * H * (0.85 + Math.random() * 0.3);
      this.balloons.push({
        x: this._spawnX(W, r), y: H + r * 1.5, r,
        vx: 0, vy: -m.rise * H * (0.85 + Math.random() * 0.3),
        wob: Math.random() * 6, color: COLORS[(Math.random() * COLORS.length) | 0], nudged: 0,
      });
    }

    for (const q of this.balloons) {
      const u = this.sword.hits(q.x, q.y, q.r);
      if (u >= 0) {
        const sp = this.sword.speedAt(u, dt, H);
        if (sp >= m.minSpeed) this._pop(q, input);
        else if (q.nudged <= 0) {
          // Gentle touch: push it off the blade, no buzz.
          const nx = q.x - (b.hx + (b.tx - b.hx) * u), ny = q.y - (b.hy + (b.ty - b.hy) * u);
          const n = Math.hypot(nx, ny) || 1;
          q.vx += (nx / n) * H * 0.35;
          q.nudged = 0.3;
        }
      }
      q.nudged -= dt;
      q.vx *= Math.exp(-dt * 2.5);
      q.x += (q.vx + Math.sin(t * 1.6 + q.wob) * 0.02 * H) * dt;
      q.y += q.vy * dt;
      q.x = Math.max(q.r, Math.min(W - q.r, q.x));
    }
    this.balloons = this.balloons.filter((q) => !q.dead && q.y > -q.r * 3);

    for (const p of this.bits) {
      p.x += p.vx * dt; p.y += p.vy * dt; p.vy += H * 0.9 * dt; p.life -= dt; p.rot += p.spin * dt;
    }
    this.bits = this.bits.filter((p) => p.life > 0);
    this.popFlash = Math.max(0, this.popFlash - dt);
  },

  // Where a new balloon starts: anywhere across the middle, but not straight up over your face
  // and body, so it floats past beside you (Close, Middle and Far alike: the column scales with you).
  _spawnX(W, r) {
    const any = () => W * (0.18 + Math.random() * 0.64);
    const b = this.room.b;
    if (!b) return any();
    const z = bodyZones(b);
    const c0 = Math.min(...z.map((q) => q.x0)) - r, c1 = Math.max(...z.map((q) => q.x1)) + r;
    const lo = W * 0.08 + r, hi = W * 0.92 - r;
    const segs = [[lo, Math.min(hi, c0)], [Math.max(lo, c1), hi]].filter(([a, d]) => d - a > r * 0.5);
    if (!segs.length) return any();
    let u = Math.random() * segs.reduce((n, [a, d]) => n + d - a, 0);
    for (const [a, d] of segs) { if (u <= d - a) return a + u; u -= d - a; }
    return any();
  },

  _pop(q, input) {
    const { H } = input;
    const b = this.sword.blade;
    q.dead = true;
    this.pops++;
    this.popFlash = 0.25;
    const sx = (b.tx - b.ptx) / Math.max(input.dt, 0.008), sy = (b.ty - b.pty) / Math.max(input.dt, 0.008);
    for (let i = 0; i < 16; i++) {
      const a = Math.random() * Math.PI * 2, s = (0.25 + Math.random() * 0.6) * H;
      this.bits.push({
        x: q.x, y: q.y, vx: Math.cos(a) * s + sx * 0.1, vy: Math.sin(a) * s + sy * 0.1,
        life: 0.7, color: i % 3 ? q.color : '#fff', rot: a, spin: (Math.random() - 0.5) * 12, size: q.r * (0.15 + Math.random() * 0.15),
      });
    }
    if (CHEERS[this.pops]) say(CHEERS[this.pops], { force: true });
  },

  render(ctx, input) {
    const { W, H } = input;
    for (const q of this.balloons) drawBalloon(ctx, q);
    for (const p of this.bits) {
      ctx.save();
      ctx.globalAlpha = Math.max(0, p.life / 0.7);
      ctx.translate(p.x, p.y);
      ctx.rotate(p.rot);
      ctx.fillStyle = p.color;
      ctx.fillRect(-p.size / 2, -p.size / 4, p.size, p.size / 2);
      ctx.restore();
    }
    drawSword(ctx, this.sword, { color: '#4ade80', H });

    // Pop count, top right, with a little balloon.
    ctx.save();
    const sc = 1 + this.popFlash * 1.2;
    ctx.translate(W - H * 0.12, H * 0.09);
    ctx.scale(sc, sc);
    ctx.fillStyle = '#fff';
    ctx.font = `800 ${H / 12}px ui-rounded, system-ui, sans-serif`;
    ctx.textAlign = 'right';
    ctx.textBaseline = 'middle';
    ctx.shadowColor = 'rgba(0,0,0,0.5)';
    ctx.shadowBlur = 8;
    ctx.fillText(String(this.pops), 0, 0);
    const tw = ctx.measureText(String(this.pops)).width;
    ctx.restore();
    drawBalloon(ctx, { x: W - H * 0.12 - tw - H * 0.05, y: H * 0.08, r: H * 0.03, color: '#ff5a6e' });
  },
};

function drawBalloon(ctx, q) {
  const { x, y, r } = q;
  ctx.save();
  // String
  ctx.strokeStyle = 'rgba(255,255,255,0.6)';
  ctx.lineWidth = Math.max(1.5, r * 0.04);
  ctx.beginPath();
  ctx.moveTo(x, y + r * 1.15);
  ctx.quadraticCurveTo(x - r * 0.25, y + r * 1.6, x + r * 0.05, y + r * 2.1);
  ctx.stroke();
  // Knot
  ctx.fillStyle = q.color;
  ctx.beginPath();
  ctx.moveTo(x, y + r * 1.08);
  ctx.lineTo(x - r * 0.12, y + r * 1.25);
  ctx.lineTo(x + r * 0.12, y + r * 1.25);
  ctx.closePath();
  ctx.fill();
  // Body
  const g = ctx.createRadialGradient(x - r * 0.35, y - r * 0.45, r * 0.08, x, y, r * 1.2);
  g.addColorStop(0, 'rgba(255,255,255,0.85)');
  g.addColorStop(0.25, q.color);
  g.addColorStop(1, shade(q.color));
  ctx.fillStyle = g;
  ctx.beginPath();
  ctx.ellipse(x, y, r * 0.92, r * 1.1, 0, 0, Math.PI * 2);
  ctx.fill();
  ctx.restore();
}

function shade(hex) {
  const n = parseInt(hex.slice(1), 16);
  const f = (v) => Math.round(v * 0.55);
  return `rgb(${f(n >> 16)},${f((n >> 8) & 255)},${f(n & 255)})`;
}
