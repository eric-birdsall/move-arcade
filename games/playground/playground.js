// Engine playground: exercises every engine feature. Not a real game.
// Bubbles test swept hand hits; closing a hand into a fist on a bubble catches it and opening the hand lets it go;
// the labels under each hand test open hand vs fist, the corner buttons test hover-select, and the banner shows
// jumps, squats, poses and lean.

import { segmentHitsCircle } from '../../engine/signals.js';
import { POSES } from '../../engine/poses.js';
import { say } from '../../engine/voice.js';

const TINTS = ['rgba(0,0,0,0)', 'rgba(62,230,255,0.12)', 'rgba(255,90,209,0.12)', 'rgba(251,191,36,0.12)'];
const COLORS = ['#3ee6ff', '#ff5ad1', '#fbbf24', '#4ade80', '#a78bfa'];

export const playground = {
  title: 'Engine Playground',

  start(engine) {
    this.engine = engine;
    this.bubbles = [];
    this.bits = [];
    this.pops = 0;
    this.spawnIn = 0;
    this.tint = 0;
    this.banner = null;
    this.bannerT = 0;
    this.lastPose = null;
    this.held = { left: null, right: null };

    const bar = document.createElement('div');
    // Buttons at the sides: reaching out sideways is deliberate, unlike lowering a hand.
    bar.style.cssText = 'position:fixed;left:0;right:0;top:45vh;display:flex;justify-content:space-between;padding:0 2vw;pointer-events:none';
    bar.innerHTML = `
      <button class="ma-btn" data-hover data-say="Change colour" style="pointer-events:auto"><span>Colour</span></button>
      <button class="ma-btn" data-hover data-say="Check my spot" style="pointer-events:auto"><span>My spot</span></button>`;
    const [colourBtn, spotBtn] = bar.querySelectorAll('button');
    colourBtn.addEventListener('click', () => { this.tint = (this.tint + 1) % TINTS.length; });
    spotBtn.addEventListener('click', () => engine.recalibrate());
    engine.ui.gameLayer.appendChild(bar);
    say('Swipe the bubbles!');
  },

  update(dt, input) {
    const { W, H, hands, signals, kidMode, t } = input;

    // Spawn bubbles rising from the bottom.
    this.spawnIn -= dt;
    if (this.spawnIn <= 0 && this.bubbles.length < 8) {
      this.spawnIn = kidMode ? 1.1 : 0.7;
      const r = (kidMode ? 0.075 : 0.05) * H;
      this.bubbles.push({
        x: W * (0.15 + Math.random() * 0.7), y: H + r, r,
        vy: -(kidMode ? 0.12 : 0.2) * H, wob: Math.random() * 6,
        color: COLORS[(Math.random() * COLORS.length) | 0],
      });
    }

    // Catch: close a hand into a fist on a bubble to hold it; open the hand (or lose it) to let go.
    for (const side of ['left', 'right']) {
      const h = hands[side];
      let b = this.held[side];
      if (b && (!h.visible || h.grip === 'open' || b.dead)) {
        b.held = null;
        b = this.held[side] = null;
      }
      if (!b && h.grab) {
        const near = this.bubbles.filter((q) => !q.dead && !q.held && Math.hypot(q.x - h.x, q.y - h.y) < q.r * 1.5)
          .sort((p, q) => Math.hypot(p.x - h.x, p.y - h.y) - Math.hypot(q.x - h.x, q.y - h.y))[0];
        if (near) {
          near.held = side;
          this.held[side] = near;
          this._show('Caught!');
          say('Caught it!', { force: true });
        }
      }
      if (this.held[side]) Object.assign(this.held[side], { x: h.x, y: h.y });
    }

    // Swept hits: a hand pops a bubble if its path this frame crossed it fast enough.
    const minSpeed = kidMode ? 0.15 : 0.8; // screen heights per second
    for (const h of Object.values(hands)) {
      if (!h.visible || h.speed < minSpeed) continue;
      for (const b of this.bubbles) {
        if (!b.dead && b.held !== h.side && segmentHitsCircle(h.px, h.py, h.x, h.y, b.x, b.y, b.r)) {
          b.dead = true;
          this.pops++;
          for (let i = 0; i < 14; i++) {
            const a = Math.random() * Math.PI * 2, s = (0.2 + Math.random() * 0.5) * H;
            this.bits.push({ x: b.x, y: b.y, vx: Math.cos(a) * s + h.vx * 0.15, vy: Math.sin(a) * s + h.vy * 0.15, life: 0.6, color: b.color });
          }
        }
      }
    }

    for (const b of this.bubbles) {
      if (b.held) continue;
      b.y += b.vy * dt;
      b.x += Math.sin(t * 2 + b.wob) * 20 * dt;
    }
    this.bubbles = this.bubbles.filter((b) => !b.dead && b.y > -b.r);
    for (const p of this.bits) {
      p.x += p.vx * dt; p.y += p.vy * dt; p.vy += H * 0.8 * dt; p.life -= dt;
    }
    this.bits = this.bits.filter((p) => p.life > 0);

    // Body signal banners.
    for (const ev of input.events) {
      if (ev === 'jump') this._show('JUMP!');
      if (ev === 'squat') this._show('SQUAT!');
    }
    const pose = signals.bestPose;
    if (pose && pose !== 'armsDown' && pose !== this.lastPose) this._show(POSES[pose].label);
    this.lastPose = pose;
    this.bannerT -= dt;
  },

  _show(text) {
    this.banner = text;
    this.bannerT = 1.2;
  },

  render(ctx, input) {
    const { W, H, signals } = input;
    ctx.fillStyle = TINTS[this.tint];
    ctx.fillRect(0, 0, W, H);

    for (const b of this.bubbles) {
      const g = ctx.createRadialGradient(b.x - b.r * 0.35, b.y - b.r * 0.35, b.r * 0.1, b.x, b.y, b.r);
      g.addColorStop(0, 'rgba(255,255,255,0.9)');
      g.addColorStop(0.4, b.color);
      g.addColorStop(1, 'rgba(255,255,255,0.15)');
      ctx.fillStyle = g;
      ctx.beginPath();
      ctx.arc(b.x, b.y, b.r, 0, Math.PI * 2);
      ctx.fill();
      if (b.held) {
        ctx.strokeStyle = '#fff';
        ctx.lineWidth = Math.max(3, b.r * 0.08);
        ctx.stroke();
      }
    }
    for (const p of this.bits) {
      ctx.globalAlpha = Math.max(0, p.life / 0.6);
      ctx.fillStyle = p.color;
      ctx.beginPath();
      ctx.arc(p.x, p.y, H / 120, 0, Math.PI * 2);
      ctx.fill();
    }
    ctx.globalAlpha = 1;

    // Score
    ctx.fillStyle = '#fff';
    ctx.font = `700 ${H / 14}px ui-rounded, system-ui, sans-serif`;
    ctx.textAlign = 'right';
    ctx.textBaseline = 'top';
    ctx.fillText(String(this.pops), W - 80, 20);
    // Little drawn bubble next to the count
    const br = H / 40, bx = W - 80 - ctx.measureText(String(this.pops)).width - br * 1.8, by = 20 + H / 28;
    ctx.strokeStyle = 'rgba(255,255,255,0.85)';
    ctx.lineWidth = Math.max(2, br * 0.18);
    ctx.beginPath();
    ctx.arc(bx, by, br, 0, Math.PI * 2);
    ctx.stroke();
    ctx.fillStyle = 'rgba(255,255,255,0.85)';
    ctx.beginPath();
    ctx.arc(bx - br * 0.35, by - br * 0.35, br * 0.22, 0, Math.PI * 2);
    ctx.fill();

    // Hand test: open hand vs fist under each hand (needs "Fist to select" on).
    ctx.textAlign = 'center';
    ctx.textBaseline = 'top';
    ctx.font = `800 ${H / 22}px ui-rounded, system-ui, sans-serif`;
    for (const h of Object.values(input.hands)) {
      if (!h.visible) continue;
      const label = h.grip === 'fist' ? 'FIST' : h.grip === 'open' ? 'open' : '…';
      ctx.fillStyle = h.grip === 'fist' ? '#fbbf24' : h.grip === 'open' ? '#4ade80' : 'rgba(255,255,255,0.5)';
      ctx.fillText(label, h.x, h.y + H / 18);
    }

    // Lean meter
    const mw = W * 0.3, mx = (W - mw) / 2, my = H * 0.86;
    ctx.fillStyle = 'rgba(255,255,255,0.15)';
    ctx.fillRect(mx, my, mw, 8);
    ctx.fillStyle = '#fbbf24';
    ctx.beginPath();
    ctx.arc(mx + mw / 2 + (signals.lean * mw) / 2, my + 4, 14, 0, Math.PI * 2);
    ctx.fill();

    if (this.bannerT > 0 && this.banner) {
      ctx.globalAlpha = Math.min(1, this.bannerT * 2);
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.font = `800 ${H / 7}px ui-rounded, system-ui, sans-serif`;
      ctx.fillStyle = '#fff';
      ctx.shadowColor = '#3ee6ff';
      ctx.shadowBlur = 30;
      ctx.fillText(this.banner, W / 2, H * 0.3);
      ctx.shadowBlur = 0;
      ctx.globalAlpha = 1;
    }
  },
};
